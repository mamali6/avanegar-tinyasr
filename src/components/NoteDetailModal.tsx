import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Film,
  Pin,
  Plus,
  RefreshCw,
  Sparkles,
  Subtitles,
  Trash2,
  X,
} from 'lucide-react';
import { getLangLabel } from '../engine/models';
import {
  buildSubtitleCues,
  cuesToSrt,
  cuesToTimestampedText,
  cuesToVtt,
  formatSrtTime,
  isVideoNote,
  type SubtitleCue,
} from '../subtitles/srt';
import type { ActionItem, Category, VoiceNote } from '../types';

interface Props {
  note: VoiceNote;
  categories: Category[];
  onUpdate: (updated: VoiceNote) => void;
  onRecategorize: (note: VoiceNote) => Promise<void>;
  onDelete: (id: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const cues: SubtitleCue[] = useMemo(() => {
    if (note.subtitles && note.subtitles.length > 0) return note.subtitles;
    return buildSubtitleCues(note.words, note.durationSec);
  }, [note.subtitles, note.words, note.durationSec]);

  const hasSubtitles = cues.length > 0;

  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(note.text);
  const [activeTab, setActiveTab] = useState<'srt' | 'words' | 'edit'>(() => {
    if (isVideo && hasSubtitles) return 'srt';
    if (hasSubtitles) return 'srt';
    if (note.words.length > 0) return 'words';
    return 'edit';
  });
  const [editingCueId, setEditingCueId] = useState<number | null>(null);
  const [editingCueText, setEditingCueText] = useState('');
  const [newTask, setNewTask] = useState('');
  const [copied, setCopied] = useState(false);
  const [busyRecat, setBusyRecat] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const mediaRef = useRef<HTMLMediaElement | null>(null);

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

  const baseFileName = (note.fileName ? note.fileName.replace(/\.[^.]+$/, '') : note.title || 'subtitle')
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

  const handleSaveCueEdit = (cueId: number) => {
    const clean = editingCueText.trim();
    if (!clean) {
      setEditingCueId(null);
      return;
    }
    const nextCues = cues.map((c) => (c.id === cueId ? { ...c, text: clean } : c));
    const joinedText = nextCues.map((c) => c.text).join(' ');
    onUpdate({
      ...note,
      subtitles: nextCues,
      text: joinedText,
      updatedAt: Date.now(),
    });
    setText(joinedText);
    setEditingCueId(null);
    onNotify('متن زیرنویس ویرایش و ذخیره شد.');
  };

  const handleCategoryChange = (catId: string) => {
    onUpdate({
      ...note,
      categoryId: catId,
      manualCategory: true,
      updatedAt: Date.now(),
    });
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
    const item: ActionItem = {
      id: `manual-${Date.now()}`,
      text: newTask.trim(),
      done: false,
    };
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
    if (!mediaUrl) return;
    const ext = note.fileName?.split('.').pop() || (isVideo ? 'mp4' : 'wav');
    const a = document.createElement('a');
    a.href = mediaUrl;
    a.download = `${baseFileName}.${ext}`;
    a.click();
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

  const cat = categories.find((c) => c.id === note.categoryId);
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
            {note.source === 'ocr' && (
              <span className="tag-pill">
                📄 خط‌خوان OCR
              </span>
            )}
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
          {/* Title & Category Controls */}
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

          {/* Metadata & Re-categorize */}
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
                <span className="tag-pill" style={{ color: 'var(--warn)' }}>
                  {note.ocrMeta.unsureLines} خط نیازمند بازبینی
                </span>
              )}
              {hasSubtitles && <span className="tag-pill">{cues.length} خط زیرنویس</span>}
              {note.rtf && note.rtf > 0 && (
                <span className="tag-pill">سرعت تبدیل: {(1 / note.rtf).toFixed(1)}×</span>
              )}
              {note.matchedKeywords.length > 0 && (
                <span className="tag-pill">
                  تشخیص از: {note.matchedKeywords.slice(0, 3).join('، ')} ({Math.round(note.confidence * 100)}٪)
                </span>
              )}
            </div>
            <button className="btn btn-secondary btn-sm" onClick={handleRecat} disabled={busyRecat}>
              {busyRecat ? <RefreshCw size={14} /> : <Sparkles size={14} />}
              دسته‌بندی مجدد هوشمند
            </button>
          </div>

          {note.summary && (
            <div className="progress-banner" style={{ gap: 2 }}>
              <strong style={{ fontSize: 12 }}>خلاصه هوشمند:</strong>
              <span>{note.summary}</span>
            </div>
          )}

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

          {/* SRT Export Bar */}
          {hasSubtitles && (
            <div className="srt-export-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13 }}>
                <Subtitles size={17} color="var(--accent)" />
                خروجی زیرنویس استاندارد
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
                  کپی با زمان‌بندی
                </button>
              </div>
            </div>
          )}

          {/* Transcript / Subtitle Tabs */}
          <div className="field">
            <div className="tabs-row">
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

            {activeTab === 'srt' && hasSubtitles ? (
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
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 8px', fontSize: 11.5 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCueId(cue.id);
                              setEditingCueText(cue.text);
                            }}
                          >
                            ویرایش
                          </button>
                        )}
                      </div>

                      {isEditing ? (
                        <div
                          style={{ display: 'flex', gap: 6, marginTop: 6 }}
                          onClick={(e) => e.stopPropagation()}
                        >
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
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSaveCueEdit(cue.id)}
                          >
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
