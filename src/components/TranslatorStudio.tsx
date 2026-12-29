import React, { useState } from 'react';
import { ArrowLeftRight, Check, Copy, Languages, Save } from 'lucide-react';
import { TRANSLATE_LANGS } from '../translate/languages';
import { tinyTranslateEngine } from '../translate/tinytranslateEngine';
import type { DownloadProgress } from '../types';
import { acquireWakeLock } from '../utils/wakeLock';

interface Props {
  onDownloadProgress: (p: DownloadProgress | null) => void;
  onSaveAsNote: (text: string, targetLang: string) => Promise<void>;
  onCachedChanged: () => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export const TranslatorStudio: React.FC<Props> = ({
  onDownloadProgress,
  onSaveAsNote,
  onCachedChanged,
  onNotify,
  onError,
}) => {
  const [srcLang, setSrcLang] = useState('en');
  const [tgtLang, setTgtLang] = useState('fa');
  const [formality, setFormality] = useState(0);
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [timingMs, setTimingMs] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSwap = () => {
    const nextSrc = tgtLang;
    const nextTgt = srcLang;
    setSrcLang(nextSrc);
    setTgtLang(nextTgt);
    if (outputText.trim()) {
      setInputText(outputText);
      setOutputText('');
    }
  };

  const handleTranslate = async () => {
    const clean = inputText.trim();
    if (!clean || busy) return;
    if (srcLang === tgtLang) {
      setOutputText(clean);
      return;
    }
    setBusy(true);
    setTimingMs(null);
    const wl = await acquireWakeLock();
    try {
      const res = await tinyTranslateEngine.translate(clean, srcLang, tgtLang, {
        formality,
        onDownload: (p) => onDownloadProgress(p),
        onPartial: (partial) => setOutputText(partial),
      });
      onDownloadProgress(null);
      setOutputText(res.text);
      setTimingMs(Math.round(res.ms));
      onCachedChanged();
    } catch (err) {
      onDownloadProgress(null);
      onError(err instanceof Error ? err.message : 'خطا در ترجمه آفلاین');
    } finally {
      await wl.release();
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!outputText) return;
    await navigator.clipboard.writeText(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
    onNotify('ترجمه در کلیپ‌بورد کپی شد.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="studio-top">
        <div className="studio-heading">
          <h2>مترجم آفلاین ۸۲ زبان (TinyTranslate — ۱۰۰٪ روی دستگاه)</h2>
          <p>
            ترجمه روان بین فارسی و ۸۲ زبان دیگر بدون ارسال متن به سرور؛ همچنین می‌توانید زیرنویس SRT فیلم‌ها را داخل جزئیات یادداشت ترجمه کنید.
          </p>
        </div>
      </div>

      <div className="translate-controls">
        <select
          className="select-box"
          value={srcLang}
          onChange={(e) => {
            const val = e.target.value;
            setSrcLang(val);
            if (val === tgtLang) setTgtLang(val === 'fa' ? 'en' : 'fa');
          }}
          disabled={busy}
          aria-label="زبان مبدأ"
        >
          {TRANSLATE_LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              از: {l.nameFa} ({l.nativeName})
            </option>
          ))}
        </select>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleSwap}
          disabled={busy}
          title="جابه‌جایی زبان‌ها"
        >
          <ArrowLeftRight size={15} />
        </button>

        <select
          className="select-box"
          value={tgtLang}
          onChange={(e) => {
            const val = e.target.value;
            setTgtLang(val);
            if (val === srcLang) setSrcLang(val === 'fa' ? 'en' : 'fa');
          }}
          disabled={busy}
          aria-label="زبان مقصد"
        >
          {TRANSLATE_LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              به: {l.nameFa} ({l.nativeName})
            </option>
          ))}
        </select>

        <select
          className="select-box"
          value={formality}
          onChange={(e) => setFormality(Number(e.target.value))}
          disabled={busy}
          aria-label="لحن ترجمه"
        >
          <option value={0}>لحن: خودکار</option>
          <option value={4}>لحن: رسمی</option>
          <option value={2}>لحن: محاوره‌ای</option>
        </select>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleTranslate}
          disabled={busy || !inputText.trim()}
          style={{ marginRight: 'auto' }}
        >
          <Languages size={15} />
          {busy ? 'در حال ترجمه...' : 'ترجمه آفلاین'}
        </button>
      </div>

      <div className="translator-grid">
        <div className="translator-pane">
          <div className="translator-pane-head">
            <span>متن اصلی</span>
            <span>{inputText.length} کاراکتر</span>
          </div>
          <textarea
            dir="auto"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                handleTranslate();
              }
            }}
            placeholder="متن خود را بنویسید یا پیست کنید... (Ctrl + Enter برای ترجمه)"
            disabled={busy}
          />
        </div>

        <div className="translator-pane">
          <div className="translator-pane-head">
            <span>
              ترجمه {timingMs !== null ? `(${(timingMs / 1000).toFixed(1)} ثانیه)` : ''}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopy} disabled={!outputText}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                کپی
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!outputText || busy}
                onClick={async () => {
                  await onSaveAsNote(outputText, tgtLang);
                }}
              >
                <Save size={13} />
                ذخیره یادداشت
              </button>
            </div>
          </div>
          <div className="translator-output" dir="auto">
            {outputText || <span className="placeholder">خروجی ترجمه هم‌زمان اینجا نمایش داده می‌شود.</span>}
          </div>
        </div>
      </div>
    </div>
  );
};
