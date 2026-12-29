// Offline Text-to-Speech (TTS) supporting both native Android TextToSpeech bridge & Web Speech API
import { getAndroidBridge } from './fileDownload';

const LANG_TO_BCP47: Record<string, string> = {
  fa: 'fa-IR',
  en: 'en-US',
  ar: 'ar-SA',
  tr: 'tr-TR',
  fr: 'fr-FR',
  de: 'de-DE',
  es: 'es-ES',
  ru: 'ru-RU',
  it: 'it-IT',
  zh: 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
};

export function isTtsSupported(): boolean {
  return Boolean(getAndroidBridge()?.speak || (typeof window !== 'undefined' && 'speechSynthesis' in window));
}

export function stopSpeaking(): void {
  const bridge = getAndroidBridge();
  if (bridge?.stopSpeak) {
    try {
      bridge.stopSpeak();
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakText(
  text: string,
  langCode = 'fa',
  rate = 1.0,
  callbacks?: { onEnd?: () => void; onError?: (msg: string) => void }
): boolean {
  const clean = text.trim();
  if (!clean) return false;
  stopSpeaking();

  const bcp = LANG_TO_BCP47[langCode.split('-')[0].toLowerCase()] || langCode || 'fa-IR';

  // Prefer native Android TextToSpeech engine inside Capacitor APK (100% reliable offline!)
  const bridge = getAndroidBridge();
  if (bridge?.speak) {
    const ok = bridge.speak(clean, bcp, rate);
    if (ok) {
      // Native TTS plays asynchronously; allow user to tap stop anytime
      return true;
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onError?.('مرورگر این دستگاه از خوانش صوتی (TTS) پشتیبانی نمی‌کند.');
    return false;
  }

  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  const baseLang = bcp.split('-')[0].toLowerCase();
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === bcp.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));

  // Split long text into ~260-char sentences so Chrome doesn't silently truncate after 15s
  const chunks = clean
    .split(/(?<=[.!؟?\n])\s+/)
    .reduce<string[]>((acc, s) => {
      if (!s.trim()) return acc;
      const last = acc[acc.length - 1];
      if (last && last.length + s.length < 260) {
        acc[acc.length - 1] = `${last} ${s}`;
      } else {
        acc.push(s);
      }
      return acc;
    }, []);

  chunks.forEach((chunk, idx) => {
    const u = new SpeechSynthesisUtterance(chunk);
    u.lang = bcp;
    u.rate = rate;
    if (matchedVoice) u.voice = matchedVoice;
    if (idx === chunks.length - 1) {
      u.onend = () => callbacks?.onEnd?.();
    }
    u.onerror = () => callbacks?.onError?.('خطا در پخش صوتی متن');
    synth.speak(u);
  });

  return true;
}
