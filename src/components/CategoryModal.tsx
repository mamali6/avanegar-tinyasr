import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Category } from '../types';

const EMOJIS = ['💼', '✅', '💳', '💡', '📚', '🏠', '🎯', '🚀', '🎨', '🧠', '📞', '🛒', '✈️', '🏋️', '🏥', '🎵', '📌', '📝'];
const COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#06b6d4', '#ec4899', '#ef4444', '#6366f1', '#14b8a6', '#64748b'];

interface Props {
  category?: Category | null;
  onSave: (cat: Category) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

export const CategoryModal: React.FC<Props> = ({ category, onSave, onDelete, onClose }) => {
  const [name, setName] = useState(category?.name || '');
  const [icon, setIcon] = useState(category?.icon || '🎯');
  const [color, setColor] = useState(category?.color || '#3b82f6');
  const [description, setDescription] = useState(category?.description || '');
  const [keywordsText, setKeywordsText] = useState((category?.keywords || []).join('، '));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const keywords = keywordsText
      .split(/[،,\n]+/)
      .map((k) => k.trim())
      .filter(Boolean);

    onSave({
      id: category?.id || `cat-${Date.now()}`,
      name: name.trim(),
      icon,
      color,
      description: description.trim(),
      keywords,
      isDefault: category?.isDefault,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{category ? 'ویرایش دسته‌بندی' : 'ساخت دسته‌بندی جدید'}</h3>
          <button className="icon-btn-xs" onClick={onClose} aria-label="بستن">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="field">
              <label>نام دسته‌بندی</label>
              <input
                className="input-box"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً: مشتریان، ایده‌های یوتیوب، خرید خانه..."
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label>آیکون</label>
              <div className="emoji-grid">
                {EMOJIS.map((em) => (
                  <button
                    type="button"
                    key={em}
                    className={`emoji-btn ${icon === em ? 'selected' : ''}`}
                    onClick={() => setIcon(em)}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>رنگ دسته</label>
              <div className="color-grid">
                {COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    className={`color-swatch ${color === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <div className="field">
              <label>توضیح کوتاه (برای دسته‌بندی هوشمند)</label>
              <input
                className="input-box"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="این دسته شامل چه نوع ویس‌هایی می‌شود؟"
              />
            </div>

            <div className="field">
              <label>کلمات کلیدی تشخیص خودکار (با ویرگول «،» یا خط جدید جدا کنید)</label>
              <textarea
                className="textarea-box"
                style={{ minHeight: 92 }}
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="مثلاً: مشتری، سفارش، فاکتور، ارسال، پیگیری"
              />
            </div>
          </div>

          <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
            <div>
              {category && category.id !== 'general' && onDelete && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onDelete(category.id)}
                >
                  <Trash2 size={15} />
                  حذف دسته
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                انصراف
              </button>
              <button type="submit" className="btn btn-primary">
                ذخیره دسته
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
