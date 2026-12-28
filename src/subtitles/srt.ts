import type { TranscriptWord } from '../types';

export interface SubtitleCue {
  id: number;
  start: number;
  end: number;
  text: string;
}

export function isVideoNote(note: { audioMime?: string; fileName?: string }): boolean {
  if (note.audioMime?.startsWith('video/')) return true;
  if (note.fileName && /\.(mp4|mov|webm|m4v|mkv|avi|3gp)$/i.test(note.fileName)) return true;
  return false;
}

export function formatSrtTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatVttTime(sec: number): string {
  return formatSrtTime(sec).replace(',', '.');
}

export function formatShortTime(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function joinWordsText(words: TranscriptWord[]): string {
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.text === '\n' || w.text === '\n\n') continue;
    out += (i > 0 && !w.join ? ' ' : '') + w.text;
  }
  return out.trim();
}

const SENTENCE_END_RE = /[.!؟?؛。！？]$/;
const CLAUSE_END_RE = /[،,؛:]$/;

/**
 * Segments word-level timestamps from TinyASR into natural sentence-based subtitle cues.
 */
export function buildSubtitleCues(
  words: TranscriptWord[],
  durationSec = 0,
  options?: {
    maxChars?: number;
    maxWords?: number;
    maxCueSec?: number;
    pauseGapSec?: number;
  }
): SubtitleCue[] {
  const maxChars = options?.maxChars ?? 68;
  const maxWords = options?.maxWords ?? 12;
  const maxCueSec = options?.maxCueSec ?? 5.5;
  const pauseGapSec = options?.pauseGapSec ?? 0.85;

  const clean = words.filter((w) => w && typeof w.text === 'string' && w.text.length > 0);
  if (!clean.length) return [];

  const cues: SubtitleCue[] = [];
  let bucket: TranscriptWord[] = [];

  const flush = (nextStart?: number) => {
    const text = joinWordsText(bucket);
    if (!text) {
      bucket = [];
      return;
    }
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    const start = Math.max(0, first.start || 0);
    let end =
      typeof last.end === 'number' && last.end > last.start
        ? last.end
        : Math.max(start + 0.9, (last.start || start) + Math.min(1.4, Math.max(0.45, last.text.length * 0.08)));

    if (typeof nextStart === 'number' && nextStart > start + 0.2) {
      end = Math.min(end, Math.max(start + 0.35, nextStart - 0.04));
    }
    if (durationSec > 0 && end > durationSec) {
      end = Math.max(start + 0.25, durationSec);
    }

    cues.push({
      id: cues.length + 1,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text,
    });
    bucket = [];
  };

  for (let i = 0; i < clean.length; i++) {
    const w = clean[i];

    if (w.text === '\n' || w.text === '\n\n') {
      if (bucket.length) {
        const nextWord = clean.slice(i + 1).find((x) => x.text !== '\n' && x.text !== '\n\n');
        flush(nextWord?.start);
      }
      continue;
    }

    // Check pause gap from previous word before adding this word
    if (bucket.length > 0) {
      const prev = bucket[bucket.length - 1];
      const prevEnd = typeof prev.end === 'number' && prev.end > prev.start ? prev.end : prev.start + 0.35;
      const gap = (w.start || 0) - prevEnd;
      if (gap >= pauseGapSec) {
        flush(w.start);
      }
    }

    bucket.push(w);

    const nextWord = clean.slice(i + 1).find((x) => x.text !== '\n' && x.text !== '\n\n');
    const curText = joinWordsText(bucket);
    const spanSec = (w.start || 0) - (bucket[0].start || 0);
    const endsSentence = SENTENCE_END_RE.test(w.text);
    const endsClause = CLAUSE_END_RE.test(w.text);

    if (
      endsSentence ||
      curText.length >= maxChars ||
      bucket.length >= maxWords ||
      spanSec >= maxCueSec ||
      (endsClause && (curText.length >= maxChars * 0.6 || bucket.length >= Math.floor(maxWords * 0.65)))
    ) {
      flush(nextWord?.start);
    }
  }

  if (bucket.length) {
    flush();
  }

  // Ensure monotonic non-overlapping times
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i].end > cues[i + 1].start) {
      cues[i].end = Math.max(cues[i].start + 0.15, Number((cues[i + 1].start - 0.03).toFixed(3)));
    }
  }

  return cues;
}

/**
 * Generates standard UTF-8 (with BOM for Persian compatibility in VLC/Premiere/Windows) SRT text.
 */
export function cuesToSrt(cues: SubtitleCue[]): string {
  const body = cues
    .map((c, idx) => `${idx + 1}\r\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\r\n${c.text}\r\n`)
    .join('\r\n');
  return '\uFEFF' + body;
}

/**
 * Generates WebVTT subtitle text (usable both for export and HTML5 <video><track>).
 */
export function cuesToVtt(cues: SubtitleCue[]): string {
  const body = cues
    .map((c) => `${formatVttTime(c.start)} --> ${formatVttTime(c.end)}\n${c.text}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

/**
 * Plain human-readable timestamped transcript: [00:05] متن جمله...
 */
export function cuesToTimestampedText(cues: SubtitleCue[]): string {
  return cues.map((c) => `[${formatShortTime(c.start)} - ${formatShortTime(c.end)}] ${c.text}`).join('\n');
}
