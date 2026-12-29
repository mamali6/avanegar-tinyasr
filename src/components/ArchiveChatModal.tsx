import React, { useMemo, useState } from 'react';
import { Clock, ExternalLink, FileText, MessageSquareText, Search, Sparkles, X } from 'lucide-react';
import type { AIConfig, Category, VoiceNote } from '../types';
import { askArchiveWithAI, searchArchive } from '../utils/archiveSearch';

interface Props {
  notes: VoiceNote[];
  categories: Category[];
  aiConfig: AIConfig;
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
}

export const ArchiveChatModal: React.FC<Props> = ({ notes, categories, aiConfig, onOpenNote, onClose }) => {
  const [query, setQuery] = useState('');
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const hits = useMemo(() => searchArchive(query, notes, 10), [query, notes]);

  const handleAskAI = async () => {
    if (!query.trim() || !hits.length || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    setAiAnswer(null);
    try {
      const ans = await askArchiveWithAI(query, hits, aiConfig);
      setAiAnswer(ans);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'خطا در پاسخ هوش مصنوعی');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquareText size={19} color="var(--accent)" />
            جستجوی هوشمند و پرسش از آرشیو یادداشت‌ها
          </h3>
          <button className="icon-btn-xs" onClick={onClose} aria-label="بستن">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
            سوال یا کلیدواژه خود را بپرسید (مثلاً: «درباره قیمت پروژه یا قسط وام چی گفتیم؟»). موتور جستجوی آفلاین فارسی، مرتبط‌ترین جمله‌ها، ثانیه دقیق ویدیو و صفحه PDF را پیدا می‌کند.
          </p>

          <div style={{ display: 'flex', gap: 8 }}>
            <div className="search-wrap" style={{ flex: 1 }}>
              <Search size={16} />
              <input
                className="search-input"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setAiAnswer(null);
                  setAiError(null);
                }}
                placeholder="از آرشیو ویس‌ها، فیلم‌ها و اسکن‌هایتان بپرسید..."
                autoFocus
              />
            </div>
            {aiConfig.enabled && aiConfig.apiKey.trim() && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleAskAI}
                disabled={aiBusy || !hits.length}
              >
                <Sparkles size={15} />
                {aiBusy ? 'در حال تحلیل...' : 'پاسخ با AI'}
              </button>
            )}
          </div>

          {aiError && <div className="alert-banner">{aiError}</div>}

          {aiAnswer && (
            <div className="translated-preview-box" style={{ borderColor: 'var(--accent)' }}>
              <strong style={{ display: 'block', fontSize: 12.5, color: 'var(--accent)', marginBottom: 6 }}>
                پاسخ تحلیلی هوش مصنوعی بر اساس آرشیو شما:
              </strong>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.85 }}>{aiAnswer}</div>
            </div>
          )}

          {!query.trim() ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>
              <Search size={30} color="var(--accent)" />
              <p style={{ margin: 0, fontSize: 13 }}>
                در مجموع {notes.length} یادداشت آماده جستجوی هوشمند آفلاین هستند.
              </p>
            </div>
          ) : hits.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 16px' }}>
              <p style={{ margin: 0, fontSize: 13.5 }}>مورد مرتبطی در آرشیو شما پیدا نشد.</p>
            </div>
          ) : (
            <div className="subtitle-list" style={{ maxHeight: 380 }}>
              {hits.map((h) => {
                const cat = catMap.get(h.note.categoryId);
                return (
                  <div
                    key={h.note.id}
                    className="subtitle-row"
                    onClick={() => {
                      onOpenNote(h.note.id);
                      onClose();
                    }}
                  >
                    <div className="subtitle-row-meta">
                      <span style={{ fontWeight: 800, fontSize: 13.5 }}>{h.note.title}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {cat && (
                          <span className="tag-pill" style={{ color: cat.color }}>
                            {cat.icon} {cat.name}
                          </span>
                        )}
                        {h.timestampLabel && (
                          <span className="tag-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Clock size={11} />
                            {h.timestampLabel}
                          </span>
                        )}
                        {h.pageNumber && (
                          <span className="tag-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <FileText size={11} />
                            صفحه {h.pageNumber}
                          </span>
                        )}
                        <ExternalLink size={13} color="var(--accent)" />
                      </div>
                    </div>
                    <div className="subtitle-row-text" style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                      «{h.snippet}»
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
