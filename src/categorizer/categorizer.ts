import type { AIConfig, ActionItem, Category } from '../types';

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'work',
    name: 'کار و جلسه',
    icon: '💼',
    color: '#3b82f6',
    description: 'جلسات کاری، پروژه‌ها، گزارش‌ها و هماهنگی تیمی',
    isDefault: true,
    keywords: [
      'پروژه', 'جلسه', 'گزارش', 'کارفرما', 'مشتری', 'تیم', 'شرکت', 'اداره', 'دفتر',
      'ارائه', 'دمو', 'اسپرینت', 'تسک', 'کد', 'سرور', 'دیپلوی', 'باگ', 'نسخه',
      'قرارداد', 'ایمیل', 'مدیریت', 'مدیر', 'همکار', 'کار', 'فروش', 'بازاریابی',
      'کمپین', 'برنامه نویسی', 'طراحی', 'اپلیکیشن', 'وبسایت', 'سایت', 'تحویل',
      'meeting', 'project', 'client', 'deploy', 'sprint', 'deadline', 'report', 'team',
    ],
  },
  {
    id: 'tasks',
    name: 'کارها و یادآوری',
    icon: '✅',
    color: '#f59e0b',
    description: 'کارهایی که باید انجام شوند، پیگیری‌ها و یادآوری‌ها',
    isDefault: true,
    keywords: [
      'یادم باشه', 'یادآوری', 'فراموش نکنم', 'باید', 'فردا', 'پس فردا', 'امروز',
      'ساعت', 'قرار', 'زنگ بزنم', 'تماس بگیرم', 'پیگیری', 'انجام بدم', 'چک کنم',
      'بفرستم', 'ارسال کنم', 'تحویل بدم', 'نوبت', 'موعد', 'تمدید', 'ثبت نام',
      'کار دارم', 'لیست کار', 'اولین فرصت', 'حتما', 'یادت نره', 'بپرسم',
      'todo', 'remind', 'remember', 'tomorrow', 'follow up', 'call', 'schedule',
    ],
  },
  {
    id: 'finance',
    name: 'مالی و خرید',
    icon: '💳',
    color: '#10b981',
    description: 'خریدها، هزینه‌ها، فاکتورها، واریزی‌ها و امور مالی',
    isDefault: true,
    keywords: [
      'تومان', 'تومن', 'ریال', 'دلار', 'یورو', 'پول', 'پرداخت', 'واریز', 'کارت',
      'حساب', 'بانک', 'فاکتور', 'رسید', 'خرید', 'بخرم', 'بگیریم', 'فروشگاه',
      'سوپرمارکت', 'قیمت', 'قسط', 'وام', 'حقوق', 'درآمد', 'بودجه', 'هزینه',
      'سفارش', 'تخفیف', 'اجاره', 'قبض', 'بیمه', 'مالیات', 'سرمایه', 'ارز',
      'بیتکوین', 'بورس', 'سود', 'ضرر', 'بدهی', 'طلب', 'شارژ', 'پست',
      'price', 'buy', 'payment', 'invoice', 'budget', 'cost', 'dollar', 'shopping',
    ],
  },
  {
    id: 'ideas',
    name: 'ایده و تولید محتوا',
    icon: '💡',
    color: '#8b5cf6',
    description: 'ایده‌های تازه، سناریو محتوا، طرح‌ها و خلاقیت',
    isDefault: true,
    keywords: [
      'ایده', 'فکر', 'پیشنهاد', 'طرح', 'محتوا', 'پست', 'ویدیو', 'کلیپ', 'پادکست',
      'سناریو', 'موضوع', 'تیتر', 'کپشن', 'اینستاگرام', 'یوتیوب', 'تلگرام', 'توییتر',
      'استارتاپ', 'محصول', 'فیچر', 'ویژگی', 'خلاق', 'نوآوری', 'داستان', 'مقاله',
      'بلاگ', 'چنل', 'کانال', 'مخاطب', 'برند', 'شعار', 'پلتفرم',
      'idea', 'concept', 'content', 'video', 'podcast', 'startup', 'feature', 'brainstorm',
    ],
  },
  {
    id: 'learning',
    name: 'آموزش و مطالعه',
    icon: '📚',
    color: '#06b6d4',
    description: 'کتاب‌ها، دوره‌ها، نکات آموزشی، دانشگاه و تحقیق',
    isDefault: true,
    keywords: [
      'کتاب', 'مقاله', 'دوره', 'آموزش', 'یادگیری', 'یاد بگیرم', 'مطالعه', 'تحقیق',
      'پژوهش', 'دانشگاه', 'استاد', 'کلاس', 'درس', 'امتحان', 'آزمون', 'نمره',
      'جزوه', 'خلاصه', 'تمرین', 'تکلیف', 'پایان نامه', 'زبان', 'انگلیسی', 'لغت',
      'گرامر', 'هوش مصنوعی', 'مدل', 'الگوریتم', 'فصل', 'صفحه', 'نکته',
      'book', 'course', 'study', 'learn', 'research', 'paper', 'exam', 'lecture',
    ],
  },
  {
    id: 'personal',
    name: 'شخصی و روزمره',
    icon: '🏠',
    color: '#ec4899',
    description: 'خانواده، دوستان، سلامت، سفر و خاطرات روزمره',
    isDefault: true,
    keywords: [
      'خانه', 'خونه', 'خانواده', 'مامان', 'بابا', 'همسر', 'برادر', 'خواهر', 'دوست',
      'سفر', 'مسافرت', 'بلیط', 'هتل', 'دکتر', 'پزشک', 'دارو', 'بیمارستان', 'آزمایش',
      'ورزش', 'باشگاه', 'دویدن', 'رژیم', 'غذا', 'ناهار', 'شام', 'صبحانه', 'رستوران',
      'کافه', 'فیلم', 'سریال', 'موسیقی', 'تولد', 'مهمانی', 'جشن', 'هدیه', 'کادو',
      'حس', 'احساس', 'خواب', 'استراحت', 'تعطیلات', 'آخر هفته', 'ماشین', 'تعمیر',
      'family', 'home', 'friend', 'doctor', 'health', 'gym', 'travel', 'dinner',
    ],
  },
  {
    id: 'general',
    name: 'عمومی',
    icon: '📝',
    color: '#64748b',
    description: 'یادداشت‌های عمومی و متفرقه',
    isDefault: true,
    keywords: [],
  },
];

export function normalizePersian(input: string): string {
  return input
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/\u200c/g, ' ') // ZWNJ to space for forgiving keyword match
    .replace(/[،؛؟!,.:;"'()\[\]{}«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

export interface CategorizationResult {
  categoryId: string;
  confidence: number;
  matchedKeywords: string[];
  suggestedTitle: string;
  tags: string[];
  actionItems: ActionItem[];
  summary?: string;
}

const ACTION_CUES = [
  'باید',
  'یادم باشه',
  'یادآوری',
  'فراموش نکنم',
  'زنگ بزنم',
  'تماس بگیرم',
  'بخرم',
  'بفرستم',
  'ارسال کنم',
  'چک کنم',
  'پیگیری کنم',
  'انجام بدم',
  'آماده کنم',
  'قراره',
  'نوبت بگیرم',
  'واریز کنم',
  'پرداخت کنم',
  'need to',
  'have to',
  'remember to',
  'don\'t forget',
  'todo',
];

export function extractActionItems(text: string): ActionItem[] {
  const sentences = text
    .split(/[.!؟\n؛]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const items: ActionItem[] = [];
  const seen = new Set<string>();

  for (const s of sentences) {
    const norm = normalizePersian(s);
    if (ACTION_CUES.some((cue) => norm.includes(normalizePersian(cue)))) {
      const cleaned = s.length > 140 ? s.slice(0, 137) + '...' : s;
      if (!seen.has(norm)) {
        seen.add(norm);
        items.push({
          id: `act-${Date.now()}-${items.length}-${Math.random().toString(36).slice(2, 6)}`,
          text: cleaned,
          done: false,
        });
      }
    }
    if (items.length >= 6) break;
  }
  return items;
}

export function generateTitle(text: string, fallback = 'یادداشت صوتی جدید'): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  const firstClause = clean.split(/[.!؟\n؛،]/)[0].trim() || clean;
  const words = firstClause.split(' ').filter(Boolean);
  if (words.length <= 7 && firstClause.length <= 52) return firstClause;
  const slice = words.slice(0, 7).join(' ');
  return slice.length > 52 ? slice.slice(0, 49) + '...' : slice + '...';
}

export function categorizeOffline(text: string, categories: Category[]): CategorizationResult {
  const normText = normalizePersian(text);
  const padded = ` ${normText} `;

  let bestCatId = categories.find((c) => c.id === 'general')?.id || categories[0]?.id || 'general';
  let bestScore = 0;
  let totalScore = 0;
  let bestMatched: string[] = [];
  const allMatchedTags: string[] = [];

  for (const cat of categories) {
    if (!cat.keywords.length) continue;
    let score = 0;
    const matched: string[] = [];

    for (const rawKw of cat.keywords) {
      const kw = normalizePersian(rawKw);
      if (!kw) continue;
      // Exact phrase or word-boundary match scores higher than substring
      if (padded.includes(` ${kw} `)) {
        score += kw.includes(' ') ? 3.5 : 2.2;
        matched.push(rawKw);
      } else if (kw.length >= 3 && normText.includes(kw)) {
        score += kw.includes(' ') ? 2.5 : 1.1;
        matched.push(rawKw);
      }
    }

    if (score > 0) {
      totalScore += score;
      for (const m of matched.slice(0, 3)) {
        if (!allMatchedTags.includes(m)) allMatchedTags.push(m);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCatId = cat.id;
      bestMatched = matched;
    }
  }

  const confidence = bestScore > 0 ? Math.min(0.98, Math.max(0.35, bestScore / Math.max(totalScore, 2.5))) : 0.25;
  const uniqueMatched = [...new Set(bestMatched)].slice(0, 5);
  const tags = [...new Set([...uniqueMatched.slice(0, 3), ...allMatchedTags.slice(0, 2)])].slice(0, 4);

  return {
    categoryId: bestCatId,
    confidence: Number(confidence.toFixed(2)),
    matchedKeywords: uniqueMatched,
    suggestedTitle: generateTitle(text),
    tags,
    actionItems: extractActionItems(text),
  };
}

export async function categorizeWithAI(
  text: string,
  categories: Category[],
  config: AIConfig
): Promise<CategorizationResult> {
  if (!config.enabled || !config.apiKey.trim()) {
    return categorizeOffline(text, categories);
  }

  const catList = categories.map((c) => `- id: "${c.id}", نام: "${c.name}", توضیح: "${c.description}"`).join('\n');
  const prompt = `متن زیر حاصل تبدیل یک ویس به متن است. آن را دقیقاً در یکی از دسته‌های زیر قرار بده و یک عنوان کوتاه فارسی، خلاصه یک‌خطی، حداکثر ۴ برچسب کلیدی و لیست کارهای قابل انجام (اگر وجود دارد) استخراج کن.

دسته‌ها:
${catList}

متن ویس:
"""
${text}
"""

فقط و فقط یک JSON معتبر با این ساختار برگردان:
{
  "categoryId": "شناسه یکی از دسته‌های بالا",
  "confidence": 0.9,
  "title": "عنوان کوتاه فارسی (حداکثر ۷ کلمه)",
  "summary": "خلاصه یک‌جمله‌ای فارسی",
  "tags": ["برچسب۱", "برچسب۲"],
  "actionItems": ["کار ۱"]
}`;

  let rawJson = '';
  if (config.provider === 'gemini') {
    const model = config.model.trim() || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!res.ok) throw new Error(`خطای Gemini API (${res.status})`);
    const data = await res.json();
    rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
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
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You classify Persian/English voice transcripts and output strict JSON only.' },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`خطای AI API (${res.status})`);
    const data = await res.json();
    rawJson = data?.choices?.[0]?.message?.content || '';
  }

  const jsonMatch = rawJson.match(/\{[\s\S]*\}/);
  const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawJson);
  const validCat = categories.some((c) => c.id === parsed.categoryId)
    ? parsed.categoryId
    : categorizeOffline(text, categories).categoryId;

  const actionItems: ActionItem[] = Array.isArray(parsed.actionItems)
    ? parsed.actionItems
        .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 6)
        .map((s: string, idx: number) => ({
          id: `ai-act-${Date.now()}-${idx}`,
          text: s.trim(),
          done: false,
        }))
    : extractActionItems(text);

  return {
    categoryId: validCat,
    confidence: typeof parsed.confidence === 'number' ? Math.max(0, Math.min(1, parsed.confidence)) : 0.88,
    matchedKeywords: ['دسته‌بندی با هوش مصنوعی'],
    suggestedTitle: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : generateTitle(text),
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : undefined,
    tags: Array.isArray(parsed.tags) ? parsed.tags.filter((t: unknown): t is string => typeof t === 'string').slice(0, 4) : [],
    actionItems,
  };
}
