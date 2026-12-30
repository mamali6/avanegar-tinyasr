import React, { useEffect, useState } from 'react';
import { BookMarked, Cpu, Database, Download, Lock, Plus, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import { tinyASREngine } from '../engine/tinyasrEngine';
import { MODELS } from '../engine/models';
import { khatkhanEngine } from '../ocr/khatkhanEngine';
import { tinyTranslateEngine } from '../translate/tinytranslateEngine';
import type { AIConfig, DownloadProgress } from '../types';
import { clearPinLock, hasPinLock, setPinLock } from '../utils/cryptoBackup';
import { type DictRule, loadCustomDictionary, saveCustomDictionary } from '../utils/customDictionary';
import { formatBytesFa, inspectStorageUsage, type StorageReport } from '../utils/storageStats';

interface Props {
  aiConfig: AIConfig;
  onSaveAI: (cfg: AIConfig) => void;
  onExportEncryptedBackup: (password: string) => Promise<void>;
  onPinChanged: (enabled: boolean) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const SettingsModal: React.FC<Props> = ({
  aiConfig,
  onSaveAI,
  onExportEncryptedBackup,
  onPinChanged,
  onClose,
  onNotify,
}) => {
  const [cfg, setCfg] = useState<AIConfig>(aiConfig);
  const [cachedModels, setCachedModels] = useState<string[]>([]);
  const [ocrCached, setOcrCached] = useState(false);
  const [translateCached, setTranslateCached] = useState(false);
  const [dlProgress, setDlProgress] = useState<DownloadProgress | null>(null);
  const [pinEnabled, setPinEnabled] = useState(() => hasPinLock());
  const [newPin, setNewPin] = useState('');
  const [backupPassword, setBackupPassword] = useState('');
  const [storage, setStorage] = useState<StorageReport | null>(null);
  const [dictRules, setDictRules] = useState<DictRule[]>(() => loadCustomDictionary());
  const [dictFrom, setDictFrom] = useState('');
  const [dictTo, setDictTo] = useState('');

  const refreshCache = async () => {
    const [list, hasOcr, hasTr, st] = await Promise.all([
      tinyASREngine.getCachedModels(),
      khatkhanEngine.isOcrCached(),
      tinyTranslateEngine.isEnFaCached(),
      inspectStorageUsage(),
    ]);
    setCachedModels(list);
    setOcrCached(hasOcr);
    setTranslateCached(hasTr);
    setStorage(st);
  };

  const handleAddDictRule = () => {
    if (!dictFrom.trim() || !dictTo.trim()) return;
    const next = [{ id: `d_${Date.now()}`, from: dictFrom.trim(), to: dictTo.trim() }, ...dictRules];
    setDictRules(next);
    saveCustomDictionary(next);
    setDictFrom('');
    setDictTo('');
    onNotify('قاعده به واژه‌نامه شخصی اضافه شد.');
  };

  const handleDeleteDictRule = (id: string) => {
    const next = dictRules.filter((r) => r.id !== id);
    setDictRules(next);
    saveCustomDictionary(next);
  };

  useEffect(() => {
    refreshCache();
  }, []);

  const handleDownloadPersian = async () => {
    try {
      await tinyASREngine.ensureModel('fa.tzf', (p) => setDlProgress(p));
      setDlProgress(null);
      await refreshCache();
      onNotify('مدل فارسی TinyASR با موفقیت دانلود و در کش مرورگر ذخیره شد.');
    } catch (err) {
      setDlProgress(null);
      onNotify(err instanceof Error ? err.message : 'خطا در دانلود مدل');
    }
  };

  const handleDownloadOcr = async () => {
    try {
      await khatkhanEngine.preload((p) => setDlProgress(p));
      setDlProgress(null);
      await refreshCache();
      onNotify('مدل خط‌خوان فارسی (OCR) دانلود و در کش مرورگر ذخیره شد.');
    } catch (err) {
      setDlProgress(null);
      onNotify(err instanceof Error ? err.message : 'خطا در دانلود مدل خط‌خوان');
    }
  };

  const handleDownloadTranslate = async () => {
    try {
      await tinyTranslateEngine.prepareOfflineEnFa((p) => setDlProgress(p));
      setDlProgress(null);
      await refreshCache();
      onNotify('مدل مترجم آفلاین (انگلیسی ↔ فارسی) در حافظه کش شد.');
    } catch (err) {
      setDlProgress(null);
      onNotify(err instanceof Error ? err.message : 'خطا در دانلود مدل مترجم');
    }
  };

  const handleClearCache = async () => {
    await Promise.all([
      tinyASREngine.clearModelCache(),
      khatkhanEngine.clearOcrCache(),
      tinyTranslateEngine.clearCache(),
    ]);
    await refreshCache();
    onNotify('کش مدل‌های صوتی، OCR و مترجم پاک شد.');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAI(cfg);
    onNotify('تنظیمات ذخیره شد.');
    onClose();
  };

  const handleSetPin = async () => {
    if (newPin.trim().length < 4) {
      onNotify('پین باید حداقل ۴ رقم باشد.');
      return;
    }
    await setPinLock(newPin.trim());
    setPinEnabled(true);
    setNewPin('');
    onPinChanged(true);
    onNotify('قفل رمز عبور (PIN) فعال شد.');
  };

  const handleRemovePin = () => {
    clearPinLock();
    setPinEnabled(false);
    onPinChanged(false);
    onNotify('قفل رمز عبور غیرفعال شد.');
  };

  const handleEncryptedBackup = async () => {
    if (backupPassword.length < 4) {
      onNotify('رمز بکاپ باید حداقل ۴ کاراکتر باشد.');
      return;
    }
    await onExportEncryptedBackup(backupPassword);
    setBackupPassword('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>تنظیمات موتور TinyASR و دسته‌بندی هوشمند</h3>
          <button className="icon-btn-xs" onClick={onClose} aria-label="بستن">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="modal-body">
            {/* Model Cache Section */}
            <div className="quick-text-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <Cpu size={18} />
                  مدل‌های آفلاین ذخیره‌شده در مرورگر
                </div>
                <span className="tag-pill">
                  {cachedModels.length + (ocrCached ? 1 : 0) + (translateCached ? 1 : 0)} مدل کش‌شده
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
                مدل‌های TinyASR (حدود ۳۵ مگابایت برای فارسی) فقط یک بار دانلود می‌شوند و در کش مرورگر می‌مانند تا دفعات بعدی فوری و بدون نیاز به اینترنت اجرا شوند.
              </p>

              {(cachedModels.length > 0 || ocrCached || translateCached) && (
                <div className="note-tags">
                  {cachedModels.map((f) => {
                    const spec = MODELS.find((m) => m.file === f);
                    return (
                      <span key={f} className="tag-pill">
                        ✓ صوتی: {spec ? spec.nameFa : f}
                      </span>
                    );
                  })}
                  {ocrCached && <span className="tag-pill">✓ خط‌خوان OCR (فارسی)</span>}
                  {translateCached && <span className="tag-pill">✓ مترجم آفلاین (EN ↔ FA)</span>}
                </div>
              )}

              {dlProgress && (
                <div className="progress-banner">
                  <div className="progress-row">
                    <span>
                      {dlProgress.phase === 'downloading'
                        ? `در حال دانلود مدل ${dlProgress.modelName}...`
                        : `در حال بارگذاری در حافظه WebAssembly...`}
                    </span>
                    <span>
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

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleDownloadPersian}
                  disabled={!!dlProgress}
                >
                  <Download size={14} />
                  پیش‌دانلود صوتی فارسی (۳۵.۸ MB)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleDownloadOcr}
                  disabled={!!dlProgress}
                >
                  <Download size={14} />
                  پیش‌دانلود خط‌خوان OCR (۱۸ MB)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleDownloadTranslate}
                  disabled={!!dlProgress}
                >
                  <Download size={14} />
                  پیش‌دانلود مترجم EN↔FA (~۶۰ MB)
                </button>
                {(cachedModels.length > 0 || ocrCached || translateCached) && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={handleClearCache}>
                    <Trash2 size={14} />
                    پاک کردن کش مدل‌ها
                  </button>
                )}
              </div>
            </div>

            {/* Optional AI Categorizer Section */}
            <div className="quick-text-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <Sparkles size={18} />
                  دسته‌بندی پیشرفته با هوش مصنوعی (اختیاری)
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })}
                  />
                  فعال
                </label>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
                به‌صورت پیش‌فرض، اپ با موتور هوشمند محلی (۱۰۰٪ رایگان و آفلاین) متن‌ها را بر اساس کلمات کلیدی دسته‌بندی و کارهای روزانه را استخراج می‌کند. اگر کلید API (مثل Gemini یا OpenAI/OpenRouter) وارد کنید، خلاصه‌سازی و دسته‌بندی معنایی دقیق‌تر نیز فعال می‌شود.
              </p>

              {cfg.enabled && (
                <>
                  <div className="field">
                    <label>سرویس‌دهنده</label>
                    <select
                      className="select-box"
                      value={cfg.provider}
                      onChange={(e) => {
                        const provider = e.target.value as AIConfig['provider'];
                        setCfg({
                          ...cfg,
                          provider,
                          model: provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini',
                        });
                      }}
                    >
                      <option value="gemini">Google Gemini API</option>
                      <option value="openai-compatible">OpenAI / OpenRouter / Ollama سازگار</option>
                    </select>
                  </div>

                  {cfg.provider === 'openai-compatible' && (
                    <div className="field">
                      <label>آدرس Endpoint</label>
                      <input
                        className="input-box"
                        dir="ltr"
                        value={cfg.endpoint}
                        onChange={(e) => setCfg({ ...cfg, endpoint: e.target.value })}
                        placeholder="https://api.openai.com/v1/chat/completions"
                      />
                    </div>
                  )}

                  <div className="field">
                    <label>نام مدل</label>
                    <input
                      className="input-box"
                      dir="ltr"
                      value={cfg.model}
                      onChange={(e) => setCfg({ ...cfg, model: e.target.value })}
                      placeholder={cfg.provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
                    />
                  </div>

                  <div className="field">
                    <label>کلید API (فقط در مرورگر خودتان ذخیره می‌شود)</label>
                    <input
                      className="input-box"
                      dir="ltr"
                      type="password"
                      value={cfg.apiKey}
                      onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })}
                      placeholder="AIza... یا sk-..."
                    />
                  </div>
                </>
              )}
            </div>

            {/* Privacy PIN Lock & AES-256-GCM Encrypted Backup */}
            <div className="quick-text-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <ShieldCheck size={18} color="var(--success)" />
                  امنیت، قفل خصوصی (PIN) و بکاپ رمزگذاری‌شده
                </div>
                {pinEnabled && <span className="tag-pill" style={{ color: 'var(--success)' }}>قفل فعال</span>}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="input-box"
                  style={{ flex: 1, minWidth: 160 }}
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder={pinEnabled ? 'تغییر رمز PIN جدید (۴ تا ۸ رقم)' : 'تنظیم رمز PIN (حداقل ۴ رقم)'}
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleSetPin}>
                  <Lock size={14} />
                  {pinEnabled ? 'تغییر PIN' : 'فعال‌سازی قفل'}
                </button>
                {pinEnabled && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={handleRemovePin}>
                    حذف قفل
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="input-box"
                  style={{ flex: 1, minWidth: 160 }}
                  type="password"
                  dir="ltr"
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder="رمز عبور برای خروجی بکاپ رمزگذاری‌شده (AES-256)"
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={handleEncryptedBackup}>
                  <Download size={14} />
                  خروجی بکاپ رمزدار
                </button>
              </div>
            </div>

            {/* Personal Auto-Replace Dictionary */}
            <div className="quick-text-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <BookMarked size={18} color="var(--accent)" />
                واژه‌نامه شخصی اصلاح خودکار (Custom Dictionary)
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
                کلمات تخصصی، اسم افراد یا اصطلاحات انگلیسی که TinyASR اشتباه می‌نویسد را تعریف کنید تا خودکار اصلاح شوند.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  className="input-box"
                  style={{ flex: 1, minWidth: 130 }}
                  value={dictFrom}
                  onChange={(e) => setDictFrom(e.target.value)}
                  placeholder="تشخیص اشتباه (مثلاً کلاد فلر)"
                />
                <input
                  className="input-box"
                  style={{ flex: 1, minWidth: 130 }}
                  value={dictTo}
                  onChange={(e) => setDictTo(e.target.value)}
                  placeholder="نوشتار صحیح (مثلاً کلادفلر)"
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddDictRule}>
                  <Plus size={14} />
                  افزودن
                </button>
              </div>
              {dictRules.length > 0 && (
                <div className="note-tags">
                  {dictRules.map((r) => (
                    <span key={r.id} className="tag-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {r.from} ← <strong>{r.to}</strong>
                      <button type="button" onClick={() => handleDeleteDictRule(r.id)} aria-label="حذف">
                        <Trash2 size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Storage Manager */}
            {storage && (
              <div className="quick-text-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                    <Database size={18} color="var(--accent)" />
                    مدیریت فضای حافظه دستگاه
                  </div>
                  <span className="tag-pill">{formatBytesFa(storage.totalUsedBytes)} مصرف‌شده</span>
                </div>
                {storage.cachesBreakdown.map((c) => (
                  <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                    <span>
                      {c.label} ({c.entries} فایل) — <strong>{formatBytesFa(c.bytes)}</strong>
                    </span>
                    {!c.name.startsWith('avanegar-app-') && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={async () => {
                          if (typeof caches !== 'undefined') await caches.delete(c.name);
                          await refreshCache();
                          onNotify('کش انتخاب‌شده پاک شد.');
                        }}
                      >
                        <Trash2 size={12} />
                        پاکسازی
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              بستن
            </button>
            <button type="submit" className="btn btn-primary">
              ذخیره تنظیمات
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
