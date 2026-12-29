// Offline Persian BM25-inspired Smart Search & Archive Q&A (searches transcripts, OCR pages, and SRT timestamps!)
import { normalizePersian } from '../categorizer/categorizer';
import { formatShortTime } from '../subtitles/srt';
import type { AIConfig, VoiceNote } from '../types';

const STOP_WORDS = new Set([
  'و', 'در', 'به', 'از', 'که', 'را', 'با', 'این', 'آن', 'برای', 'یک', 'هم', 'تا', 'بر', 'یا',
  'است', 'بود', 'شد', 'می', 'های', 'ها', 'چی', 'چه', 'چقدر', 'کجا', 'کی', 'درباره', 'راجع',
  'توی', 'تو', 'رو', 'من', 'ما', 'شما', 'او', 'آنها', 'گفتیم', 'گفت', 'شدیم', 'بودم', 'هست',
  'the', 'is', 'in', 'to', 'of', 'and', 'about', 'what', 'did', 'we', 'say',
]);

function stemPersianWord(w: string): string {
  let s = w;
  if (s.length > 4 && (s.endsWith('های') || s.endsWith('ها'))) {
    s = s.replace(/های$|ها$/, '');
  }
  if (s.length > 4 && (s.endsWith('ترین') || s.endsWith('تر'))) {
    s = s.replace(/ترین$|تر$/, '');
  }
  return s;
}

export function tokenizeQuery(query: string): string[] {
  const norm = normalizePersian(query);
  return norm
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
    .map(stemPersianWord);
}

export interface ArchiveHit {
  note: VoiceNote;
  score: number;
  snippet: string;
  timestampSec?: number;
  timestampLabel?: string;
  pageNumber?: number;
  matchedTerms: string[];
}

export function searchArchive(query: string, notes: VoiceNote[], limit = 8): ArchiveHit[] {
  const terms = [...new Set(tokenizeQuery(query))];
  if (!terms.length) return [];

  // Compute IDF across notes
  const N = Math.max(1, notes.length);
  const df = new Map<string, number>();
  for (const n of notes) {
    const bag = normalizePersian(`${n.title} ${n.text} ${n.tags.join(' ')}`);
    for (const t of terms) {
      if (bag.includes(t)) df.set(t, (df.get(t) || 0) + 1);
    }
  }

  const hits: ArchiveHit[] = [];

  for (const note of notes) {
    const normTitle = normalizePersian(note.title);
    const normText = normalizePersian(note.text);
    const normTags = normalizePersian(note.tags.join(' '));

    let score = 0;
    const matchedTerms: string[] = [];

    for (const t of terms) {
      const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
      let tf = 0;
      if (normTitle.includes(t)) tf += 3;
      if (normTags.includes(t)) tf += 2.2;
      const occurrences = normText.split(t).length - 1;
      if (occurrences > 0) tf += Math.min(5, occurrences);

      if (tf > 0) {
        score += tf * (idf + 0.5);
        matchedTerms.push(t);
      }
    }

    if (score <= 0) continue;

    // Bonus for matching multiple query terms
    score *= 1 + (matchedTerms.length - 1) * 0.35;

    // Find best matching SRT cue (with timestamp!), OCR line (with page!), or sentence snippet
    let snippet = note.text.slice(0, 180);
    let timestampSec: number | undefined;
    let timestampLabel: string | undefined;
    let pageNumber: number | undefined;

    if (note.subtitles && note.subtitles.length > 0) {
      let bestCueScore = -1;
      for (const cue of note.subtitles) {
        const nc = normalizePersian(cue.text);
        const s = matchedTerms.reduce((acc, t) => acc + (nc.includes(t) ? 1 : 0), 0);
        if (s > bestCueScore) {
          bestCueScore = s;
          if (s > 0) {
            snippet = cue.text;
            timestampSec = cue.start;
            timestampLabel = formatShortTime(cue.start);
          }
        }
      }
    } else if (note.ocrLines && note.ocrLines.length > 0) {
      let bestLineScore = -1;
      for (let i = 0; i < note.ocrLines.length; i++) {
        const line = note.ocrLines[i];
        const nl = normalizePersian(line.text);
        const s = matchedTerms.reduce((acc, t) => acc + (nl.includes(t) ? 1 : 0), 0);
        if (s > bestLineScore) {
          bestLineScore = s;
          if (s > 0) {
            const context = note.ocrLines
              .slice(Math.max(0, i - 1), Math.min(note.ocrLines.length, i + 2))
              .map((l) => l.text)
              .join(' ');
            snippet = context.slice(0, 220);
            pageNumber = line.page;
          }
        }
      }
    } else {
      const sentences = note.text.split(/[.!؟?\n]+/).map((s) => s.trim()).filter(Boolean);
      let bestS = -1;
      for (const sent of sentences) {
        const ns = normalizePersian(sent);
        const s = matchedTerms.reduce((acc, t) => acc + (ns.includes(t) ? 1 : 0), 0);
        if (s > bestS) {
          bestS = s;
          if (s > 0) snippet = sent.slice(0, 220);
        }
      }
    }

    hits.push({
      note,
      score,
      snippet,
      timestampSec,
      timestampLabel,
      pageNumber,
      matchedTerms,
    });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

export async function askArchiveWithAI(
  question: string,
  hits: ArchiveHit[],
  config: AIConfig
): Promise<string> {
  if (!config.enabled || !config.apiKey.trim()) {
    throw new Error('کلید API هوش مصنوعی در تنظیمات فعال نیست.');
  }
  const context = hits
    .slice(0, 6)
    .map((h, i) => {
      const loc = h.timestampLabel
        ? ` (ثانیه ${h.timestampLabel})`
        : h.pageNumber
        ? ` (صفحه ${h.pageNumber})`
        : '';
      return `[${i + 1}] عنوان: ${h.note.title}${loc}\nمتن: ${h.note.text.slice(0, 650)}`;
    })
    .join('\n\n');

  const prompt = `بر اساس یادداشت‌های زیر از آرشیو کاربر، به سوال او به‌طور دقیق، کوتاه و به زبان فارسی پاسخ بده و شماره منبع (مثلاً [1]) را ذکر کن. اگر پاسخی در یادداشت‌ها نیست صراحتاً بگو.

سوال کاربر: ${question}

یادداشت‌های مرتبط:
${context}`;

  if (config.provider === 'gemini') {
    const model = config.model.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    if (!res.ok) throw new Error(`خطای Gemini API (${res.status})`);
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'پاسخی دریافت نشد.';
  } else {
    const endpoint = config.endpoint.trim() || 'https://api.openai.com/v1/chat/completions';
    const model = config.model.trim() || 'gpt-4o-mini';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You answer questions in Persian strictly based on the user notes provided.' },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`خطای AI API (${res.status})`);
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || 'پاسخی دریافت نشد.';
  }
}
