import { DEFAULT_CATEGORIES } from '../categorizer/categorizer';
import type { AIConfig, Category, VoiceNote } from '../types';

const DB_NAME = 'avanegar-tinyasr-db';
const DB_VERSION = 1;
const STORE_NOTES = 'notes';
const STORE_CATEGORIES = 'categories';
const AI_CONFIG_KEY = 'avanegar.aiConfig.v1';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NOTES)) {
        const notesStore = db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
        notesStore.createIndex('createdAt', 'createdAt', { unique: false });
        notesStore.createIndex('categoryId', 'categoryId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
        db.createObjectStore(STORE_CATEGORIES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllNotes(): Promise<VoiceNote[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_NOTES, 'readonly');
  const notes = await txPromise(tx.objectStore(STORE_NOTES).getAll());
  return (notes as VoiceNote[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveNote(note: VoiceNote): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_NOTES, 'readwrite');
    await txPromise(tx.objectStore(STORE_NOTES).put(note));
  } catch (err) {
    // If a large video blob exceeds mobile IndexedDB quota, persist transcript + SRT without the blob
    if (note.audioBlob) {
      const { audioBlob: _ignored, ...withoutBlob } = note;
      const tx2 = db.transaction(STORE_NOTES, 'readwrite');
      await txPromise(tx2.objectStore(STORE_NOTES).put(withoutBlob));
    } else {
      throw err;
    }
  }
}

export async function deleteNote(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NOTES, 'readwrite');
  await txPromise(tx.objectStore(STORE_NOTES).delete(id));
}

export async function getAllCategories(): Promise<Category[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_CATEGORIES, 'readonly');
  const existing = (await txPromise(tx.objectStore(STORE_CATEGORIES).getAll())) as Category[];
  if (existing.length > 0) return existing;

  const wtx = db.transaction(STORE_CATEGORIES, 'readwrite');
  const store = wtx.objectStore(STORE_CATEGORIES);
  for (const cat of DEFAULT_CATEGORIES) {
    store.put(cat);
  }
  await new Promise<void>((resolve, reject) => {
    wtx.oncomplete = () => resolve();
    wtx.onerror = () => reject(wtx.error);
  });
  return [...DEFAULT_CATEGORIES];
}

export async function saveCategory(category: Category): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_CATEGORIES, 'readwrite');
  await txPromise(tx.objectStore(STORE_CATEGORIES).put(category));
}

export async function deleteCategory(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_CATEGORIES, 'readwrite');
  await txPromise(tx.objectStore(STORE_CATEGORIES).delete(id));
}

export function loadAIConfig(): AIConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (raw) return JSON.parse(raw) as AIConfig;
  } catch {
    // ignore
  }
  return {
    enabled: false,
    provider: 'gemini',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    apiKey: '',
    model: 'gemini-2.5-flash',
  };
}

export function saveAIConfig(cfg: AIConfig): void {
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function exportNotesAsMarkdown(notes: VoiceNote[], categories: Category[]): string {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const grouped = new Map<string, VoiceNote[]>();
  for (const n of notes) {
    const list = grouped.get(n.categoryId) || [];
    list.push(n);
    grouped.set(n.categoryId, list);
  }

  const lines: string[] = [
    '# آرشیو یادداشت‌های صوتی آوانگار (TinyASR)',
    `تاریخ خروجی: ${new Intl.DateTimeFormat('fa-IR', { dateStyle: 'full', timeStyle: 'short' }).format(new Date())}`,
    '',
  ];

  for (const [catId, list] of grouped.entries()) {
    const cat = catMap.get(catId);
    lines.push(`## ${cat ? `${cat.icon} ${cat.name}` : catId} (${list.length})`);
    lines.push('');
    for (const n of list) {
      const dateStr = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(n.createdAt);
      lines.push(`### ${n.title}`);
      lines.push(`- تاریخ: ${dateStr} | مدت: ${Math.round(n.durationSec)} ثانیه | زبان: ${n.language}`);
      if (n.tags.length) lines.push(`- برچسب‌ها: ${n.tags.map((t) => `#${t}`).join(' ')}`);
      if (n.summary) lines.push(`- خلاصه: ${n.summary}`);
      lines.push('');
      lines.push(n.text);
      lines.push('');
      if (n.actionItems.length) {
        lines.push('**کارهای استخراج‌شده:**');
        for (const a of n.actionItems) {
          lines.push(`- [${a.done ? 'x' : ' '}] ${a.text}`);
        }
        lines.push('');
      }
      lines.push('---');
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function exportNotesAsJson(notes: VoiceNote[], categories: Category[]): string {
  const cleanNotes = notes.map(({ audioBlob: _blob, ...rest }) => rest);
  return JSON.stringify({ exportedAt: new Date().toISOString(), categories, notes: cleanNotes }, null, 2);
}

export async function importBackupJson(rawJson: string): Promise<{ importedNotes: number; importedCategories: number }> {
  const parsed = JSON.parse(rawJson);
  if (!parsed || (!Array.isArray(parsed.notes) && !Array.isArray(parsed.categories))) {
    throw new Error('فرمت فایل بکاپ JSON معتبر نیست.');
  }

  let importedCategories = 0;
  let importedNotes = 0;

  if (Array.isArray(parsed.categories)) {
    const existingCats = await getAllCategories();
    const existingIds = new Set(existingCats.map((c) => c.id));
    for (const c of parsed.categories) {
      if (c && typeof c.id === 'string' && typeof c.name === 'string' && !existingIds.has(c.id)) {
        await saveCategory({
          id: c.id,
          name: c.name,
          icon: typeof c.icon === 'string' ? c.icon : '📌',
          color: typeof c.color === 'string' ? c.color : '#3b82f6',
          description: typeof c.description === 'string' ? c.description : '',
          keywords: Array.isArray(c.keywords) ? c.keywords.filter((k: unknown): k is string => typeof k === 'string') : [],
        });
        importedCategories++;
      }
    }
  }

  if (Array.isArray(parsed.notes)) {
    const existingNotes = await getAllNotes();
    const existingMap = new Map(existingNotes.map((n) => [n.id, n]));
    for (const n of parsed.notes) {
      if (!n || typeof n.id !== 'string' || typeof n.text !== 'string') continue;
      const cur = existingMap.get(n.id);
      if (cur && (cur.updatedAt || 0) >= (n.updatedAt || 0)) continue;
      const cleanNote: VoiceNote = {
        id: n.id,
        title: typeof n.title === 'string' ? n.title : 'یادداشت بازیابی‌شده',
        text: n.text,
        words: Array.isArray(n.words) ? n.words : [],
        subtitles: Array.isArray(n.subtitles) ? n.subtitles : undefined,
        ocrLines: Array.isArray(n.ocrLines) ? n.ocrLines : undefined,
        categoryId: typeof n.categoryId === 'string' ? n.categoryId : 'general',
        manualCategory: !!n.manualCategory,
        confidence: typeof n.confidence === 'number' ? n.confidence : 0.5,
        matchedKeywords: Array.isArray(n.matchedKeywords) ? n.matchedKeywords : [],
        tags: Array.isArray(n.tags) ? n.tags : [],
        actionItems: Array.isArray(n.actionItems) ? n.actionItems : [],
        summary: typeof n.summary === 'string' ? n.summary : undefined,
        language: typeof n.language === 'string' ? n.language : 'fa',
        durationSec: typeof n.durationSec === 'number' ? n.durationSec : 0,
        rtf: typeof n.rtf === 'number' ? n.rtf : undefined,
        source: n.source === 'mic' || n.source === 'file' || n.source === 'ocr' || n.source === 'text' ? n.source : 'text',
        fileName: typeof n.fileName === 'string' ? n.fileName : undefined,
        ocrMeta: n.ocrMeta,
        createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
        updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : Date.now(),
        pinned: !!n.pinned,
      };
      await saveNote(cleanNote);
      importedNotes++;
    }
  }

  return { importedNotes, importedCategories };
}
