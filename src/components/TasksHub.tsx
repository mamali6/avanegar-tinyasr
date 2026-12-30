import React, { useMemo, useState } from 'react';
import { Bell, Calendar, CheckSquare, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { Category, VoiceNote } from '../types';
import { buildTaskIcs, formatJalaliDateTime } from '../utils/jalali';
import { downloadTextSmart, getAndroidBridge } from '../utils/fileDownload';

interface Props {
  notes: VoiceNote[];
  categories: Category[];
  onToggleTask: (noteId: string, taskId: string) => void;
  onDeleteTask: (noteId: string, taskId: string) => void;
  onSetTaskDueAt: (noteId: string, taskId: string, dueAt?: number) => void;
  onAddStandaloneTask: (text: string, dueAt?: number) => void;
  onOpenNote: (noteId: string) => void;
}

export const TasksHub: React.FC<Props> = ({
  notes,
  categories,
  onToggleTask,
  onDeleteTask,
  onSetTaskDueAt,
  onAddStandaloneTask,
  onOpenNote,
}) => {
  const [filter, setFilter] = useState<'pending' | 'all' | 'done'>('pending');
  const [quickTask, setQuickTask] = useState('');
  const [quickDue, setQuickDue] = useState('');
  const [reminderPickerFor, setReminderPickerFor] = useState<string | null>(null);
  const [pickerValue, setPickerValue] = useState('');
  const [notice, setNotice] = useState('');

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
      dueAt?: number;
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
          dueAt: a.dueAt,
        });
      }
    }
    return rows.sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        (a.dueAt || Number.MAX_SAFE_INTEGER) - (b.dueAt || Number.MAX_SAFE_INTEGER) ||
        b.createdAt - a.createdAt
    );
  }, [notes]);

  const pendingCount = allTasks.filter((t) => !t.done).length;
  const doneCount = allTasks.length - pendingCount;

  const visible = allTasks.filter((t) => {
    if (filter === 'pending') return !t.done;
    if (filter === 'done') return t.done;
    return true;
  });

  const scheduleDeviceNotification = (title: string, dueAt: number) => {
    const bridge = getAndroidBridge();
    if (bridge?.scheduleReminder) {
      bridge.scheduleReminder('یادآور آوانگار', title, dueAt);
      return;
    }
    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      const delay = dueAt - Date.now();
      if (delay > 0 && delay < 24 * 3600 * 1000 && Notification.permission === 'granted') {
        setTimeout(() => {
          new Notification('یادآور آوانگار', { body: title });
        }, delay);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTask.trim()) return;
    const dueTs = quickDue ? new Date(quickDue).getTime() : undefined;
    const validDue = dueTs && Number.isFinite(dueTs) ? dueTs : undefined;
    onAddStandaloneTask(quickTask.trim(), validDue);
    if (validDue) scheduleDeviceNotification(quickTask.trim(), validDue);
    setQuickTask('');
    setQuickDue('');
  };

  const handleSaveReminder = (noteId: string, taskId: string, text: string) => {
    if (!pickerValue) {
      onSetTaskDueAt(noteId, taskId, undefined);
      setReminderPickerFor(null);
      return;
    }
    const ts = new Date(pickerValue).getTime();
    if (!Number.isFinite(ts)) return;
    onSetTaskDueAt(noteId, taskId, ts);
    scheduleDeviceNotification(text, ts);
    setReminderPickerFor(null);
    setNotice(`یادآور برای ${formatJalaliDateTime(ts)} تنظیم شد.`);
    setTimeout(() => setNotice(''), 3000);
  };

  const handleExportIcs = async (text: string, dueAt: number, noteTitle: string) => {
    const ics = buildTaskIcs(text, dueAt, noteTitle);
    await downloadTextSmart(ics, `avanegar-reminder-${Date.now()}.ics`, 'text/calendar;charset=utf-8');
    setNotice('فایل تقویم (.ics) ذخیره شد — قابل باز کردن در تقویم گوشی.');
    setTimeout(() => setNotice(''), 3000);
  };

  return (
    <section className="studio-card">
      <div className="studio-top">
        <div className="studio-heading">
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckSquare size={19} color="var(--accent)" />
            کارهای من و یادآورهای شمسی (To-Do Hub)
          </h2>
          <p>
            همه کارهای استخراج‌شده با امکان تنظیم یادآور شمسی، نوتیفیکیشن و خروجی تقویم `.ics`.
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

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          className="input-box"
          style={{ flex: 1, minWidth: 180 }}
          value={quickTask}
          onChange={(e) => setQuickTask(e.target.value)}
          placeholder="افزودن یک کار یا یادآوری سریع..."
        />
        <input
          type="datetime-local"
          className="select-box"
          value={quickDue}
          onChange={(e) => setQuickDue(e.target.value)}
          title="زمان یادآوری (اختیاری)"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!quickTask.trim()}>
          <Plus size={15} />
          افزودن
        </button>
      </form>

      {notice && <div className="progress-banner">{notice}</div>}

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
            const rowKey = `${row.noteId}-${row.taskId}`;
            const isOverdue = Boolean(row.dueAt && !row.done && row.dueAt < Date.now());
            return (
              <div key={rowKey} className={`check-item task-hub-item ${row.done ? 'done' : ''}`}>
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
                    {row.dueAt && (
                      <span
                        className="tag-pill"
                        style={{
                          fontSize: 11,
                          color: isOverdue ? 'var(--danger)' : 'var(--accent)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Bell size={11} />
                        {formatJalaliDateTime(row.dueAt)}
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

                  {reminderPickerFor === rowKey && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                      <input
                        type="datetime-local"
                        className="select-box"
                        value={pickerValue}
                        onChange={(e) => setPickerValue(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveReminder(row.noteId, row.taskId, row.text)}
                      >
                        ثبت یادآور
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setReminderPickerFor(null)}
                      >
                        انصراف
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="icon-btn-xs"
                  title="تنظیم تاریخ و ساعت یادآوری"
                  onClick={() => {
                    setReminderPickerFor(reminderPickerFor === rowKey ? null : rowKey);
                    setPickerValue(
                      row.dueAt ? new Date(row.dueAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
                    );
                  }}
                >
                  <Bell size={14} />
                </button>
                {row.dueAt && (
                  <button
                    type="button"
                    className="icon-btn-xs"
                    title="افزودن به تقویم (.ics)"
                    onClick={() => handleExportIcs(row.text, row.dueAt!, row.noteTitle)}
                  >
                    <Calendar size={14} />
                  </button>
                )}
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
