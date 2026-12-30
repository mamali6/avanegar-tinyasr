// Personal Auto-Replace Dictionary for fixing domain terms, English words & names after TinyASR/OCR

export interface DictRule {
  id: string;
  from: string;
  to: string;
}

const STORAGE_KEY = 'avanegar-custom-dict-v1';

export function loadCustomDictionary(): DictRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomDictionary(rules: DictRule[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // ignore
  }
}

export function applyCustomDictionary(text: string, rules?: DictRule[]): string {
  const active = (rules ?? loadCustomDictionary())
    .filter((r) => r.from.trim().length > 0)
    .sort((a, b) => b.from.length - a.from.length);

  if (!active.length || !text) return text;

  let out = text;
  for (const r of active) {
    const escaped = r.from.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), r.to.trim());
  }
  return out;
}
