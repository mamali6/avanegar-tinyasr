import React, { useMemo, useState } from 'react';
import { CheckSquare, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { Category, VoiceNote } from '../types';

interface Props {
  notes: VoiceNote[];
  categories: Category[];
  onToggleTask: (noteId: string, taskId: string) => void;
  onDeleteTask: (noteId: string, taskId: string) => void;
  onAddStandaloneTask: (text: string) => void;
  onOpenNote: (noteId: string) => void;
}

export const TasksHub: React.FC<Props> = ({
  notes,
  categories,
  onToggleTask,
  onDeleteTask,
  onAddStandaloneTask,
  onOpenNote,
}) => {
  const [filter, setFilter] = useState<'pending' | 'all' | 'done'>('pending');
  const [quickTask, setQuickTask] = useState('');

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const allTasks = useMemo(() => {
    const rows: Array<{
      noteId: string;
      noteTitle: string;
      categoryId: string;
      createdAt: number;
      taskId: string;
      text: string;
      done: boolean;
    }> = [];
    for (const n of notes) {
      for (const a of n.actionItems) {
        rows.push({
          noteId: n.id,
          noteTitle: n.title,
          categoryId: n.categoryId,
          createdAt: n.createdAt,
          taskId: a.id,
          text: a.text,
          done: a.done,
        });
      }
    }
    return rows.sort((a, b) => Number(a.done) - Number(b.done) || b.createdAt - a.createdAt);
  }, [notes]);

  const pendingCount = allTasks.filter((t) => !t.done).length;
  const doneCount = allTasks.length - pendingCount;

  const visible = allTasks.filter((t) => {
    if (filter === 'pending') return !t.done;
    if (filter === 'done') return t.done;
    return true;
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTask.trim()) return;
    onAddStandaloneTask(quickTask.trim());
    setQuickTask('');
  };

  return (
    <section className="studio-card">
      <div className="studio-top">
        <div className="studio-heading">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckSquare size={19} color="var(--accent)" />
            همه کارهای استخراج‌شده (To-Do Hub)
          </h2>
          <p>
            تمام کارها و یادآوری‌هایی که از ویس‌ها، فیلم‌ها و اسکن‌های شما استخراج شده‌اند یکجا اینجا جمع می‌شوند.
          </p>
        </div>

        <div className="tabs-row" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`tab-btn ${filter === 'pending' ? 'active' : ''}`}
            onClick={() => setFilter('pending')}
          >
            انجام‌نشده ({pendingCount})
          </button>
          <button
            type="button"
            className={`tab-btn ${filter === 'done' ? 'active' : ''}`}
            onClick={() => setFilter('done')}
          >
            انجام‌شده ({doneCount})
          </button>
          <button
            type="button"
            className={`tab-btn ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            همه ({allTasks.length})
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
        <input
          className="input-box"
          value={quickTask}
          onChange={(e) => setQuickTask(e.target.value)}
          placeholder="افزودن یک کار یا یادآوری سریع..."
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!quickTask.trim()}>
          <Plus size={15} />
          افزودن
        </button>
      </form>

      {visible.length === 0 ? (
        <div className="empty-state" style={{ padding: '28px 16px' }}>
          <CheckSquare size={32} color="var(--accent)" strokeWidth={1.6} />
          <h3>{filter === 'pending' ? 'همه کارها انجام شده یا کاری ثبت نشده!' : 'موردی در این بخش نیست'}</h3>
          <p style={{ margin: 0, fontSize: 13 }}>
            کافی است در ویس‌هایتان جمله‌هایی مثل «یادم باشه...» یا «باید فردا...» بگویید تا خودکار اینجا لیست شوند.
          </p>
        </div>
      ) : (
        <div className="checklist">
          {visible.map((row) => {
            const cat = catMap.get(row.categoryId);
            return (
              <div key={`${row.noteId}-${row.taskId}`} className={`check-item task-hub-item ${row.done ? 'done' : ''}`}>
                <input
                  type="checkbox"
                  checked={row.done}
                  onChange={() => onToggleTask(row.noteId, row.taskId)}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{row.text}</div>
                  <div className="task-hub-source">
                    {cat && (
                      <span style={{ color: cat.color, fontWeight: 700 }}>
                        {cat.icon} {cat.name}
                      </span>
                    )}
                    <button
                      type="button"
                      className="task-source-link"
                      onClick={() => onOpenNote(row.noteId)}
                    >
                      <ExternalLink size={11} />
                      {row.noteTitle}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn-xs"
                  onClick={() => onDeleteTask(row.noteId, row.taskId)}
                  aria-label="حذف کار"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
