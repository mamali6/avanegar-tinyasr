import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clapperboard,
  Copy,
  Download,
  FileDown,
  FileText,
  Film,
  Languages,
  Merge,
  Pin,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { getLangLabel } from '../engine/models';
import {
  burnSubtitlesToVideo,
  type HardsubPosition,
  type HardsubSize,
  type HardsubStyle,
} from '../subtitles/hardsub';
import {
  buildSubtitleCues,
  buildSubtitleCuesForPreset,
  cuesToSrt,
  cuesToTimestampedText,
  cuesToVtt,
  formatShortTime,
  formatSrtTime,
  isVideoNote,
  mergeSubtitleCueWithNext,
  shiftSubtitleCues,
  splitSubtitleCue,
  type SubtitleCue,
  type SubtitlePreset,
} from '../subtitles/srt';
import { generateOfflineMeetingMinutes } from '../utils/meetingMinutes';
import { normalizeTranslateLang, TRANSLATE_LANGS } from '../translate/languages';
import { tinyTranslateEngine } from '../translate/tinytranslateEngine';
import type { ActionItem, Category, DownloadProgress, VoiceNote } from '../types';
import { createNoteDocxBlob } from '../utils/docxExport';
import { downloadBlobSmart, downloadTextSmart } from '../utils/fileDownload';
import { exportNoteAsPdf } from '../utils/pdfExport';
import { virastarPersian } from '../utils/persianVirastar';
import { isTtsSupported, speakText, stopSpeaking } from '../utils/tts';
import { acquireWakeLock } from '../utils/wakeLock';

interface Props {
  note: VoiceNote;
  categories: Category[];
  onUpdate: (updated: VoiceNote) => void;
  onRecategorize: (note: VoiceNote) => Promise<void>;
  onDelete: (id: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function downloadBlobFile(blob: Blob, filename: string) {
  downloadBlobSmart(blob, filename).catch(() => {});
}

function downloadTextFile(content: string, filename: string, mime: string) {
  downloadTextSmart(content, filename, mime).catch(() => {});
}

export const NoteDetailModal: React.FC<Props> = ({
  note,
  categories,
  onUpdate,
  onRecategorize,
  onDelete,
  onClose,
  onNotify,
}) => {
  const isVideo = isVideoNote(note);
  const isImage = note.source === 'ocr' && !!note.audioMime?.startsWith('image/');
  const hasOcrLines = !!(note.ocrLines && note.ocrLines.length > 0);

  const cues: SubtitleCue[] = useMemo(() => {
    if (note.subtitles && note.subtitles.length > 0) return note.subtitles;
    return buildSubtitleCues(note.words, note.durationSec);
  }, [note.subtitles, note.words, note.durationSec]);

  const hasSubtitles = cues.length > 0;

  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(note.text);
  const [srtPreset, setSrtPreset] = useState<SubtitlePreset>('standard');
  const [activeTab, setActiveTab] = useState<'srt' | 'ocr' | 'words' | 'edit'>(() => {
    if (hasOcrLines) return 'ocr';
    if (hasSubtitles) return 'srt';
    if (note.words.length > 0) return 'words';
    return 'edit';
  });

  const [editingCueId, setEditingCueId] = useState<number | null>(null);
  const [editingCueText, setEditingCueText] = useState('');
  const [editingOcrIdx, setEditingOcrIdx] = useState<number | null>(null);
  const [editingOcrText, setEditingOcrText] = useState('');
  const [newTask, setNewTask] = useState('');
  const [copied, setCopied] = useState(false);
  const [busyRecat, setBusyRecat] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const mediaRef = useRef<HTMLMediaElement | null>(null);

  // Offline translation state (note text + SRT subtitles)
  const noteSrcLang = normalizeTranslateLang(note.language);
  const [translateTarget, setTranslateTarget] = useState(() => (noteSrcLang === 'fa' ? 'en' : 'fa'));
  const [bilingualSrt, setBilingualSrt] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateStatus, setTranslateStatus] = useState<string | null>(null);
  const [translateDl, setTranslateDl] = useState<DownloadProgress | null>(null);
  const [translatedPreview, setTranslatedPreview] = useState<string | null>(null);

  // Hardsub video burn-in state (with optional automatic translate-then-burn!)
  const [hardsubStyle, setHardsubStyle] = useState<HardsubStyle>('box');
  const [hardsubPos, setHardsubPos] = useState<HardsubPosition>('bottom');
  const [hardsubSize, setHardsubSize] = useState<HardsubSize>('md');
  const [hardsubTranslateMode, setHardsubTranslateMode] = useState<'none' | 'translate' | 'bilingual'>(() =>
    noteSrcLang !== 'fa' ? 'translate' : 'none'
  );
  const [hardsubTargetLang, setHardsubTargetLang] = useState(() => (noteSrcLang === 'fa' ? 'en' : 'fa'));
  const [burning, setBurning] = useState(false);
  const [burnPhase, setBurnPhase] = useState<string | null>(null);
  const [burnProgress, setBurnProgress] = useState(0);
  const burnAbortRef = useRef<AbortController | null>(null);

  // Offline TTS state
  const [speaking, setSpeaking] = useState(false);
  const [ttsRate, setTtsRate] = useState(1.0);

  useEffect(() => {
    return () => {
      stopSpeaking();
      burnAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setTitle(note.title);
    setText(note.text);
  }, [note.id, note.title, note.text]);

  const mediaUrl = useMemo(() => {
    if (!note.audioBlob) return null;
    return URL.createObjectURL(note.audioBlob);
  }, [note.audioBlob]);

  const vttUrl = useMemo(() => {
    if (!cues.length) return null;
    const blob = new Blob([cuesToVtt(cues)], { type: 'text/vtt;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [cues]);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  useEffect(() => {
    return () => {
      if (vttUrl) URL.revokeObjectURL(vttUrl);
    };
  }, [vttUrl]);

  const activeWordIdx = useMemo(() => {
    if (!note.words.length || !mediaUrl) return -1;
    let idx = -1;
    for (let i = 0; i < note.words.length; i++) {
      if (note.words[i].start <= currentTime + 0.05) idx = i;
    }
    return idx;
  }, [note.words, currentTime, mediaUrl]);

  const activeCue = useMemo(() => {
    if (!cues.length) return null;
    return cues.find((c) => currentTime >= c.start - 0.05 && currentTime <= c.end + 0.1) || null;
  }, [cues, currentTime]);

  const cat = categories.find((c) => c.id === note.categoryId);
  const baseFileName = (note.fileName ? note.fileName.replace(/\.[^.]+$/, '') : note.title || 'avanegar')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 48);

  const handleSaveText = () => {
    onUpdate({
      ...note,
      title: title.trim() || note.title,
      text: text.trim(),
      updatedAt: Date.now(),
    });
    onNotify('تغییرات یادداشت ذخیره شد.');
  };

  const handleVirastar = () => {
    const cleaned = virastarPersian(text);
    const cleanedSubtitles = cues.length
      ? cues.map((c) => ({ ...c, text: virastarPersian(c.text) }))
      : note.subtitles;
    const cleanedOcr = note.ocrLines?.map((l) => ({ ...l, text: virastarPersian(l.text) }));

    setText(cleaned);
    onUpdate({
      ...note,
      title: virastarPersian(title),
      text: cleaned,
      subtitles: cleanedSubtitles,
      ocrLines: cleanedOcr,
      updatedAt: Date.now(),
    });
    setTitle(virastarPersian(title));
    onNotify('ویراستار فارسی (نیم‌فاصله، ی/ک، اعداد و علائم) اعمال شد.');
  };

  const handleDownloadDocx = () => {
    const blob = createNoteDocxBlob({ ...note, title, text }, cat ? `${cat.icon} ${cat.name}` : 'عمومی');
    downloadBlobFile(blob, `${baseFileName}.docx`);
    onNotify('فایل Word (.docx) ذخیره شد.');
  };

  const handleExportPdf = () => {
    const ok = exportNoteAsPdf({ ...note, title, text }, cat ? `${cat.icon} ${cat.name}` : 'عمومی');
    if (ok) onNotify('پنجره ذخیره PDF باز شد.');
  };

  const handleToggleTts = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const ok = speakText(text, note.language || 'fa', ttsRate, {
      onEnd: () => setSpeaking(false),
      onError: (msg) => {
        setSpeaking(false);
        onNotify(msg);
      },
    });
    if (ok) setSpeaking(true);
  };

  const handleBurnSubtitles = async () => {
    if (!note.audioBlob || !cues.length || burning) return;
    setBurning(true);
    setBurnProgress(0);
    setBurnPhase(null);
    const abort = new AbortController();
    burnAbortRef.current = abort;
    const wl = await acquireWakeLock();
    try {
      let cuesToBurn = cues;
      const shouldTranslate =
        hardsubTranslateMode !== 'none' && hardsubTargetLang !== noteSrcLang;

      if (shouldTranslate) {
        const sourceCues = note.originalSubtitles?.length ? note.originalSubtitles : cues;
        setBurnPhase('مرحله ۱ از ۲ — آماده‌سازی مدل ترجمه TinyTranslate...');
        const translatedCues = await tinyTranslateEngine.translateSubtitles(
          sourceCues,
          noteSrcLang,
          hardsubTargetLang,
          {
            bilingual: hardsubTranslateMode === 'bilingual',
            onDownload: (p) => setTranslateDl(p),
            onProgress: (done, total) => {
              setTranslateDl(null);
              setBurnPhase(`مرحله ۱ از ۲ — ترجمه زیرنویس: خط ${done} از ${total}...`);
              setBurnProgress((done / Math.max(1, total)) * 0.4);
            },
          }
        );
        setTranslateDl(null);
        if (abort.signal.aborted) throw new Error('عملیات لغو شد.');

        cuesToBurn = translatedCues;
        const joinedText = translatedCues.map((c) => c.text).join(' ');
        onUpdate({
          ...note,
          originalSubtitles: note.originalSubtitles?.length ? note.originalSubtitles : sourceCues,
          subtitles: translatedCues,
          text: joinedText,
          updatedAt: Date.now(),
        });
        setText(joinedText);
      }

      setBurnPhase(shouldTranslate ? 'مرحله ۲ از ۲ — در حال چسباندن زیرنویس روی ویدیو...' : 'در حال چسباندن زیرنویس روی ویدیو...');
      const { blob, ext } = await burnSubtitlesToVideo(note.audioBlob, cuesToBurn, {
        style: hardsubStyle,
        position: hardsubPos,
        size: hardsubSize,
        onProgress: (r) => {
          setBurnProgress(shouldTranslate ? 0.4 + r * 0.6 : r);
          setBurnPhase(
            shouldTranslate
              ? `مرحله ۲ از ۲ — چسباندن زیرنویس روی ویدیو (${Math.round(r * 100)}٪)...`
              : `در حال چسباندن زیرنویس روی ویدیو (${Math.round(r * 100)}٪)...`
          );
        },
        signal: abort.signal,
      });
      const suffix =
        hardsubTranslateMode === 'bilingual'
          ? `bilingual-${hardsubTargetLang}`
          : hardsubTranslateMode === 'translate'
          ? `sub-${hardsubTargetLang}`
          : 'subtitled';
      await downloadBlobSmart(blob, `${baseFileName}-${suffix}.${ext}`);
      onNotify(`ویدیو با زیرنویس چسبیده (${ext.toUpperCase()}) ذخیره شد!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در چسباندن زیرنویس روی ویدیو');
    } finally {
      await wl.release();
      setTranslateDl(null);
      setBurnPhase(null);
      burnAbortRef.current = null;
      setBurning(false);
    }
  };

  const handleRestoreOriginalSubtitles = () => {
    if (!note.originalSubtitles?.length) return;
    const orig = note.originalSubtitles;
    const joined = orig.map((c) => c.text).join(' ');
    onUpdate({
      ...note,
      subtitles: orig,
      originalSubtitles: undefined,
      text: joined,
      updatedAt: Date.now(),
    });
    setText(joined);
    onNotify('زیرنویس به زبان اصلی بازگردانده شد.');
  };

  const commitSubtitles = (nextCues: SubtitleCue[], message?: string) => {
    const joinedText = nextCues.map((c) => c.text).join(' ');
    onUpdate({
      ...note,
      subtitles: nextCues,
      text: joinedText,
      updatedAt: Date.now(),
    });
    setText(joinedText);
    if (message) onNotify(message);
  };

  const handlePresetChange = (preset: SubtitlePreset) => {
    setSrtPreset(preset);
    if (!note.words.length) return;
    const next = buildSubtitleCuesForPreset(note.words, note.durationSec, preset);
    onUpdate({ ...note, subtitles: next, updatedAt: Date.now() });
    onNotify(preset === 'reels' ? 'زیرنویس به حالت کوتاه ریلز/شورتس تبدیل شد.' : 'زیرنویس به حالت استاندارد فیلم/یوتیوب تبدیل شد.');
  };

  const handleShiftCues = (delta: number) => {
    const next = shiftSubtitleCues(cues, delta);
    onUpdate({ ...note, subtitles: next, updatedAt: Date.now() });
    onNotify(`زمان‌بندی زیرنویس ${delta > 0 ? `+${delta}` : delta} ثانیه جابه‌جا شد.`);
  };

  const handleSaveCueEdit = (cueId: number) => {
    const clean = editingCueText.trim();
    if (!clean) {
      setEditingCueId(null);
      return;
    }
    const nextCues = cues.map((c) => (c.id === cueId ? { ...c, text: clean } : c));
    commitSubtitles(nextCues, 'متن زیرنویس ویرایش و ذخیره شد.');
    setEditingCueId(null);
  };

  const handleSaveOcrLineEdit = (idx: number) => {
    if (!note.ocrLines) return;
    const clean = editingOcrText.trim();
    if (!clean) {
      setEditingOcrIdx(null);
      return;
    }
    const nextLines = note.ocrLines.map((l, i) => (i === idx ? { ...l, text: clean, unsure: false } : l));
    const joined = nextLines.map((l) => l.text).join('\n');
    const unsureCount = nextLines.filter((l) => l.unsure).length;
    setText(joined);
    onUpdate({
      ...note,
      ocrLines: nextLines,
      ocrMeta: note.ocrMeta ? { ...note.ocrMeta, unsureLines: unsureCount } : undefined,
      text: joined,
      updatedAt: Date.now(),
    });
    setEditingOcrIdx(null);
    onNotify('خط OCR اصلاح شد.');
  };

  const handleCategoryChange = (catId: string) => {
    onUpdate({ ...note, categoryId: catId, manualCategory: true, updatedAt: Date.now() });
  };

  const toggleAction = (id: string) => {
    const next = note.actionItems.map((a) => (a.id === id ? { ...a, done: !a.done } : a));
    onUpdate({ ...note, actionItems: next, updatedAt: Date.now() });
  };

  const deleteAction = (id: string) => {
    const next = note.actionItems.filter((a) => a.id !== id);
    onUpdate({ ...note, actionItems: next, updatedAt: Date.now() });
  };

  const addAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    const item: ActionItem = { id: `manual-${Date.now()}`, text: newTask.trim(), done: false };
    onUpdate({ ...note, actionItems: [...note.actionItems, item], updatedAt: Date.now() });
    setNewTask('');
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSrt = () => {
    if (!cues.length) return;
    downloadTextFile(cuesToSrt(cues), `${baseFileName}.srt`, 'application/x-subrip;charset=utf-8');
    onNotify('فایل زیرنویس SRT دانلود شد.');
  };

  const handleDownloadVtt = () => {
    if (!cues.length) return;
    downloadTextFile(cuesToVtt(cues), `${baseFileName}.vtt`, 'text/vtt;charset=utf-8');
    onNotify('فایل زیرنویس WebVTT دانلود شد.');
  };

  const handleCopyTimestamped = async () => {
    if (!cues.length) return;
    await navigator.clipboard.writeText(cuesToTimestampedText(cues));
    onNotify('متن زمان‌بندی‌شده در کلیپ‌بورد کپی شد.');
  };

  const handleDownloadMedia = () => {
    if (!note.audioBlob) return;
    const ext = note.fileName?.split('.').pop() || (isVideo ? 'mp4' : 'wav');
    downloadBlobFile(note.audioBlob, `${baseFileName}.${ext}`);
  };

  const handleJumpTo = (sec: number) => {
    if (!mediaRef.current) return;
    mediaRef.current.currentTime = sec;
    mediaRef.current.play().catch(() => {});
  };

  const handleRecat = async () => {
    setBusyRecat(true);
    try {
      await onRecategorize({ ...note, title, text });
    } finally {
      setBusyRecat(false);
    }
  };

  const handleTranslateNoteText = async () => {
    if (translating || !text.trim()) return;
    if (noteSrcLang === translateTarget) {
      onNotify('زبان مبدأ و مقصد یکسان است.');
      return;
    }
    setTranslating(true);
    setTranslateStatus('در حال آماده‌سازی مترجم آفلاین...');
    setTranslatedPreview('');
    const wl = await acquireWakeLock();
    try {
      const res = await tinyTranslateEngine.translate(text, noteSrcLang, translateTarget, {
        onDownload: (p) => setTranslateDl(p),
        onPartial: (partial) => {
          setTranslateDl(null);
          setTranslateStatus('در حال ترجمه متن...');
          setTranslatedPreview(partial);
        },
      });
      setTranslatedPreview(res.text);
      onNotify(`متن در ${(res.ms / 1000).toFixed(1)} ثانیه ترجمه شد.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ترجمه متن');
    } finally {
      await wl.release();
      setTranslateDl(null);
      setTranslateStatus(null);
      setTranslating(false);
    }
  };

  const handleTranslateSrtCues = async () => {
    if (translating || !cues.length) return;
    if (noteSrcLang === translateTarget) {
      onNotify('زبان زیرنویس و زبان مقصد یکسان است.');
      return;
    }
    setTranslating(true);
    setTranslateStatus('در حال آماده‌سازی مترجم زیرنویس...');
    const wl = await acquireWakeLock();
    try {
      const sourceCues = note.originalSubtitles?.length ? note.originalSubtitles : cues;
      const nextCues = await tinyTranslateEngine.translateSubtitles(sourceCues, noteSrcLang, translateTarget, {
        bilingual: bilingualSrt,
        onDownload: (p) => setTranslateDl(p),
        onProgress: (done, total) => {
          setTranslateDl(null);
          setTranslateStatus(`در حال ترجمه زیرنویس: خط ${done} از ${total}...`);
        },
      });
      const joinedText = nextCues.map((c) => c.text).join(' ');
      onUpdate({
        ...note,
        originalSubtitles: note.originalSubtitles?.length ? note.originalSubtitles : sourceCues,
        subtitles: nextCues,
        text: joinedText,
        updatedAt: Date.now(),
      });
      setText(joinedText);
      onNotify(
        bilingualSrt ? 'زیرنویس دوزبانه آماده دانلود SRT است!' : 'زیرنویس با موفقیت ترجمه شد و آماده دانلود SRT است!'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ترجمه زیرنویس');
    } finally {
      await wl.release();
      setTranslateDl(null);
      setTranslateStatus(null);
      setTranslating(false);
    }
  };

  const dateStr = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(note.createdAt);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1, flexWrap: 'wrap' }}>
            {cat && (
              <span
                className="cat-badge"
                style={{ background: `${cat.color}18`, color: cat.color, borderColor: `${cat.color}40` }}
              >
                {cat.icon} {cat.name}
              </span>
            )}
            {isVideo && (
              <span className="tag-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Film size={12} />
                ویدیو
              </span>
            )}
            {note.source === 'ocr' && <span className="tag-pill">📄 خط‌خوان OCR</span>}
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{dateStr}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => onUpdate({ ...note, pinned: !note.pinned, updatedAt: Date.now() })}
              title={note.pinned ? 'برداشتن پین' : 'پین کردن'}
              style={{ color: note.pinned ? 'var(--accent)' : undefined }}
            >
              <Pin size={15} />
            </button>
            <button className="btn btn-ghost btn-sm" onClick={handleCopy} title="کپی متن">
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'کپی شد' : 'کپی'}
            </button>
            <button className="icon-btn-xs" onClick={onClose} aria-label="بستن">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {/* Title & Category */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
            <div className="field">
              <label>عنوان یادداشت</label>
              <input
                className="input-box"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => {
                  if (title.trim() && title.trim() !== note.title) {
                    onUpdate({ ...note, title: title.trim(), updatedAt: Date.now() });
                  }
                }}
              />
            </div>
            <div className="field">
              <label>دسته‌بندی</label>
              <select
                className="select-box"
                value={note.categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Metadata & Quick Tools (Virastar, DOCX, Re-categorize) */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div className="note-tags">
              <span className="tag-pill">زبان: {getLangLabel(note.language)}</span>
              {note.durationSec > 0 && <span className="tag-pill">مدت: {Math.round(note.durationSec)} ثانیه</span>}
              {note.ocrMeta && (
                <span className="tag-pill">
                  {note.ocrMeta.pageCount} صفحه · {note.ocrMeta.lineCount} خط ({(note.ocrMeta.ms / 1000).toFixed(1)} ثانیه)
                </span>
              )}
              {note.ocrMeta && note.ocrMeta.unsureLines > 0 && (
                <span className="tag-pill" style={{ color: 'var(--warn)', borderColor: 'var(--warn)' }}>
                  {note.ocrMeta.unsureLines} خط مشکوک
                </span>
              )}
              {hasSubtitles && <span className="tag-pill">{cues.length} خط زیرنویس</span>}
              {note.rtf && note.rtf > 0 && <span className="tag-pill">سرعت: {(1 / note.rtf).toFixed(1)}×</span>}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {isTtsSupported() && (
                <>
                  <button
                    type="button"
                    className={`btn btn-sm ${speaking ? 'btn-danger' : 'btn-secondary'}`}
                    onClick={handleToggleTts}
                    title="خواندن متن با صدا (TTS آفلاین)"
                  >
                    {speaking ? <Square size={13} /> : <Volume2 size={14} color="var(--accent)" />}
                    {speaking ? 'توقف صدا' : 'خوانش صوتی'}
                  </button>
                  <select
                    className="select-box"
                    style={{ padding: '4px 8px', fontSize: 12 }}
                    value={ttsRate}
                    onChange={(e) => setTtsRate(Number(e.target.value))}
                    aria-label="سرعت خوانش صوتی"
                  >
                    <option value={0.8}>0.8×</option>
                    <option value={1}>1×</option>
                    <option value={1.25}>1.25×</option>
                    <option value={1.5}>1.5×</option>
                  </select>
                </>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleVirastar} title="اصلاح نیم‌فاصله، ی/ک، اعداد و علائم فارسی">
                <Wand2 size={14} color="var(--accent)" />
                ویراستار فارسی
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadDocx} title="خروجی فایل Word">
                <FileText size={14} />
                Word
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportPdf} title="خروجی PDF تایپ‌شده فارسی">
                <FileDown size={14} />
                PDF
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleRecat} disabled={busyRecat}>
                {busyRecat ? <RefreshCw size={14} /> : <Sparkles size={14} />}
                دسته‌بندی مجدد
              </button>
            </div>
          </div>

          {note.summary && (
            <div className="progress-banner" style={{ gap: 2 }}>
              <strong style={{ fontSize: 12 }}>خلاصه هوشمند:</strong>
              <span>{note.summary}</span>
            </div>
          )}

          {/* Recording Bookmarks (Timestamp Tags) */}
          {note.bookmarks && note.bookmarks.length > 0 && (
            <div className="quick-text-box" style={{ gap: 8 }}>
              <strong style={{ fontSize: 12.5 }}>⭐ نشانه‌گذاری‌های حین ضبط ({note.bookmarks.length})</strong>
              <div className="note-tags">
                {note.bookmarks.map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    className="tag-pill"
                    style={{ cursor: 'pointer', color: 'var(--accent)', fontWeight: 700 }}
                    onClick={() => {
                      if (mediaRef.current) {
                        mediaRef.current.currentTime = bm.sec;
                        mediaRef.current.play().catch(() => {});
                      }
                    }}
                  >
                    {formatShortTime(bm.sec)} — {bm.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Offline Meeting Minutes (Extractive Summary, Decisions, Numbers & Topics) */}
          {text.trim().length >= 80 && (() => {
            const mins = generateOfflineMeetingMinutes(text);
            return (
              <details className="quick-text-box" style={{ gap: 8 }}>
                <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>
                  📋 صورت‌جلسه و خلاصه هوشمند آفلاین (بدون نیاز به اینترنت)
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, fontSize: 13 }}>
                  {mins.bullets.length > 0 && (
                    <div>
                      <strong style={{ color: 'var(--accent)', fontSize: 12 }}>نکات کلیدی:</strong>
                      <ul style={{ margin: '4px 0 0', paddingRight: 18 }}>
                        {mins.bullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {mins.decisions.length > 0 && (
                    <div>
                      <strong style={{ color: 'var(--success)', fontSize: 12 }}>مصوبات و اقدامات گفته‌شده:</strong>
                      <ul style={{ margin: '4px 0 0', paddingRight: 18 }}>
                        {mins.decisions.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {mins.numbersAndDates.length > 0 && (
                    <div className="note-tags">
                      {mins.numbersAndDates.map((n, i) => (
                        <span key={i} className="tag-pill">🔢 {n}</span>
                      ))}
                    </div>
                  )}
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const summaryText = mins.bullets.join(' • ');
                        onUpdate({ ...note, summary: summaryText, updatedAt: Date.now() });
                        onNotify('خلاصه جلسه در یادداشت ذخیره شد.');
                      }}
                    >
                      ذخیره به‌عنوان خلاصه یادداشت
                    </button>
                  </div>
                </div>
              </details>
            );
          })()}

          {isVideo && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <a
                href="https://zirnegar-subtitles.dffdsasdasdas.workers.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                🎬 باز کردن استودیو حرفه‌ای زیرنویس (زیرنگار)
              </a>
            </div>
          )}

          {/* Offline Translation Bar (Note text & SRT subtitles) */}
          <div className="quick-text-box" style={{ gap: 8 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                <Languages size={16} color="var(--accent)" />
                ترجمه آفلاین (TinyTranslate)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <select
                  className="select-box"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  value={translateTarget}
                  onChange={(e) => setTranslateTarget(e.target.value)}
                  disabled={translating}
                  aria-label="زبان مقصد ترجمه"
                >
                  {TRANSLATE_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      به {l.nameFa} ({l.nativeName})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleTranslateNoteText}
                  disabled={translating || !text.trim()}
                >
                  ترجمه متن
                </button>
                {hasSubtitles && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleTranslateSrtCues}
                    disabled={translating}
                  >
                    <Subtitles size={13} />
                    ترجمه زیرنویس SRT
                  </button>
                )}
              </div>
            </div>

            {hasSubtitles && (
              <label className="merge-toggle" style={{ fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={bilingualSrt}
                  onChange={(e) => setBilingualSrt(e.target.checked)}
                  disabled={translating}
                />
                <span>ساخت زیرنویس دوزبانه (نگه داشتن جمله اصلی + ترجمه زیر آن)</span>
              </label>
            )}

            {translateDl && (
              <div className="progress-banner">
                <div className="progress-row">
                  <span>
                    {translateDl.phase === 'downloading'
                      ? `در حال دانلود ${translateDl.modelName}...`
                      : `در حال بارگذاری ${translateDl.modelName}...`}
                  </span>
                  <span>
                    {(translateDl.loaded / 1e6).toFixed(1)} / {(translateDl.total / 1e6).toFixed(1)} MB
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, (translateDl.loaded / Math.max(1, translateDl.total)) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {translateStatus && !translateDl && (
              <div className="progress-banner">
                <span>{translateStatus}</span>
              </div>
            )}

            {translatedPreview !== null && translatedPreview.length > 0 && (
              <div className="translated-preview-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12, color: 'var(--accent)' }}>خروجی ترجمه:</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(translatedPreview);
                        onNotify('ترجمه کپی شد.');
                      }}
                    >
                      <Copy size={13} />
                      کپی
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setText(translatedPreview);
                        onUpdate({
                          ...note,
                          text: translatedPreview,
                          language: translateTarget,
                          updatedAt: Date.now(),
                        });
                        setTranslatedPreview(null);
                        onNotify('متن ترجمه‌شده در یادداشت ذخیره شد.');
                      }}
                    >
                      جایگزینی در یادداشت
                    </button>
                  </div>
                </div>
                <div dir="auto" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>
                  {translatedPreview}
                </div>
              </div>
            )}
          </div>

          {/* Image, Video or Audio Preview */}
          {mediaUrl && isImage && (
            <div className="media-box">
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>تصویر اسکن‌شده ({note.fileName || 'سند'})</span>
              <img src={mediaUrl} alt={note.title} className="ocr-preview-img" />
            </div>
          )}

          {mediaUrl && !isImage && (
            <div className="media-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {isVideo
                    ? 'پخش ویدیو همراه با زیرنویس هم‌زمان (روی هر جمله کلیک کنید تا به همان ثانیه برود)'
                    : 'پخش صوت (برای پرش به هر بخش، روی جمله یا کلمه دلخواه کلیک کنید)'}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={handleDownloadMedia}>
                  <Download size={14} />
                  {isVideo ? 'دانلود ویدیو' : 'دانلود ویس'}
                </button>
              </div>

              {isVideo ? (
                <div className="video-stage">
                  <video
                    ref={(el) => {
                      mediaRef.current = el;
                    }}
                    className="video-player"
                    controls
                    playsInline
                    src={mediaUrl}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  >
                    {vttUrl && (
                      <track
                        kind="subtitles"
                        src={vttUrl}
                        srcLang={note.language || 'fa'}
                        label={getLangLabel(note.language)}
                        default
                      />
                    )}
                  </video>
                  {activeCue && (
                    <div className="live-subtitle-bar" dir="auto">
                      {activeCue.text}
                    </div>
                  )}
                </div>
              ) : (
                <audio
                  ref={(el) => {
                    mediaRef.current = el;
                  }}
                  className="audio-player"
                  controls
                  src={mediaUrl}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                />
              )}
            </div>
          )}

          {/* SRT Pro Studio Bar */}
          {hasSubtitles && (
            <div className="srt-export-bar" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13 }}>
                  <Subtitles size={17} color="var(--accent)" />
                  استودیو زیرنویس استاندارد
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadSrt}>
                    <Download size={14} />
                    دانلود SRT
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadVtt}>
                    <Download size={14} />
                    دانلود VTT
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTimestamped}>
                    <Copy size={14} />
                    کپی زمان‌دار
                  </button>
                </div>
              </div>

              <div className="srt-pro-controls">
                {note.words.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700 }}>فرمت خط‌ها:</span>
                    <button
                      type="button"
                      className={`btn btn-sm ${srtPreset === 'standard' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => handlePresetChange('standard')}
                    >
                      فیلم / یوتیوب
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${srtPreset === 'reels' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => handlePresetChange('reels')}
                    >
                      کوتاه (ریلز / شورتس)
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700 }}>شیفت زمان:</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleShiftCues(-0.5)} dir="ltr">
                    -0.5s
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleShiftCues(-0.1)} dir="ltr">
                    -0.1s
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleShiftCues(0.1)} dir="ltr">
                    +0.1s
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleShiftCues(0.5)} dir="ltr">
                    +0.5s
                  </button>
                </div>
              </div>

              {/* Hardsub Burn-in Video Export (with optional Translate-then-Burn!) */}
              {isVideo && note.audioBlob && (
                <div className="hardsub-box">
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5 }}>
                      <Clapperboard size={15} color="var(--accent)" />
                      ترجمه و چسباندن دائمی زیرنویس روی ویدیو (Hardsub آفلاین)
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {note.originalSubtitles && note.originalSubtitles.length > 0 && !burning && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={handleRestoreOriginalSubtitles}
                          title="برگشت به زیرنویس زبان اصلی قبل از ترجمه"
                        >
                          بازگردانی زبان اصلی
                        </button>
                      )}
                      {burning ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => burnAbortRef.current?.abort()}
                        >
                          لغو ({Math.round(burnProgress * 100)}٪)
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleBurnSubtitles}
                          disabled={translating}
                        >
                          <Clapperboard size={14} />
                          {hardsubTranslateMode === 'none'
                            ? 'ساخت ویدیو با زیرنویس'
                            : hardsubTranslateMode === 'bilingual'
                            ? 'ترجمه دوزبانه و چسباندن روی ویدیو'
                            : 'ترجمه و چسباندن روی ویدیو'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Step 1: Optional Translation before Burning */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <select
                      className="select-box"
                      style={{ padding: '5px 9px', fontSize: 12 }}
                      value={hardsubTranslateMode}
                      onChange={(e) => setHardsubTranslateMode(e.target.value as 'none' | 'translate' | 'bilingual')}
                      disabled={burning || translating}
                      aria-label="حالت ترجمه زیرنویس ویدیو"
                    >
                      <option value="none">زیرنویس فعلی (بدون ترجمه)</option>
                      <option value="translate">ابتدا با TinyTranslate ترجمه کن، بعد بچسبان</option>
                      <option value="bilingual">زیرنویس دوزبانه بساز (اصلی + ترجمه) و بچسبان</option>
                    </select>

                    {hardsubTranslateMode !== 'none' && (
                      <select
                        className="select-box"
                        style={{ padding: '5px 9px', fontSize: 12 }}
                        value={hardsubTargetLang}
                        onChange={(e) => setHardsubTargetLang(e.target.value)}
                        disabled={burning || translating}
                        aria-label="زبان مقصد زیرنویس ویدیو"
                      >
                        {TRANSLATE_LANGS.map((l) => (
                          <option key={l.code} value={l.code}>
                            ترجمه به: {l.nameFa} ({l.nativeName})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Step 2: Subtitle visual style controls */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <select
                      className="select-box"
                      style={{ padding: '4px 8px', fontSize: 12 }}
                      value={hardsubStyle}
                      onChange={(e) => setHardsubStyle(e.target.value as HardsubStyle)}
                      disabled={burning}
                      aria-label="استایل زیرنویس"
                    >
                      <option value="box">استایل: کادر تیره (کلاسیک)</option>
                      <option value="cinema">استایل: زرد سینمایی با سایه</option>
                      <option value="reels">استایل: ریلز مدرن (هایلایت)</option>
                    </select>
                    <select
                      className="select-box"
                      style={{ padding: '4px 8px', fontSize: 12 }}
                      value={hardsubSize}
                      onChange={(e) => setHardsubSize(e.target.value as HardsubSize)}
                      disabled={burning}
                      aria-label="اندازه فونت زیرنویس"
                    >
                      <option value="sm">فونت: کوچک</option>
                      <option value="md">فونت: متوسط</option>
                      <option value="lg">فونت: بزرگ</option>
                    </select>
                    <select
                      className="select-box"
                      style={{ padding: '4px 8px', fontSize: 12 }}
                      value={hardsubPos}
                      onChange={(e) => setHardsubPos(e.target.value as HardsubPosition)}
                      disabled={burning}
                      aria-label="موقعیت زیرنویس"
                    >
                      <option value="bottom">موقعیت: پایین</option>
                      <option value="middle">موقعیت: وسط (ریلز)</option>
                      <option value="top">موقعیت: بالا</option>
                    </select>
                  </div>

                  {/* Live visual preview of subtitle style */}
                  <div className="hardsub-preview-stage">
                    <span className={`hardsub-preview-chip style-${hardsubStyle} size-${hardsubSize}`} dir="auto">
                      {cues[0]?.text || 'پیش‌نمایش زیرنویس فارسی روی ویدیو'}
                    </span>
                  </div>

                  {burnPhase && (
                    <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>{burnPhase}</div>
                  )}

                  {burning && (
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${Math.round(burnProgress * 100)}%` }} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Transcript / Subtitle / OCR Lines Tabs */}
          <div className="field">
            <div className="tabs-row">
              {hasOcrLines && (
                <button
                  type="button"
                  className={`tab-btn ${activeTab === 'ocr' ? 'active' : ''}`}
                  onClick={() => setActiveTab('ocr')}
                >
                  خطوط OCR ({note.ocrLines!.length})
                </button>
              )}
              {hasSubtitles && (
                <button
                  type="button"
                  className={`tab-btn ${activeTab === 'srt' ? 'active' : ''}`}
                  onClick={() => setActiveTab('srt')}
                >
                  زیرنویس جمله‌به‌جمله ({cues.length})
                </button>
              )}
              {note.words.length > 0 && (
                <button
                  type="button"
                  className={`tab-btn ${activeTab === 'words' ? 'active' : ''}`}
                  onClick={() => setActiveTab('words')}
                >
                  متن همگام کلمه‌ای
                </button>
              )}
              <button
                type="button"
                className={`tab-btn ${activeTab === 'edit' ? 'active' : ''}`}
                onClick={() => setActiveTab('edit')}
              >
                ویرایش متن کامل
              </button>
            </div>

            {activeTab === 'ocr' && hasOcrLines ? (
              <div className="subtitle-list">
                {note.ocrLines!.map((line, idx) => {
                  const isEditing = editingOcrIdx === idx;
                  return (
                    <div
                      key={idx}
                      className={`subtitle-row ${line.unsure ? 'ocr-unsure' : ''}`}
                      onClick={() => {
                        if (!isEditing) {
                          setEditingOcrIdx(idx);
                          setEditingOcrText(line.text);
                        }
                      }}
                    >
                      <div className="subtitle-row-meta">
                        <span className="subtitle-index">
                          خط #{idx + 1}
                          {note.ocrMeta && note.ocrMeta.pageCount > 1 ? ` (صفحه ${line.page})` : ''}
                        </span>
                        {line.unsure && (
                          <span className="unsure-badge">
                            <AlertTriangle size={12} />
                            نیاز به بازبینی ({Math.round(line.conf * 100)}٪)
                          </span>
                        )}
                        {!isEditing && (
                          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>برای ویرایش کلیک کنید</span>
                        )}
                      </div>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            className="input-box"
                            value={editingOcrText}
                            onChange={(e) => setEditingOcrText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveOcrLineEdit(idx);
                              if (e.key === 'Escape') setEditingOcrIdx(null);
                            }}
                            autoFocus
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSaveOcrLineEdit(idx)}>
                            ذخیره
                          </button>
                        </div>
                      ) : (
                        <div className="subtitle-row-text">{line.text}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : activeTab === 'srt' && hasSubtitles ? (
              <div className="subtitle-list">
                {cues.map((cue, idx) => {
                  const isActive = activeCue?.id === cue.id;
                  const isEditing = editingCueId === cue.id;
                  return (
                    <div
                      key={cue.id}
                      className={`subtitle-row ${isActive ? 'active' : ''}`}
                      onClick={() => !isEditing && handleJumpTo(cue.start)}
                    >
                      <div className="subtitle-row-meta">
                        <span className="subtitle-index">#{idx + 1}</span>
                        <span className="subtitle-time" dir="ltr">
                          {formatSrtTime(cue.start)} → {formatSrtTime(cue.end)}
                        </span>
                        {!isEditing && (
                          <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                            {cue.text.trim().split(/\s+/).length >= 2 && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 11 }}
                                title="شکستن این خط به دو خط"
                                onClick={() => commitSubtitles(splitSubtitleCue(cues, idx), 'خط زیرنویس به دو خط تقسیم شد.')}
                              >
                                <Scissors size={12} />
                              </button>
                            )}
                            {idx < cues.length - 1 && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 11 }}
                                title="ادغام با خط بعدی"
                                onClick={() => commitSubtitles(mergeSubtitleCueWithNext(cues, idx), 'با خط بعدی ادغام شد.')}
                              >
                                <Merge size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 8px', fontSize: 11.5 }}
                              onClick={() => {
                                setEditingCueId(cue.id);
                                setEditingCueText(cue.text);
                              }}
                            >
                              ویرایش
                            </button>
                          </div>
                        )}
                      </div>

                      {isEditing ? (
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            className="input-box"
                            value={editingCueText}
                            onChange={(e) => setEditingCueText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveCueEdit(cue.id);
                              if (e.key === 'Escape') setEditingCueId(null);
                            }}
                            autoFocus
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSaveCueEdit(cue.id)}>
                            ذخیره
                          </button>
                        </div>
                      ) : (
                        <div className="subtitle-row-text">{cue.text}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : activeTab === 'words' && note.words.length > 0 ? (
              <div className="word-transcript">
                {note.words.map((w, i) => {
                  if (w.text === '\n' || w.text === '\n\n') return <br key={i} />;
                  const prev = i > 0 ? note.words[i - 1] : null;
                  const needSpace = prev && prev.text !== '\n' && prev.text !== '\n\n' && !w.join;
                  return (
                    <React.Fragment key={i}>
                      {needSpace ? ' ' : ''}
                      <span
                        className={`word-span ${i === activeWordIdx ? 'active' : ''}`}
                        onClick={() => handleJumpTo(w.start)}
                        title={`${w.start.toFixed(1)}s`}
                      >
                        {w.text}
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <textarea className="textarea-box" value={text} onChange={(e) => setText(e.target.value)} />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button className="btn btn-primary btn-sm" onClick={handleSaveText}>
                    ذخیره متن
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Action Items */}
          <div className="field">
            <label>کارهای استخراج‌شده ({note.actionItems.length})</label>
            <div className="checklist">
              {note.actionItems.map((item) => (
                <div key={item.id} className={`check-item ${item.done ? 'done' : ''}`}>
                  <input type="checkbox" checked={item.done} onChange={() => toggleAction(item.id)} />
                  <span style={{ flex: 1 }}>{item.text}</span>
                  <button className="icon-btn-xs" onClick={() => deleteAction(item.id)} aria-label="حذف کار">
                    <X size={14} />
                  </button>
                </div>
              ))}
              <form onSubmit={addAction} style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input-box"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  placeholder="افزودن کار یا یادآوری جدید..."
                />
                <button type="submit" className="btn btn-secondary btn-sm">
                  <Plus size={15} />
                  افزودن
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => {
              onDelete(note.id);
              onClose();
            }}
          >
            <Trash2 size={15} />
            حذف یادداشت
          </button>
          <button className="btn btn-primary" onClick={onClose}>
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
