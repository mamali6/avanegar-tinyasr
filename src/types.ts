export interface TranscriptWord {
  text: string;
  start: number;
  end?: number;
  join?: boolean;
}

export interface ActionItem {
  id: string;
  text: string;
  done: boolean;
  dueAt?: number;
}

export interface RecordingBookmark {
  id: string;
  sec: number;
  label: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  keywords: string[];
  isDefault?: boolean;
}

export interface SubtitleCueData {
  id: number;
  start: number;
  end: number;
  text: string;
}

export interface OcrLineData {
  text: string;
  conf: number;
  unsure: boolean;
  page: number;
}

export interface VoiceNote {
  id: string;
  title: string;
  text: string;
  words: TranscriptWord[];
  subtitles?: SubtitleCueData[];
  originalSubtitles?: SubtitleCueData[];
  ocrLines?: OcrLineData[];
  categoryId: string;
  manualCategory?: boolean;
  confidence: number;
  matchedKeywords: string[];
  tags: string[];
  actionItems: ActionItem[];
  bookmarks?: RecordingBookmark[];
  summary?: string;
  language: string;
  durationSec: number;
  rtf?: number;
  source: 'mic' | 'file' | 'text' | 'ocr';
  fileName?: string;
  ocrMeta?: {
    pageCount: number;
    lineCount: number;
    unsureLines: number;
    ms: number;
  };
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  audioBlob?: Blob;
  audioMime?: string;
}

export interface AIConfig {
  enabled: boolean;
  provider: 'openai-compatible' | 'gemini';
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface DownloadProgress {
  file: string;
  modelName: string;
  loaded: number;
  total: number;
  phase: 'downloading' | 'loading';
}

export interface ModelSpec {
  file: string;
  name: string;
  nameFa: string;
  langs: string[];
  mb: number;
  featured?: boolean;
}
