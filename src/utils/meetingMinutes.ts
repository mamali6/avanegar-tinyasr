// 100% Offline Persian & English Meeting Minutes & Extractive Summarizer (zero API required)

export interface MeetingMinutesResult {
  bullets: string[];
  decisions: string[];
  numbersAndDates: string[];
  keyTopics: string[];
}

const DECISION_RE =
  /(تصمیم|قرار شد|مصوب|مقرر شد|توافق|انجام بد|باید|حتما|حتماً|لازم است|نهایی شد|ارسال شود|پیگیری|بررسی شود|می‌بریم|شروع کنیم|decided|agreed|action item|will do|must|deadline|schedule)/i;

const NUMBER_DATE_RE =
  /((?:[۰-۹0-9]+(?:[.,/:-][۰-۹0-9]+)*)\s*(?:تومان|تومن|ریال|میلیون|میلیارد|هزار|دلار|یورو|درصد|%|ساعت|دقیقه|روز|هفته|ماه|سال|فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)?|(?:شنبه|یکشنبه|دوشنبه|سه‌شنبه|چهارشنبه|پنجشنبه|جمعه|فردا|پس‌فردا|هفته آینده|ماه آینده))/g;

const STOP_WORDS = new Set([
  'و', 'در', 'به', 'از', 'که', 'این', 'آن', 'را', 'با', 'برای', 'هم', 'یا', 'تا', 'بر', 'است', 'هست',
  'بود', 'شد', 'می', 'نمی', 'یک', 'یه', 'من', 'تو', 'او', 'ما', 'شما', 'آنها', 'اینجا', 'اونجا', 'خیلی',
  'بعد', 'قبل', 'دیگه', 'ولی', 'اما', 'چون', 'اگر', 'اگه', 'باشه', 'بشه', 'داره', 'دارم', 'داریم', 'کنیم',
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'will', 'are', 'was', 'were', 'not', 'but',
]);

export function generateOfflineMeetingMinutes(text: string): MeetingMinutesResult {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) {
    return { bullets: [], decisions: [], numbersAndDates: [], keyTopics: [] };
  }

  const rawSentences = clean
    .split(/(?<=[.!؟?\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 14);

  // Word frequency map for extractive TF scoring
  const freq = new Map<string, number>();
  const words = clean.toLowerCase().match(/[\u0600-\u06FFa-z0-9]{3,}/g) || [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }

  const keyTopics = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);

  // Score sentences for summary bullets
  const scored = rawSentences.map((s, idx) => {
    const tokens = s.toLowerCase().match(/[\u0600-\u06FFa-z0-9]{3,}/g) || [];
    let score = 0;
    for (const t of tokens) score += freq.get(t) || 0;
    score = score / Math.max(4, tokens.length);
    if (idx === 0) score *= 1.25;
    if (DECISION_RE.test(s)) score *= 1.3;
    if (s.length > 220) score *= 0.8;
    return { s, idx, score };
  });

  const topBullets = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(5, Math.max(2, Math.ceil(rawSentences.length / 4))))
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s);

  const decisions = rawSentences.filter((s) => DECISION_RE.test(s)).slice(0, 8);

  const numSet = new Set<string>();
  const matches = clean.match(NUMBER_DATE_RE) || [];
  for (const m of matches) {
    const t = m.trim();
    if (t.length >= 2) numSet.add(t);
    if (numSet.size >= 12) break;
  }

  return {
    bullets: topBullets.length ? topBullets : [clean.slice(0, 180)],
    decisions,
    numbersAndDates: [...numSet],
    keyTopics,
  };
}
