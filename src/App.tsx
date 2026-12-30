import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Bookmark,
  Camera,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  Edit3,
  FileAudio,
  FileImage,
  FileText,
  Film,
  FolderPlus,
  HardDriveDownload,
  Languages,
  Lock,
  Menu,
  MessageSquareText,
  Mic,
  Moon,
  Pause,
  Pin,
  Play,
  RefreshCw,
  ScanText,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Subtitles,
  Sun,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { categorizeOffline, categorizeWithAI } from './categorizer/categorizer';
import { ArchiveChatModal } from './components/ArchiveChatModal';
import { CategoryModal } from './components/CategoryModal';
import { LockScreen } from './components/LockScreen';
import { NoteDetailModal } from './components/NoteDetailModal';
import { SettingsModal } from './components/SettingsModal';
import { TasksHub } from './components/TasksHub';
import { TranslatorStudio } from './components/TranslatorStudio';
import { getLangLabel, MODELS } from './engine/models';
import { tinyASREngine, wordsToText, type LiveTranscriptUpdate } from './engine/tinyasrEngine';
import { khatkhanEngine } from './ocr/khatkhanEngine';
import { tinyTranslateEngine } from './translate/tinytranslateEngine';
import {
  deleteCategory,
  deleteNote,
  exportNotesAsJson,
  exportNotesAsMarkdown,
  getAllCategories,
  getAllNotes,
  importBackupJson,
  loadAIConfig,
  saveAIConfig,
  saveCategory,
  saveNote,
} from './storage/db';
import { buildSubtitleCues, cuesToSrt, isVideoNote } from './subtitles/srt';
import type { AIConfig, Category, DownloadProgress, OcrLineData, RecordingBookmark, TranscriptWord, VoiceNote } from './types';
import { decryptBackupJson, encryptBackupJson, hasPinLock, isEncryptedBackup } from './utils/cryptoBackup';
import { applyCustomDictionary } from './utils/customDictionary';
import { downloadTextSmart, getAndroidBridge } from './utils/fileDownload';
import { acquireWakeLock, type WakeLockHandle } from './utils/wakeLock';

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function downloadBlob(content: string, filename: string, mime: string) {
  downloadTextSmart(content, filename, mime).catch(() => {});
}

const QUICK_LANGUAGES = [
  { code: 'fa', label: 'فارسی (پیشنهادی — مدل ۳۵.۸ MB)' },
  { code: 'auto', label: 'تشخیص خودکار زبان (TinyLID)' },
  { code: 'en', label: 'انگلیسی (English)' },
  { code: 'ar', label: 'عربی (العربية)' },
  { code: 'tr', label: 'ترکی استانبولی (Türkçe)' },
  { code: 'ku-Sorani', label: 'کردی سورانی' },
  { code: 'fr', label: 'فرانسوی (Français)' },
  { code: 'de', label: 'آلمانی (Deutsch)' },
  { code: 'ru', label: 'روسی (Русский)' },
  { code: 'es', label: 'اسپانیایی (Español)' },
  { code: 'zh-Hans', label: 'چینی (中文)' },
];

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('avanegar.theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [engineState, setEngineState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [engineInfo, setEngineInfo] = useState('در حال راه‌اندازی موتور WebAssembly...');
  const [language, setLanguage] = useState('fa');

  const [categories, setCategories] = useState<Category[]>([]);
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  const [aiConfig, setAiConfig] = useState<AIConfig>(() => loadAIConfig());

  // Navigation & filters
  const [selectedFilter, setSelectedFilter] = useState<string>('all'); // 'all' | 'pinned' | categoryId
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'longest'>('newest');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isRecPaused, setIsRecPaused] = useState(false);
  const [recBookmarks, setRecBookmarks] = useState<RecordingBookmark[]>([]);
  const [recSeconds, setRecSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(Array(16).fill(0.12));
  const [liveUpdate, setLiveUpdate] = useState<LiveTranscriptUpdate | null>(null);

  // File processing & model download state
  const [dlProgress, setDlProgress] = useState<DownloadProgress | null>(null);
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [fileProgress, setFileProgress] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Quick text test box
  const [showQuickText, setShowQuickText] = useState(false);
  const [quickText, setQuickText] = useState('');

  // Studio mode ('voice' | 'ocr' | 'translate') & batch merge option
  const [studioMode, setStudioMode] = useState<'voice' | 'ocr' | 'translate'>('voice');
  const [mergeMultiFiles, setMergeMultiFiles] = useState(false);

  // Offline / PWA / Native Android state
  const isNativeAndroid = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
  );
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [offlineReady, setOfflineReady] = useState(false);
  const [ocrOfflineReady, setOcrOfflineReady] = useState(false);
  const [translateOfflineReady, setTranslateOfflineReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  // Modals, LockScreen & toast
  const [locked, setLocked] = useState(() => hasPinLock());
  const [pinConfigured, setPinConfigured] = useState(() => hasPinLock());
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null | undefined>(undefined);
  const [showSettings, setShowSettings] = useState(false);
  const [showArchiveChat, setShowArchiveChat] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ocrInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const notesSectionRef = useRef<HTMLElement | null>(null);
  const wakeLockRef = useRef<WakeLockHandle | null>(null);
  const timerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('avanegar.theme', theme);
  }, [theme]);

  // Initial load: DB + TinyASR WASM + Offline/PWA listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    (async () => {
      const [cats, savedNotes, cached, ocrCached, trCached] = await Promise.all([
        getAllCategories(),
        getAllNotes(),
        tinyASREngine.getCachedModels(),
        khatkhanEngine.isOcrCached(),
        tinyTranslateEngine.isEnFaCached(),
      ]);
      setCategories(cats);
      setNotes(savedNotes);
      setOfflineReady(cached.includes('fa.tzf'));
      setOcrOfflineReady(ocrCached);
      setTranslateOfflineReady(trCached);
    })();

    tinyASREngine
      .init((s) => setEngineInfo(s))
      .then(({ threads }) => {
        setEngineState('ready');
        setEngineInfo(`موتور TinyASR آماده (${threads} رشته پردازشی)`);
      })
      .catch((err) => {
        setEngineState('error');
        setEngineInfo(`خطا در راه‌اندازی موتور: ${err.message}`);
        setErrorMsg(`موتور WebAssembly بارگذاری نشد: ${err.message}`);
      });

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handlePrepareOffline = async () => {
    setErrorMsg(null);
    try {
      await navigator.storage?.persist?.().catch(() => {});
      await tinyASREngine.ensureModel('fa.tzf', (p) => setDlProgress(p));
      setDlProgress(null);
      setOfflineReady(true);
      notify('مدل صوتی فارسی در حافظه دستگاه ذخیره شد؛ حالا بدون اینترنت هم کار می‌کند!');
    } catch (err) {
      setDlProgress(null);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دانلود مدل آفلاین');
    }
  };

  const handlePrepareOfflineOcr = async () => {
    setErrorMsg(null);
    try {
      await navigator.storage?.persist?.().catch(() => {});
      await khatkhanEngine.preload((p) => setDlProgress(p));
      setDlProgress(null);
      setOcrOfflineReady(true);
      notify('مدل خط‌خوان فارسی (OCR) در حافظه ذخیره شد و آفلاین آماده است!');
    } catch (err) {
      setDlProgress(null);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دانلود مدل خط‌خوان');
    }
  };

  const handlePrepareOfflineTranslate = async () => {
    setErrorMsg(null);
    try {
      await navigator.storage?.persist?.().catch(() => {});
      await tinyTranslateEngine.prepareOfflineEnFa((p) => setDlProgress(p));
      setDlProgress(null);
      setTranslateOfflineReady(true);
      notify('مترجم آفلاین انگلیسی ↔ فارسی ذخیره شد و بدون اینترنت آماده است!');
    } catch (err) {
      setDlProgress(null);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دانلود مدل مترجم');
    }
  };

  const handleInstallPWA = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res?.outcome === 'accepted') {
      setInstallPrompt(null);
      notify('اپ آوانگار روی دستگاه نصب شد.');
    }
  };

  const runCategorization = useCallback(
    async (text: string, cats: Category[]) => {
      if (aiConfig.enabled && aiConfig.apiKey.trim()) {
        try {
          return await categorizeWithAI(text, cats, aiConfig);
        } catch (err) {
          notify(`هوش مصنوعی پاسخ نداد؛ از دسته‌بندی آفلاین استفاده شد (${err instanceof Error ? err.message : ''})`);
        }
      }
      return categorizeOffline(text, cats);
    },
    [aiConfig, notify]
  );

  const createNoteFromTranscript = useCallback(
    async (payload: {
      text: string;
      words: VoiceNote['words'];
      language: string;
      durationSec: number;
      rtf?: number;
      source: VoiceNote['source'];
      fileName?: string;
      ocrMeta?: VoiceNote['ocrMeta'];
      ocrLines?: OcrLineData[];
      bookmarks?: RecordingBookmark[];
      audioBlob?: Blob;
      audioMime?: string;
    }) => {
      const cleanText = applyCustomDictionary(payload.text.trim());
      if (!cleanText) {
        notify(payload.source === 'ocr' ? 'متن فارسی قابل خواندنی در این تصویر پیدا نشد.' : 'متنی در این ویس تشخیص داده نشد.');
        return;
      }
      const res = await runCategorization(cleanText, categories);
      const subtitles = buildSubtitleCues(payload.words, payload.durationSec);
      const now = Date.now();
      const note: VoiceNote = {
        id: `note-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: res.suggestedTitle,
        text: cleanText,
        words: payload.words,
        subtitles,
        ocrLines: payload.ocrLines,
        categoryId: res.categoryId,
        manualCategory: false,
        confidence: res.confidence,
        matchedKeywords: res.matchedKeywords,
        tags: res.tags,
        actionItems: res.actionItems,
        bookmarks: payload.bookmarks && payload.bookmarks.length ? payload.bookmarks : undefined,
        summary: res.summary,
        language: payload.language,
        durationSec: payload.durationSec,
        rtf: payload.rtf,
        source: payload.source,
        fileName: payload.fileName,
        ocrMeta: payload.ocrMeta,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        audioBlob: payload.audioBlob,
        audioMime: payload.audioMime,
      };
      await saveNote(note);
      setNotes((prev) => [note, ...prev]);
      const cat = categories.find((c) => c.id === note.categoryId);
      notify(`ذخیره شد در دسته «${cat ? `${cat.icon} ${cat.name}` : note.categoryId}»`);
    },
    [categories, notify, runCategorization]
  );

  // Microphone toggle
  const handleToggleRecord = async () => {
    setErrorMsg(null);
    if (isRecording) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setBusyStage('در حال نهایی‌سازی متن و دسته‌بندی...');
      try {
        const result = await tinyASREngine.stopLiveRecording();
        getAndroidBridge()?.stopBgRecording?.();
        setIsRecording(false);
        setIsRecPaused(false);
        const capturedBookmarks = [...recBookmarks];
        setRecBookmarks([]);
        setAudioLevels(Array(16).fill(0.12));
        await wakeLockRef.current?.release();
        wakeLockRef.current = null;
        if (result) {
          await createNoteFromTranscript({
            text: result.text,
            words: result.words,
            language: result.language,
            durationSec: result.durationSec,
            source: 'mic',
            bookmarks: capturedBookmarks,
            audioBlob: result.audioBlob,
            audioMime: 'audio/wav',
          });
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'خطا در پایان ضبط');
      } finally {
        setLiveUpdate(null);
        setBusyStage(null);
        setRecSeconds(0);
      }
      return;
    }

    try {
      setLiveUpdate(null);
      setRecSeconds(0);
      setIsRecPaused(false);
      setRecBookmarks([]);
      setBusyStage('در حال آماده‌سازی مدل و میکروفون...');
      await tinyASREngine.startLiveRecording(language, {
        onDownload: (p) => setDlProgress(p),
        onStatus: (s) => setBusyStage(s),
        onUpdate: (u) => setLiveUpdate(u),
        onLevel: (rms) => {
          setAudioLevels((prev) => [...prev.slice(1), Math.max(0.12, rms)]);
        },
      });
      setDlProgress(null);
      setBusyStage(null);
      setIsRecording(true);
      getAndroidBridge()?.startBgRecording?.();
      wakeLockRef.current = await acquireWakeLock();
      tinyASREngine.getCachedModels().then((c) => setOfflineReady(c.includes('fa.tzf'))).catch(() => {});
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch (err) {
      setDlProgress(null);
      setBusyStage(null);
      setIsRecording(false);
      getAndroidBridge()?.stopBgRecording?.();
      setErrorMsg(
        err instanceof Error
          ? `دسترسی به میکروفون یا بارگذاری مدل ناموفق بود: ${err.message}`
          : 'خطا در شروع ضبط'
      );
    }
  };

  const handleTogglePauseRecord = () => {
    if (!isRecording) return;
    if (isRecPaused) {
      tinyASREngine.resumeLiveRecording();
      setIsRecPaused(false);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } else {
      tinyASREngine.pauseLiveRecording();
      setIsRecPaused(true);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const handleAddLiveBookmark = () => {
    if (!isRecording) return;
    const bm: RecordingBookmark = {
      id: `bm_${Date.now()}`,
      sec: recSeconds,
      label: `نکته مهم #${recBookmarks.length + 1}`,
    };
    setRecBookmarks((prev) => [...prev, bm]);
    notify(`لحظه ${formatDuration(recSeconds)} نشانه‌گذاری شد.`);
  };

  // Handle uploaded/dropped audio, video, image, or PDF files seamlessly
  const isOcrFile = (f: File) =>
    f.type.startsWith('image/') ||
    f.type === 'application/pdf' ||
    /\.(png|jpe?g|webp|bmp|gif|tiff?|heic|pdf)$/i.test(f.name);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (!files.length || isRecording) return;
    setErrorMsg(null);
    const wl = await acquireWakeLock();

    const shouldMerge = mergeMultiFiles && files.length > 1;
    const mergedTexts: string[] = [];
    const mergedWords: TranscriptWord[] = [];
    const mergedOcrLines: OcrLineData[] = [];
    let mergedDuration = 0;
    let mergedPages = 0;
    let mergedUnsure = 0;
    let mergedMs = 0;
    let mergedLang = language === 'auto' ? 'fa' : language;
    let hasAnyOcr = false;
    let hasAnyAudio = false;

    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const prefix = files.length > 1 ? `(${i + 1}/${files.length}) ` : '';
        try {
          setFileProgress(0);
          if (isOcrFile(f)) {
            hasAnyOcr = true;
            setStudioMode('ocr');
            const res = await khatkhanEngine.recognizeFile(f, {
              onStage: (s) => setBusyStage(prefix + s),
              onDownload: (p) => setDlProgress(p),
              onProgress: (ratio) => setFileProgress(ratio),
            });
            setDlProgress(null);
            khatkhanEngine.isOcrCached().then(setOcrOfflineReady).catch(() => {});

            if (shouldMerge) {
              if (res.text) mergedTexts.push(`— ${f.name} —\n${res.text}`);
              for (const line of res.lines) {
                mergedOcrLines.push({ ...line, page: line.page + mergedPages });
              }
              mergedPages += res.pageCount;
              mergedUnsure += res.unsureLines;
              mergedMs += res.ms;
            } else {
              setBusyStage(`${prefix}در حال دسته‌بندی هوشمند متن استخراج‌شده...`);
              await createNoteFromTranscript({
                text: res.text,
                words: [],
                language: 'fa',
                durationSec: 0,
                source: 'ocr',
                fileName: f.name,
                ocrLines: res.lines,
                ocrMeta: {
                  pageCount: res.pageCount,
                  lineCount: res.lineCount,
                  unsureLines: res.unsureLines,
                  ms: res.ms,
                },
                audioBlob: f.type.startsWith('image/') ? f : undefined,
                audioMime: f.type || undefined,
              });
            }
          } else {
            hasAnyAudio = true;
            const res = await tinyASREngine.transcribeFile(f, language, {
              onStage: (s) => setBusyStage(prefix + s),
              onDownload: (p) => setDlProgress(p),
              onProgress: (ratio) => setFileProgress(ratio),
            });
            setDlProgress(null);
            tinyASREngine.getCachedModels().then((c) => setOfflineReady(c.includes('fa.tzf'))).catch(() => {});
            mergedLang = res.language;

            if (shouldMerge) {
              if (res.text) mergedTexts.push(`— ${f.name} —\n${res.text}`);
              for (const w of res.words) {
                mergedWords.push({
                  ...w,
                  start: Number(((w.start || 0) + mergedDuration).toFixed(3)),
                  end: typeof w.end === 'number' ? Number((w.end + mergedDuration).toFixed(3)) : undefined,
                });
              }
              mergedDuration += res.durationSec;
            } else {
              setBusyStage(`${prefix}در حال دسته‌بندی هوشمند متن...`);
              await createNoteFromTranscript({
                text: res.text,
                words: res.words,
                language: res.language,
                durationSec: res.durationSec,
                rtf: res.rtf,
                source: 'file',
                fileName: f.name,
                audioBlob: f,
                audioMime: f.type || 'audio/ogg',
              });
            }
          }
        } catch (err) {
          setErrorMsg(`خطا در پردازش فایل ${f.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      if (shouldMerge && mergedTexts.length > 0) {
        setBusyStage('در حال ادغام و دسته‌بندی یادداشت یکپارچه...');
        await createNoteFromTranscript({
          text: mergedTexts.join('\n\n'),
          words: mergedWords,
          language: hasAnyAudio ? mergedLang : 'fa',
          durationSec: mergedDuration,
          source: hasAnyOcr && !hasAnyAudio ? 'ocr' : 'file',
          fileName: `${files.length} فایل ادغام‌شده`,
          ocrLines: mergedOcrLines.length ? mergedOcrLines : undefined,
          ocrMeta: mergedPages
            ? { pageCount: mergedPages, lineCount: mergedOcrLines.length, unsureLines: mergedUnsure, ms: mergedMs }
            : undefined,
        });
      }
    } finally {
      await wl.release();
      setDlProgress(null);
      setBusyStage(null);
      setFileProgress(null);
    }
  };

  // Receive files/text shared from Telegram or other apps via Web Share Target
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared') !== '1' || typeof caches === 'undefined') return;
    window.history.replaceState({}, '', '/');

    (async () => {
      try {
        const cache = await caches.open('avanegar-share-v1');
        const metaRes = await cache.match('/__shared_meta');
        if (!metaRes) return;
        const meta = (await metaRes.json()) as { files: Array<{ key: string; name: string; type: string }>; text: string };
        const files: File[] = [];
        for (const item of meta.files || []) {
          const r = await cache.match(item.key);
          if (r) {
            const blob = await r.blob();
            files.push(new File([blob], item.name, { type: item.type || blob.type }));
          }
        }
        await caches.delete('avanegar-share-v1');

        if (files.length > 0) {
          notify(`${files.length} فایل از اشتراک‌گذاری دریافت شد؛ در حال پردازش...`);
          await handleFiles(files);
        } else if (meta.text) {
          await createNoteFromTranscript({
            text: meta.text,
            words: [],
            language: 'fa',
            durationSec: 0,
            source: 'text',
          });
        }
      } catch {
        // ignore
      }
    })();
  }, [categories.length]);

  const handleImportBackup = async (file: File) => {
    try {
      let raw = await file.text();
      if (isEncryptedBackup(raw)) {
        const pw = window.prompt('این فایل بکاپ رمزگذاری‌شده (AES-256) است. رمز عبور را وارد کنید:');
        if (!pw) return;
        raw = await decryptBackupJson(raw, pw);
      }
      const { importedNotes, importedCategories } = await importBackupJson(raw);
      const [cats, allNotes] = await Promise.all([getAllCategories(), getAllNotes()]);
      setCategories(cats);
      setNotes(allNotes);
      notify(`بازیابی انجام شد: ${importedNotes} یادداشت و ${importedCategories} دسته اضافه شد.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در خواندن فایل بکاپ JSON');
    }
  };

  const handleExportEncryptedBackup = async (password: string) => {
    if (!notes.length) {
      notify('یادداشتی برای بکاپ گرفتن وجود ندارد.');
      return;
    }
    const plain = exportNotesAsJson(notes, categories);
    const enc = await encryptBackupJson(plain, password);
    await downloadTextSmart(
      enc,
      `avanegar-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json;charset=utf-8'
    );
    notify('بکاپ رمزگذاری‌شده (AES-256) ذخیره شد.');
  };

  // Native Android APK Share Intent receiver (from Telegram / Gallery / Files)
  useEffect(() => {
    const consumeNativeShare = async () => {
      const bridge = getAndroidBridge();
      if (!bridge?.consumePendingShare) return;
      try {
        const raw = bridge.consumePendingShare();
        if (!raw) return;
        const payload = JSON.parse(raw) as {
          text?: string;
          files?: Array<{ name: string; mime: string; base64: string }>;
        };
        const files: File[] = [];
        for (const f of payload.files || []) {
          const bin = atob(f.base64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          files.push(new File([bytes], f.name, { type: f.mime || 'application/octet-stream' }));
        }
        if (files.length > 0) {
          notify(`${files.length} فایل از اشتراک‌گذاری اندروید دریافت شد؛ در حال پردازش...`);
          await handleFiles(files);
        } else if (payload.text?.trim()) {
          await createNoteFromTranscript({
            text: payload.text.trim(),
            words: [],
            language: 'fa',
            durationSec: 0,
            source: 'text',
          });
        }
      } catch {
        // ignore malformed share
      }
    };

    consumeNativeShare();
    const importText = new URLSearchParams(window.location.search).get('importText');
    if (importText && importText.trim()) {
      window.history.replaceState({}, '', '/');
      createNoteFromTranscript({
        text: importText.trim(),
        words: [],
        language: 'fa',
        durationSec: 0,
        source: 'text',
      }).catch(() => {});
    }
    const handler = () => {
      consumeNativeShare();
    };
    window.addEventListener('avanegar-native-share', handler);
    return () => window.removeEventListener('avanegar-native-share', handler);
  }, [categories.length]);

  const handleToggleTaskFromHub = async (noteId: string, taskId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const nextItems = target.actionItems.map((a) => (a.id === taskId ? { ...a, done: !a.done } : a));
    await handleUpdateNote({ ...target, actionItems: nextItems, updatedAt: Date.now() });
  };

  const handleDeleteTaskFromHub = async (noteId: string, taskId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const nextItems = target.actionItems.filter((a) => a.id !== taskId);
    await handleUpdateNote({ ...target, actionItems: nextItems, updatedAt: Date.now() });
  };

  const handleAddStandaloneTask = async (taskText: string, dueAt?: number) => {
    const now = Date.now();
    const note: VoiceNote = {
      id: `note-task-${now}`,
      title: taskText.slice(0, 50),
      text: taskText,
      words: [],
      categoryId: 'tasks',
      manualCategory: true,
      confidence: 1,
      matchedKeywords: ['کار سریع'],
      tags: ['کار'],
      actionItems: [{ id: `act-${now}`, text: taskText, done: false, dueAt }],
      language: 'fa',
      durationSec: 0,
      source: 'text',
      createdAt: now,
      updatedAt: now,
    };
    await saveNote(note);
    setNotes((prev) => [note, ...prev]);
    notify('کار جدید ثبت شد.');
  };

  const handleSetTaskDueAt = async (noteId: string, taskId: string, dueAt?: number) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const nextItems = target.actionItems.map((a) => (a.id === taskId ? { ...a, dueAt } : a));
    await handleUpdateNote({ ...target, actionItems: nextItems, updatedAt: Date.now() });
  };

  const handleQuickTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    setBusyStage('در حال دسته‌بندی متن...');
    try {
      await createNoteFromTranscript({
        text: quickText.trim(),
        words: [],
        language: language === 'auto' ? 'fa' : language,
        durationSec: 0,
        source: 'text',
      });
      setQuickText('');
      setShowQuickText(false);
    } finally {
      setBusyStage(null);
    }
  };

  // Note mutations
  const handleUpdateNote = async (updated: VoiceNote) => {
    await saveNote(updated);
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleDeleteNote = async (id: string) => {
    await deleteNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (activeNoteId === id) setActiveNoteId(null);
    notify('یادداشت حذف شد.');
  };

  const handleRecategorizeOne = async (note: VoiceNote) => {
    const res = await runCategorization(note.text, categories);
    const updated: VoiceNote = {
      ...note,
      categoryId: res.categoryId,
      manualCategory: false,
      confidence: res.confidence,
      matchedKeywords: res.matchedKeywords,
      tags: res.tags.length ? res.tags : note.tags,
      summary: res.summary ?? note.summary,
      actionItems: note.actionItems.length ? note.actionItems : res.actionItems,
      updatedAt: Date.now(),
    };
    await handleUpdateNote(updated);
    const cat = categories.find((c) => c.id === updated.categoryId);
    notify(`دسته جدید: ${cat ? `${cat.icon} ${cat.name}` : updated.categoryId}`);
  };

  const handleRecategorizeAll = async () => {
    if (!notes.length) return;
    setBusyStage('در حال دسته‌بندی مجدد همه یادداشت‌ها...');
    try {
      const updatedList: VoiceNote[] = [];
      for (const n of notes) {
        if (n.manualCategory) {
          updatedList.push(n);
          continue;
        }
        const res = await runCategorization(n.text, categories);
        const next: VoiceNote = {
          ...n,
          categoryId: res.categoryId,
          confidence: res.confidence,
          matchedKeywords: res.matchedKeywords,
          tags: res.tags.length ? res.tags : n.tags,
          summary: res.summary ?? n.summary,
          updatedAt: Date.now(),
        };
        await saveNote(next);
        updatedList.push(next);
      }
      setNotes(updatedList);
      notify('همه یادداشت‌ها با قوانین جدید دسته‌بندی شدند.');
    } finally {
      setBusyStage(null);
    }
  };

  // Category mutations
  const handleSaveCategory = async (cat: Category) => {
    await saveCategory(cat);
    setCategories((prev) => {
      const exists = prev.some((c) => c.id === cat.id);
      return exists ? prev.map((c) => (c.id === cat.id ? cat : c)) : [...prev, cat];
    });
    setEditingCategory(undefined);
    notify(`دسته‌بندی «${cat.name}» ذخیره شد.`);
  };

  const handleDeleteCategory = async (id: string) => {
    await deleteCategory(id);
    setCategories((prev) => prev.filter((c) => c.id !== id));
    // Move orphaned notes to 'general'
    const affected = notes.filter((n) => n.categoryId === id);
    for (const n of affected) {
      await saveNote({ ...n, categoryId: 'general', updatedAt: Date.now() });
    }
    if (affected.length) {
      setNotes((prev) => prev.map((n) => (n.categoryId === id ? { ...n, categoryId: 'general' } : n)));
    }
    if (selectedFilter === id) setSelectedFilter('all');
    setEditingCategory(undefined);
    notify('دسته‌بندی حذف شد و یادداشت‌های آن به «عمومی» منتقل شدند.');
  };

  // Counts & filtered list
  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = { all: notes.length, pinned: 0, pendingTasks: 0 };
    for (const n of notes) {
      if (n.pinned) map.pinned++;
      map[n.categoryId] = (map[n.categoryId] || 0) + 1;
      map.pendingTasks += n.actionItems.filter((a) => !a.done).length;
    }
    return map;
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = notes.filter((n) => {
      if (selectedFilter === 'pinned' && !n.pinned) return false;
      if (selectedFilter !== 'all' && selectedFilter !== 'pinned' && n.categoryId !== selectedFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.text.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return list.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'longest') return b.text.length - a.text.length;
      return b.createdAt - a.createdAt;
    });
  }, [notes, selectedFilter, search, sortBy]);

  const activeNote = useMemo(() => notes.find((n) => n.id === activeNoteId) || null, [notes, activeNoteId]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const liveOpenText = liveUpdate ? wordsToText([...liveUpdate.committed, ...liveUpdate.open]) : '';
  const liveTailText = liveUpdate ? wordsToText(liveUpdate.tail) : '';

  if (locked) {
    return <LockScreen onUnlock={() => setLocked(false)} />;
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Mobile Header */}
      <header className="mobile-header">
        <button className="btn btn-ghost btn-sm" onClick={() => setSidebarOpen(true)}>
          <Menu size={20} />
          دسته‌بندی‌ها
        </button>
        <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
          <AudioLines size={18} color="var(--accent)" />
          آوانگار
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => setShowSettings(true)}>
          <Settings size={18} />
        </button>
      </header>

      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <div className="app-shell">
        {/* Sidebar */}
        <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
          <div className="brand">
            <div className="brand-logo">
              <AudioLines size={22} />
            </div>
            <div>
              <h1 className="brand-title">آوانگار</h1>
              <p className="brand-sub">تبدیل ویس و دسته‌بندی با TinyASR</p>
            </div>
          </div>

          <div className="engine-badge" title={engineInfo}>
            <span className={`status-dot ${engineState}`} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{engineInfo}</span>
          </div>

          {isNativeAndroid && (
            <div
              className="engine-badge"
              style={{ borderColor: 'rgba(5, 150, 105, 0.35)', color: 'var(--success)', fontWeight: 700 }}
            >
              <Smartphone size={15} />
              <span>نسخه مستقل اندروید (۱۰۰٪ آفلاین)</span>
            </div>
          )}

          {!isOnline && !isNativeAndroid && (
            <div
              className="engine-badge"
              style={{ borderColor: 'var(--warn)', color: 'var(--warn)', fontWeight: 700 }}
            >
              <WifiOff size={15} />
              <span>حالت آفلاین فعال است</span>
            </div>
          )}

          {offlineReady ? (
            <div
              className="engine-badge"
              style={{ borderColor: 'rgba(5, 150, 105, 0.35)', color: 'var(--success)', fontWeight: 600 }}
            >
              <CheckCircle2 size={15} />
              <span>{isNativeAndroid ? 'مدل صوتی فارسی (داخلی آماده)' : 'مدل صوتی فارسی کش شد'}</span>
            </div>
          ) : (
            <button
              className="btn btn-secondary btn-sm"
              style={{ width: '100%', justifyContent: 'flex-start' }}
              onClick={handlePrepareOffline}
              disabled={engineState !== 'ready' || !!dlProgress}
            >
              <HardDriveDownload size={15} color="var(--accent)" />
              ذخیره مدل صوتی برای آفلاین
            </button>
          )}

          {ocrOfflineReady ? (
            <div
              className="engine-badge"
              style={{ borderColor: 'rgba(5, 150, 105, 0.35)', color: 'var(--success)', fontWeight: 600 }}
            >
              <CheckCircle2 size={15} />
              <span>{isNativeAndroid ? 'مدل خط‌خوان OCR (داخلی آماده)' : 'مدل خط‌خوان OCR کش شد'}</span>
            </div>
          ) : (
            <button
              className="btn btn-secondary btn-sm"
              style={{ width: '100%', justifyContent: 'flex-start' }}
              onClick={handlePrepareOfflineOcr}
              disabled={!!dlProgress || !!busyStage}
            >
              <ScanText size={15} color="var(--accent)" />
              ذخیره خط‌خوان OCR (۱۸ MB)
            </button>
          )}

          {translateOfflineReady ? (
            <div
              className="engine-badge"
              style={{ borderColor: 'rgba(5, 150, 105, 0.35)', color: 'var(--success)', fontWeight: 600 }}
            >
              <CheckCircle2 size={15} />
              <span>{isNativeAndroid ? 'مترجم EN↔FA (داخلی آماده)' : 'مترجم آفلاین کش شد'}</span>
            </div>
          ) : (
            <button
              className="btn btn-secondary btn-sm"
              style={{ width: '100%', justifyContent: 'flex-start' }}
              onClick={handlePrepareOfflineTranslate}
              disabled={!!dlProgress || !!busyStage}
            >
              <Languages size={15} color="var(--accent)" />
              ذخیره مترجم EN↔FA
            </button>
          )}

          {installPrompt && (
            <button
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              onClick={handleInstallPWA}
            >
              <Smartphone size={15} />
              نصب اپ روی گوشی / دسکتاپ
            </button>
          )}

          <div className="nav-section">
            <button
              className={`nav-item ${selectedFilter === 'all' ? 'active' : ''}`}
              onClick={() => {
                setSelectedFilter('all');
                setSidebarOpen(false);
              }}
            >
              <span className="nav-item-main">
                <FileText size={16} />
                <span className="nav-item-name">همه یادداشت‌ها</span>
              </span>
              <span className="nav-count">{countsByCategory.all || 0}</span>
            </button>

            <button
              className={`nav-item ${selectedFilter === 'pinned' ? 'active' : ''}`}
              onClick={() => {
                setSelectedFilter('pinned');
                setSidebarOpen(false);
              }}
            >
              <span className="nav-item-main">
                <Pin size={16} />
                <span className="nav-item-name">پین‌شده‌ها</span>
              </span>
              <span className="nav-count">{countsByCategory.pinned || 0}</span>
            </button>

            <button
              className={`nav-item ${selectedFilter === 'tasks' ? 'active' : ''}`}
              onClick={() => {
                setSelectedFilter('tasks');
                setSidebarOpen(false);
              }}
            >
              <span className="nav-item-main">
                <CheckSquare size={16} />
                <span className="nav-item-name">کارهای من (To-Do)</span>
              </span>
              <span className="nav-count">{countsByCategory.pendingTasks || 0}</span>
            </button>

            <button
              className="nav-item"
              onClick={() => {
                setShowArchiveChat(true);
                setSidebarOpen(false);
              }}
            >
              <span className="nav-item-main">
                <MessageSquareText size={16} color="var(--accent)" />
                <span className="nav-item-name">پرسش از آرشیو</span>
              </span>
            </button>
          </div>

          <div className="nav-section">
            <div className="nav-section-header">
              <span>دسته‌بندی‌ها</span>
              <button
                className="icon-btn-xs"
                onClick={() => setEditingCategory(null)}
                title="ساخت دسته‌بندی جدید"
              >
                <FolderPlus size={15} />
              </button>
            </div>

            {categories.map((cat) => (
              <div
                key={cat.id}
                className={`nav-item ${selectedFilter === cat.id ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelectedFilter(cat.id);
                  setSidebarOpen(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setSelectedFilter(cat.id);
                    setSidebarOpen(false);
                  }
                }}
              >
                <span className="nav-item-main">
                  <span className="cat-dot" style={{ background: cat.color }} />
                  <span>{cat.icon}</span>
                  <span className="nav-item-name">{cat.name}</span>
                </span>
                <span className="nav-item-actions">
                  <button
                    className="icon-btn-xs"
                    title="ویرایش دسته و کلمات کلیدی"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingCategory(cat);
                    }}
                  >
                    <Edit3 size={13} />
                  </button>
                  <span className="nav-count">{countsByCategory[cat.id] || 0}</span>
                </span>
              </div>
            ))}
          </div>

          <div className="sidebar-footer">
            <button className="nav-item" onClick={() => setShowSettings(true)}>
              <span className="nav-item-main">
                <Settings size={16} />
                <span>تنظیمات مدل و هوش مصنوعی</span>
              </span>
              {aiConfig.enabled && <Sparkles size={14} color="var(--accent)" />}
            </button>

            <button
              className="nav-item"
              onClick={() => {
                if (!notes.length) return notify('یادداشتی برای خروجی گرفتن وجود ندارد.');
                downloadBlob(
                  exportNotesAsMarkdown(notes, categories),
                  `avanegar-notes-${new Date().toISOString().slice(0, 10)}.md`,
                  'text/markdown;charset=utf-8'
                );
                notify('خروجی Markdown دانلود شد.');
              }}
            >
              <span className="nav-item-main">
                <Download size={16} />
                <span>خروجی Markdown</span>
              </span>
            </button>

            <button
              className="nav-item"
              onClick={() => {
                if (!notes.length) return notify('یادداشتی برای خروجی گرفتن وجود ندارد.');
                downloadBlob(
                  exportNotesAsJson(notes, categories),
                  `avanegar-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  'application/json;charset=utf-8'
                );
                notify('خروجی JSON دانلود شد.');
              }}
            >
              <span className="nav-item-main">
                <FileAudio size={16} />
                <span>خروجی JSON</span>
              </span>
            </button>

            <button className="nav-item" onClick={() => backupInputRef.current?.click()}>
              <span className="nav-item-main">
                <Upload size={16} />
                <span>بازیابی بکاپ JSON</span>
              </span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportBackup(f);
                e.target.value = '';
              }}
            />

            <button
              className="nav-item"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              <span className="nav-item-main">
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                <span>{theme === 'dark' ? 'حالت روشن' : 'حالت تیره'}</span>
              </span>
            </button>

            {pinConfigured && (
              <button
                className="nav-item"
                onClick={() => {
                  setSidebarOpen(false);
                  setLocked(true);
                }}
              >
                <span className="nav-item-main">
                  <Lock size={16} color="var(--warn)" />
                  <span>قفل کردن اپ</span>
                </span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="main-area">
          {/* Voice / Video / OCR Studio */}
          <section className="studio-card">
            <div className="mode-switch mode-switch-3">
              <button
                type="button"
                className={`mode-btn ${studioMode === 'voice' ? 'active' : ''}`}
                onClick={() => setStudioMode('voice')}
                disabled={isRecording}
              >
                <Mic size={16} />
                ویس و فیلم (SRT)
              </button>
              <button
                type="button"
                className={`mode-btn ${studioMode === 'ocr' ? 'active' : ''}`}
                onClick={() => setStudioMode('ocr')}
                disabled={isRecording}
              >
                <ScanText size={16} />
                عکس و PDF (خط‌خوان)
              </button>
              <button
                type="button"
                className={`mode-btn ${studioMode === 'translate' ? 'active' : ''}`}
                onClick={() => setStudioMode('translate')}
                disabled={isRecording}
              >
                <Languages size={16} />
                مترجم آفلاین (۸۲ زبان)
              </button>
            </div>

            {studioMode === 'voice' ? (
              <>
                <div className="studio-top">
                  <div className="studio-heading">
                    <h2>تبدیل ویس و فیلم به متن و زیرنویس (۱۰۰٪ روی دستگاه)</h2>
                    <p>
                      صدا و ویدیو مستقیماً در مرورگر با مدل متن‌باز TinyASR تلگرام به متن و زیرنویس SRT تبدیل و دسته‌بندی می‌شود.
                    </p>
                  </div>
                  <div className="studio-controls-row">
                    <select
                      className="select-box"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      disabled={isRecording || !!busyStage}
                      aria-label="انتخاب زبان"
                    >
                      {QUICK_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                      <optgroup label="سایر مدل‌های TinyASR">
                        {MODELS.filter((m) => !m.featured).map((m) => (
                          <option key={m.file} value={m.langs[0]}>
                            {m.nameFa} ({m.mb} MB)
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowQuickText((v) => !v)}
                      title="تست سریع دسته‌بندی با متن"
                    >
                      <Sparkles size={14} />
                      تست با متن
                    </button>
                  </div>
                </div>

                <div className="studio-grid">
                  {/* Live Mic Recorder */}
                  <div className={`record-panel ${isRecording ? 'recording' : ''}`}>
                    <div className="record-actions">
                      <button
                        className={`btn btn-record ${isRecording ? 'active' : ''}`}
                        onClick={handleToggleRecord}
                        disabled={engineState !== 'ready' || (!!busyStage && !isRecording)}
                      >
                        {isRecording ? <Square size={16} /> : <Mic size={17} />}
                        {isRecording ? 'توقف و دسته‌بندی' : 'شروع ضبط ویس'}
                      </button>

                      {isRecording && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={handleTogglePauseRecord}
                            title={isRecPaused ? 'ادامه ضبط' : 'مکث موقت ضبط'}
                          >
                            {isRecPaused ? <Play size={14} /> : <Pause size={14} />}
                            {isRecPaused ? 'ادامه' : 'مکث'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={handleAddLiveBookmark}
                            title="نشانه‌گذاری این لحظه مهم در جلسه"
                          >
                            <Bookmark size={14} />
                            نشانه ({recBookmarks.length})
                          </button>
                          <span className="rec-timer">{formatDuration(recSeconds)}</span>
                          <div className="wave-meter" aria-hidden="true">
                            {audioLevels.map((lvl, idx) => (
                              <span
                                key={idx}
                                className="wave-bar"
                                style={{ height: `${Math.round(Math.max(14, Math.min(100, lvl * 100)))}%` }}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="live-preview">
                      {liveOpenText || liveTailText ? (
                        <>
                          <span>{liveOpenText}</span>
                          {liveTailText && <span className="tail-text"> {liveTailText}</span>}
                        </>
                      ) : (
                        <span className="placeholder">
                          {isRecording
                            ? 'در حال گوش دادن... صحبت کنید تا متن هم‌زمان اینجا نمایش داده شود.'
                            : 'روی «شروع ضبط ویس» کلیک کنید؛ متن هم‌زمان تایپ و پس از توقف، دسته‌بندی و ذخیره می‌شود.'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* File Upload & Drag Drop */}
                  <div
                    className={`dropzone ${isDragging ? 'dragging' : ''}`}
                    onClick={() => !isRecording && !busyStage && fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !isRecording && !busyStage) fileInputRef.current?.click();
                    }}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,video/*,image/*,.pdf,.ogg,.oga,.opus,.m4a,.mp3,.wav,.mp4,.mov,.webm,.mkv"
                      multiple
                      hidden
                      onChange={(e) => {
                        if (e.target.files?.length) handleFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <div className="dropzone-icon">
                      <Upload size={20} />
                    </div>
                    <div className="dropzone-title">آپلود یا کشیدن فیلم و فایل ویس</div>
                    <div className="dropzone-sub">
                      پشتیبانی از فیلم (MP4/MOV/WebM) با ساخت خودکار زیرنویس SRT و ویس تلگرام (OGG/MP3/WAV)
                    </div>
                  </div>
                </div>
              </>
            ) : studioMode === 'ocr' ? (
              <>
                <div className="studio-top">
                  <div className="studio-heading">
                    <h2>خواندن عکس، اسکن و PDF فارسی (خط‌خوان — ۱۰۰٪ آفلاین)</h2>
                    <p>
                      متن چاپی کتاب، فاکتور، نامه و PDF اسکن‌شده را با مدل متن‌باز خط‌خوان روی دستگاه به متن فارسی تبدیل و خودکار دسته‌بندی می‌کند.
                    </p>
                  </div>
                  <div className="studio-controls-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => !busyStage && cameraInputRef.current?.click()}
                      disabled={!!busyStage || !!dlProgress}
                    >
                      <Camera size={15} />
                      عکاسی با دوربین
                    </button>
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      hidden
                      onChange={(e) => {
                        if (e.target.files?.length) handleFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <div
                  className={`dropzone ocr-dropzone ${isDragging ? 'dragging' : ''}`}
                  onClick={() => !busyStage && !dlProgress && ocrInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !busyStage && !dlProgress) ocrInputRef.current?.click();
                  }}
                >
                  <input
                    ref={ocrInputRef}
                    type="file"
                    accept="image/*,.pdf"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) handleFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <div className="dropzone-icon">
                    <FileImage size={22} />
                  </div>
                  <div className="dropzone-title">انتخاب یا کشیدن عکس (JPG / PNG / WebP) یا فایل PDF</div>
                  <div className="dropzone-sub">
                    پشتیبانی از نیم‌فاصله، اعداد و پاورقی‌های فارسی • مدل ۱۸ مگابایتی مستقیم از کلادفلر دانلود و روی گوشی کش می‌شود
                  </div>
                </div>
              </>
            ) : null}

            {studioMode === 'translate' && (
              <TranslatorStudio
                onDownloadProgress={setDlProgress}
                onCachedChanged={() => {
                  tinyTranslateEngine.isEnFaCached().then(setTranslateOfflineReady).catch(() => {});
                }}
                onSaveAsNote={async (translatedText, targetLang) => {
                  await createNoteFromTranscript({
                    text: translatedText,
                    words: [],
                    language: targetLang,
                    durationSec: 0,
                    source: 'text',
                  });
                }}
                onNotify={notify}
                onError={setErrorMsg}
              />
            )}

            {/* Multi-file merge option */}
            {studioMode !== 'translate' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <label className="merge-toggle">
                  <input
                    type="checkbox"
                    checked={mergeMultiFiles}
                    onChange={(e) => setMergeMultiFiles(e.target.checked)}
                  />
                  <span>ادغام چند فایل انتخابی در یک یادداشت واحد (مناسب برای چند ویس جلسه یا صفحات یک کتاب)</span>
                </label>
              </div>
            )}

            {/* Quick Text Input for instant categorization test */}
            {showQuickText && (
              <form className="quick-text-box" onSubmit={handleQuickTextSubmit}>
                <textarea
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  placeholder="متن یک ویس نمونه را اینجا بنویسید یا پیست کنید (مثلاً: «یادم باشه فردا ساعت ۱۰ به مشتری زنگ بزنم و فاکتور ۲ میلیون تومانی پروژه جدید رو بفرستم»)"
                  autoFocus
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    کارهای روزانه، برچسب‌ها و دسته مرتبط به‌صورت خودکار استخراج می‌شوند.
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowQuickText(false)}>
                      انصراف
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={!quickText.trim()}>
                      دسته‌بندی و ذخیره
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Download / Transcription Progress */}
            {dlProgress && (
              <div className="progress-banner">
                <div className="progress-row">
                  <span>
                    {dlProgress.phase === 'downloading'
                      ? `در حال دانلود مدل ${dlProgress.modelName} (فقط بار اول دانلود و کش می‌شود)...`
                      : `در حال بارگذاری مدل ${dlProgress.modelName} در حافظه...`}
                  </span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {(dlProgress.loaded / 1e6).toFixed(1)} / {(dlProgress.total / 1e6).toFixed(1)} MB
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, (dlProgress.loaded / Math.max(1, dlProgress.total)) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {busyStage && !dlProgress && (
              <div className="progress-banner">
                <div className="progress-row">
                  <span>{busyStage}</span>
                  {fileProgress !== null && <span>{Math.round(fileProgress * 100)}٪</span>}
                </div>
                {fileProgress !== null && (
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${Math.round(fileProgress * 100)}%` }} />
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="alert-banner">
                <span>{errorMsg}</span>
                <button className="icon-btn-xs" onClick={() => setErrorMsg(null)} aria-label="بستن خطا">
                  <X size={16} />
                </button>
              </div>
            )}
          </section>

          {selectedFilter === 'tasks' ? (
            <TasksHub
              notes={notes}
              categories={categories}
              onToggleTask={handleToggleTaskFromHub}
              onDeleteTask={handleDeleteTaskFromHub}
              onSetTaskDueAt={handleSetTaskDueAt}
              onAddStandaloneTask={handleAddStandaloneTask}
              onOpenNote={(id) => setActiveNoteId(id)}
            />
          ) : (
            <>
              {/* Search, Sort & Actions Toolbar */}
              <section className="toolbar" ref={notesSectionRef}>
                <div className="search-wrap">
                  <Search size={16} />
                  <input
                    className="search-input"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="جستجو در عنوان، متن ویس‌ها و برچسب‌ها..."
                  />
                </div>

                <select
                  className="select-box"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'longest')}
                  aria-label="مرتب‌سازی"
                >
                  <option value="newest">جدیدترین</option>
                  <option value="oldest">قدیمی‌ترین</option>
                  <option value="longest">طولانی‌ترین متن</option>
                </select>

                {notes.length > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={handleRecategorizeAll}
                    disabled={!!busyStage}
                    title="اجرای مجدد قوانین دسته‌بندی روی همه یادداشت‌ها"
                  >
                    <RefreshCw size={14} />
                    دسته‌بندی مجدد همه
                  </button>
                )}
              </section>

              {/* Notes Grid */}
              {filteredNotes.length === 0 ? (
                <div className="empty-state">
                  <AudioLines size={38} strokeWidth={1.6} color="var(--accent)" />
                  <h3>
                    {notes.length === 0
                      ? 'هنوز ویسی تبدیل نکرده‌اید'
                      : 'یادداشتی با این فیلتر یا جستجو پیدا نشد'}
                  </h3>
                  <p style={{ margin: 0, maxWidth: 440, fontSize: 13.5 }}>
                    {notes.length === 0
                      ? 'یک ویس زنده ضبط کنید یا فایل‌های ویس تلگرام (.ogg / .mp3 / .wav) و عکس/PDF را اینجا بکشید تا خودکار به متن تبدیل و در دسته‌های موضوعی مرتب شوند.'
                      : 'عبارت جستجو را تغییر دهید یا دسته «همه یادداشت‌ها» را انتخاب کنید.'}
                  </p>
                </div>
              ) : (
                <section className="notes-grid">
                  {filteredNotes.map((note) => {
                    const cat = categoryMap.get(note.categoryId);
                    const dateStr = new Intl.DateTimeFormat('fa-IR', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    }).format(note.createdAt);

                    return (
                      <article
                        key={note.id}
                        className="note-card"
                        onClick={() => setActiveNoteId(note.id)}
                      >
                        <div className="note-card-top">
                          <span
                            className="cat-badge"
                            style={
                              cat
                                ? { background: `${cat.color}18`, color: cat.color, borderColor: `${cat.color}38` }
                                : undefined
                            }
                          >
                            {cat ? `${cat.icon} ${cat.name}` : note.categoryId}
                          </span>

                          <div className="note-actions" onClick={(e) => e.stopPropagation()}>
                            {(note.subtitles?.length || note.words.length > 0) && (
                              <button
                                className="icon-btn-xs"
                                title="دانلود زیرنویس SRT"
                                onClick={() => {
                                  const list = note.subtitles?.length
                                    ? note.subtitles
                                    : buildSubtitleCues(note.words, note.durationSec);
                                  if (!list.length) return;
                                  const fname = (note.fileName ? note.fileName.replace(/\.[^.]+$/, '') : note.title)
                                    .replace(/[\\/:*?"<>|]/g, '_')
                                    .slice(0, 40);
                                  downloadBlob(cuesToSrt(list), `${fname}.srt`, 'application/x-subrip;charset=utf-8');
                                  notify('فایل زیرنویس SRT دانلود شد.');
                                }}
                              >
                                <Subtitles size={14} color="var(--accent)" />
                              </button>
                            )}
                            <button
                              className="icon-btn-xs"
                              title="پین کردن"
                              style={{ color: note.pinned ? 'var(--accent)' : undefined, opacity: note.pinned ? 1 : undefined }}
                              onClick={() => handleUpdateNote({ ...note, pinned: !note.pinned, updatedAt: Date.now() })}
                            >
                              <Pin size={14} />
                            </button>
                            <button
                              className="icon-btn-xs"
                              title="کپی متن"
                              onClick={async () => {
                                await navigator.clipboard.writeText(note.text);
                                notify('متن در کلیپ‌بورد کپی شد.');
                              }}
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              className="icon-btn-xs"
                              title="حذف"
                              onClick={() => handleDeleteNote(note.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <h3 className="note-card-title">{note.title}</h3>
                        <p className="note-card-text">{note.text}</p>

                        {note.tags.length > 0 && (
                          <div className="note-tags">
                            {note.tags.map((t) => (
                              <span key={t} className="tag-pill">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="note-card-footer">
                          <div className="note-meta">
                            <span>{dateStr}</span>
                            {note.source === 'ocr' && (
                              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                                <ScanText size={12} />
                                خط‌خوان OCR{note.ocrMeta && note.ocrMeta.pageCount > 1 ? ` (${note.ocrMeta.pageCount} ص)` : ''}
                              </span>
                            )}
                            {isVideoNote(note) && (
                              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                                <Film size={12} />
                                ویدیو + SRT
                              </span>
                            )}
                            {note.durationSec > 0 && (
                              <span>
                                <Clock size={12} />
                                {formatDuration(note.durationSec)}
                              </span>
                            )}
                            {note.actionItems.length > 0 && (
                              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                                <CheckSquare size={12} />
                                {note.actionItems.filter((a) => a.done).length}/{note.actionItems.length} کار
                              </span>
                            )}
                          </div>
                          <span>{getLangLabel(note.language)}</span>
                        </div>
                      </article>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="bottom-nav bottom-nav-5" aria-label="ناوبری موبایل">
        <button
          type="button"
          className={`bottom-nav-btn ${selectedFilter !== 'tasks' && studioMode === 'voice' ? 'active' : ''}`}
          onClick={() => {
            setStudioMode('voice');
            if (selectedFilter === 'tasks') setSelectedFilter('all');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <Mic size={18} />
          <span>ویس</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${selectedFilter !== 'tasks' && studioMode === 'ocr' ? 'active' : ''}`}
          onClick={() => {
            setStudioMode('ocr');
            if (selectedFilter === 'tasks') setSelectedFilter('all');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <ScanText size={18} />
          <span>OCR</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${selectedFilter !== 'tasks' && studioMode === 'translate' ? 'active' : ''}`}
          onClick={() => {
            setStudioMode('translate');
            if (selectedFilter === 'tasks') setSelectedFilter('all');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <Languages size={18} />
          <span>مترجم</span>
        </button>

        <button
          type="button"
          className="bottom-nav-btn"
          onClick={() => {
            if (selectedFilter === 'tasks') setSelectedFilter('all');
            setTimeout(() => notesSectionRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
          }}
        >
          <FileText size={18} />
          <span>یادداشت</span>
        </button>

        <button
          type="button"
          className={`bottom-nav-btn ${selectedFilter === 'tasks' ? 'active' : ''}`}
          onClick={() => {
            setSelectedFilter('tasks');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <CheckSquare size={18} />
          <span>کارها</span>
          {(countsByCategory.pendingTasks || 0) > 0 && (
            <span className="bottom-nav-badge">{countsByCategory.pendingTasks}</span>
          )}
        </button>
      </nav>

      {/* Modals */}
      {activeNote && (
        <NoteDetailModal
          note={activeNote}
          categories={categories}
          onUpdate={handleUpdateNote}
          onRecategorize={handleRecategorizeOne}
          onDelete={handleDeleteNote}
          onClose={() => setActiveNoteId(null)}
          onNotify={notify}
        />
      )}

      {editingCategory !== undefined && (
        <CategoryModal
          category={editingCategory}
          onSave={handleSaveCategory}
          onDelete={handleDeleteCategory}
          onClose={() => setEditingCategory(undefined)}
        />
      )}

      {showSettings && (
        <SettingsModal
          aiConfig={aiConfig}
          onSaveAI={(cfg) => {
            setAiConfig(cfg);
            saveAIConfig(cfg);
          }}
          onExportEncryptedBackup={handleExportEncryptedBackup}
          onPinChanged={setPinConfigured}
          onClose={() => setShowSettings(false)}
          onNotify={notify}
        />
      )}

      {showArchiveChat && (
        <ArchiveChatModal
          notes={notes}
          categories={categories}
          aiConfig={aiConfig}
          onOpenNote={(id) => setActiveNoteId(id)}
          onClose={() => setShowArchiveChat(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
