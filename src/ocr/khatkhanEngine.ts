import type { DownloadProgress } from '../types';

export const OCR_CACHE_NAME = 'khatkhan-models-v2';

export interface OcrLineResult {
  text: string;
  conf: number;
  unsure: boolean;
  nastaliq: boolean;
}

export interface OcrDocumentResult {
  text: string;
  lines: Array<{ text: string; conf: number; unsure: boolean; page: number }>;
  pageCount: number;
  lineCount: number;
  unsureLines: number;
  ms: number;
  previewBlob?: Blob;
}

interface PendingJob {
  resolve: (val: any) => void;
  reject: (err: Error) => void;
  onProgress?: (stage: string, done: number, total: number) => void;
}

function rgbaToRgb(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const rgb = new Uint8Array(w * h * 3);
  for (let s = 0, d = 0; s < rgba.length; s += 4, d += 3) {
    rgb[d] = rgba[s];
    rgb[d + 1] = rgba[s + 1];
    rgb[d + 2] = rgba[s + 2];
  }
  return rgb;
}

async function decodeImageFileToRgb(file: File): Promise<{ w: number; h: number; c: number; data: Uint8Array }> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxSide = 2200;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('عدم پشتیبانی مرورگر از Canvas 2D');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    return { w, h, c: 3, data: rgbaToRgb(imgData.data, w, h) };
  } finally {
    bitmap.close();
  }
}

async function renderPdfPagesToRgb(
  file: File,
  onPageRender?: (page: number, total: number) => void
): Promise<Array<{ w: number; h: number; c: number; data: Uint8Array }>> {
  const pdfUrl = new URL('/pdfjs/pdf.min.mjs', window.location.origin).href;
  const pdfjs = await import(/* @vite-ignore */ pdfUrl);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('/pdfjs/pdf.worker.min.mjs', window.location.origin).href;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  const pages: Array<{ w: number; h: number; c: number; data: Uint8Array }> = [];

  try {
    const total = doc.numPages;
    for (let p = 1; p <= total; p++) {
      onPageRender?.(p, total);
      const page = await doc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const targetScale = Math.min(2.2, 2048 / Math.max(baseVp.width, baseVp.height));
      const vp = page.getViewport({ scale: Math.max(1.25, targetScale) });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('عدم پشتیبانی مرورگر از Canvas 2D');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      pages.push({ w: canvas.width, h: canvas.height, c: 3, data: rgbaToRgb(imgData.data, canvas.width, canvas.height) });
    }
  } finally {
    await doc.destroy().catch(() => {});
  }
  return pages;
}

class KhatkhanEngine {
  private worker: Worker | null = null;
  private jobSeq = 0;
  private pending = new Map<number, PendingJob>();
  private downloadListener: ((p: DownloadProgress) => void) | null = null;
  public isLoaded = false;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./ocrWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent) => {
      const m = ev.data;
      if (m.type === 'download') {
        this.downloadListener?.({
          file: 'khatkhan',
          modelName: 'خط‌خوان فارسی (OCR)',
          loaded: m.loaded,
          total: m.total,
          phase: m.phase,
        });
        return;
      }
      const job = m.jobId ? this.pending.get(m.jobId) : null;
      if (!job) return;

      if (m.type === 'progress') {
        job.onProgress?.(m.stage, m.done, m.total);
      } else if (m.type === 'ready') {
        this.isLoaded = true;
        this.pending.delete(m.jobId);
        job.resolve(true);
      } else if (m.type === 'result') {
        this.isLoaded = true;
        this.pending.delete(m.jobId);
        job.resolve({ lines: m.lines as OcrLineResult[], ms: m.ms as number });
      } else if (m.type === 'error') {
        this.pending.delete(m.jobId);
        job.reject(new Error(m.message || 'خطا در اجرای مدل خط‌خوان'));
      }
    };
    w.onerror = (ev) => {
      const err = new Error(ev.message || 'خطا در Worker خط‌خوان');
      for (const [, job] of this.pending) job.reject(err);
      this.pending.clear();
    };
    this.worker = w;
    return w;
  }

  public async preload(onDownload?: (p: DownloadProgress) => void): Promise<void> {
    const w = this.ensureWorker();
    this.downloadListener = onDownload || null;
    const jobId = ++this.jobSeq;
    try {
      await new Promise<void>((resolve, reject) => {
        this.pending.set(jobId, { resolve, reject });
        w.postMessage({ type: 'preload', jobId });
      });
    } finally {
      this.downloadListener = null;
    }
  }

  private runPageOcr(
    image: { w: number; h: number; c: number; data: Uint8Array },
    onProgress?: (stage: string, done: number, total: number) => void
  ): Promise<{ lines: OcrLineResult[]; ms: number }> {
    const w = this.ensureWorker();
    const jobId = ++this.jobSeq;
    return new Promise((resolve, reject) => {
      this.pending.set(jobId, { resolve, reject, onProgress });
      w.postMessage({ type: 'read', jobId, image }, [image.data.buffer]);
    });
  }

  public async recognizeFile(
    file: File,
    callbacks?: {
      onStage?: (msg: string) => void;
      onDownload?: (p: DownloadProgress) => void;
      onProgress?: (ratio: number) => void;
    }
  ): Promise<OcrDocumentResult> {
    this.downloadListener = callbacks?.onDownload || null;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

    try {
      let pages: Array<{ w: number; h: number; c: number; data: Uint8Array }>;
      if (isPdf) {
        callbacks?.onStage?.(`در حال آماده‌سازی صفحات PDF (${file.name})...`);
        pages = await renderPdfPagesToRgb(file, (p, total) => {
          callbacks?.onStage?.(`در حال تبدیل صفحه ${p} از ${total} فایل PDF به تصویر...`);
        });
      } else {
        callbacks?.onStage?.(`در حال خواندن تصویر ${file.name}...`);
        pages = [await decodeImageFileToRgb(file)];
      }

      if (!pages.length) {
        throw new Error('صفحه‌ای در این فایل پیدا نشد.');
      }

      const pageTexts: string[] = [];
      const allOcrLines: Array<{ text: string; conf: number; unsure: boolean; page: number }> = [];
      let totalLines = 0;
      let totalUnsure = 0;
      let totalMs = 0;

      for (let i = 0; i < pages.length; i++) {
        const pagePrefix = pages.length > 1 ? `صفحه ${i + 1} از ${pages.length} — ` : '';
        callbacks?.onStage?.(`${pagePrefix}در حال تشخیص خطوط و خواندن متن فارسی...`);
        const { lines, ms } = await this.runPageOcr(pages[i], (stage, done, total) => {
          const stageLabel = stage === 'det' ? 'یافتن خطوط متن' : stage === 'rec' ? 'خواندن کلمات فارسی' : 'بررسی اعداد';
          const frac = total > 0 ? done / total : 0;
          callbacks?.onStage?.(`${pagePrefix}${stageLabel}...`);
          callbacks?.onProgress?.((i + frac) / pages.length);
        });

        const validLines = lines
          .map((l) => ({ text: l.text.trim(), conf: l.conf, unsure: !!l.unsure, page: i + 1 }))
          .filter((l) => l.text.length > 0);
        allOcrLines.push(...validLines);
        const cleanLines = validLines.map((l) => l.text);
        totalLines += cleanLines.length;
        totalUnsure += validLines.filter((l) => l.unsure).length;
        totalMs += ms;

        if (cleanLines.length) {
          pageTexts.push(
            pages.length > 1 ? `— صفحه ${i + 1} —\n${cleanLines.join('\n')}` : cleanLines.join('\n')
          );
        }
        callbacks?.onProgress?.((i + 1) / pages.length);
      }

      return {
        text: pageTexts.join('\n\n').trim(),
        lines: allOcrLines,
        pageCount: pages.length,
        lineCount: totalLines,
        unsureLines: totalUnsure,
        ms: totalMs,
      };
    } finally {
      this.downloadListener = null;
    }
  }

  public async isOcrCached(): Promise<boolean> {
    if (
      typeof window !== 'undefined' &&
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
    ) {
      return true;
    }
    if (typeof caches === 'undefined') return false;
    try {
      const cache = await caches.open(OCR_CACHE_NAME);
      const keys = await cache.keys();
      const urls = keys.map((r) => r.url);
      return urls.some((u) => u.includes('rec.onnx')) && urls.some((u) => u.includes('inference.onnx'));
    } catch {
      return false;
    }
  }

  public async clearOcrCache(): Promise<void> {
    if (typeof caches !== 'undefined') {
      await caches.delete(OCR_CACHE_NAME);
    }
  }
}

export const khatkhanEngine = new KhatkhanEngine();
