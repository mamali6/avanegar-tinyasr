// Clean RTL Persian PDF export using native Android PrintManager (in APK) or browser Print-to-PDF
import type { VoiceNote } from '../types';
import { getAndroidBridge } from './fileDownload';

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));
}

export function buildPrintableNoteHtml(note: VoiceNote, categoryName: string): string {
  const dateStr = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'full', timeStyle: 'short' }).format(note.createdAt);
  const paragraphs = note.text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${esc(l)}</p>`)
    .join('\n');

  const tasksHtml = note.actionItems.length
    ? `<section class="tasks">
        <h2>کارهای استخراج‌شده</h2>
        <ul>
          ${note.actionItems.map((a) => `<li>${a.done ? '☑' : '☐'} ${esc(a.text)}</li>`).join('')}
        </ul>
      </section>`
    : '';

  const summaryHtml = note.summary
    ? `<div class="summary"><strong>خلاصه:</strong> ${esc(note.summary)}</div>`
    : '';

  const fontOrigin = window.location.origin;

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${esc(note.title)}</title>
<style>
  @font-face {
    font-family: 'Vazirmatn';
    src: url('${fontOrigin}/fonts/Vazirmatn-Regular.woff2') format('woff2');
    font-weight: 400;
  }
  @font-face {
    font-family: 'Vazirmatn';
    src: url('${fontOrigin}/fonts/Vazirmatn-Bold.woff2') format('woff2');
    font-weight: 700;
  }
  @page { size: A4; margin: 18mm; }
  body {
    font-family: 'Vazirmatn', Tahoma, sans-serif;
    color: #0f172a;
    line-height: 1.9;
    font-size: 13.5pt;
    margin: 0;
  }
  h1 { font-size: 19pt; color: #1e3a8a; margin: 0 0 6px; }
  .meta { color: #64748b; font-size: 10.5pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 18px; }
  .summary { background: #eff6ff; border-right: 4px solid #2563eb; padding: 10px 14px; border-radius: 6px; margin-bottom: 16px; }
  p { margin: 0 0 11px; text-align: justify; }
  .tasks { margin-top: 22px; padding-top: 12px; border-top: 1px solid #e2e8f0; }
  .tasks h2 { font-size: 14pt; color: #1d4ed8; margin: 0 0 8px; }
  .tasks ul { list-style: none; padding: 0; margin: 0; }
  .tasks li { margin-bottom: 6px; }
</style>
</head>
<body>
  <h1>${esc(note.title)}</h1>
  <div class="meta">دسته‌بندی: ${esc(categoryName)} &nbsp;|&nbsp; تاریخ: ${esc(dateStr)}</div>
  ${summaryHtml}
  ${paragraphs}
  ${tasksHtml}
</body>
</html>`;
}

export function exportNoteAsPdf(note: VoiceNote, categoryName: string): boolean {
  const html = buildPrintableNoteHtml(note, categoryName);

  // Use native Android PrintManager ("Save as PDF") inside APK
  const bridge = getAndroidBridge();
  if (bridge?.printHtml) {
    const ok = bridge.printHtml(html, note.title || 'avanegar-note');
    if (ok) return true;
  }

  // Hidden iframe print works cleanly on Desktop & Mobile browsers without popup blockers
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return false;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 2000);
    }
  };

  if (iframe.contentWindow?.document.fonts?.ready) {
    iframe.contentWindow.document.fonts.ready.then(() => setTimeout(triggerPrint, 120)).catch(triggerPrint);
  } else {
    setTimeout(triggerPrint, 300);
  }
  return true;
}
