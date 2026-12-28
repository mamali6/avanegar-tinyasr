import type { DownloadProgress, TranscriptWord } from '../types';
import { MODEL_BASE_URL, MODEL_BY_LANG, MODEL_CACHE_NAME, MODEL_FALLBACK_BASE_URL, MODELS, resolveModelCode } from './models';
import { HELPER_SRC, LID_SRC, MIC_WORKLET_SRC, THREADS_SRC, WORKER_SRC } from './workerSources';

export function wordsToText(words: TranscriptWord[]): string {
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.text === '\n' || w.text === '\n\n') {
      out += w.text;
      continue;
    }
    const prev = i > 0 ? words[i - 1] : null;
    const prevWasBreak = !prev || prev.text === '\n' || prev.text === '\n\n';
    out += (!prevWasBreak && !w.join ? ' ' : '') + w.text;
  }
  return out.trim();
}

export function encodeWav(chunks: Float32Array[]): Blob {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const b = new DataView(new ArrayBuffer(44 + 2 * n));
  const writeStr = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  b.setUint32(4, 36 + 2 * n, true);
  writeStr(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true);
  b.setUint32(28, 32000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  writeStr(36, 'data');
  b.setUint32(40, 2 * n, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      b.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 32767, true);
      o += 2;
    }
  }
  return new Blob([b], { type: 'audio/wav' });
}

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function isNativeCapacitor(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
  );
}

async function fetchWithCache(
  fileName: string,
  expectedBytes: number,
  onProgress?: (loaded: number, total: number) => void
): Promise<ArrayBuffer> {
  const primaryUrl = `${MODEL_BASE_URL}${fileName}`;
  const fallbackUrl = `${MODEL_FALLBACK_BASE_URL}${fileName}`;
  const native = isNativeCapacitor();
  const cacheAvailable = typeof caches !== 'undefined';
  let cache: Cache | null = null;
  if (cacheAvailable) {
    try {
      cache = await caches.open(MODEL_CACHE_NAME);
      const cached = (await cache.match(primaryUrl)) || (await cache.match(fallbackUrl));
      if (cached && cached.ok) {
        const buf = await cached.arrayBuffer();
        onProgress?.(buf.byteLength, buf.byteLength);
        return buf;
      }
    } catch {
      cache = null;
    }
  }

  let res: Response;
  let servedLocally = false;
  try {
    res = await fetch(primaryUrl, { mode: 'cors' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      res = await fetch(fallbackUrl, { mode: 'cors' });
    } else if (native) {
      servedLocally = true;
    }
  } catch {
    res = await fetch(fallbackUrl, { mode: 'cors' });
  }
  if (!res.ok) throw new Error(`خطا در دانلود ${fileName} (${res.status})`);

  const total = Number(res.headers.get('content-length')) || expectedBytes;
  if (!res.body) {
    const buf = await res.arrayBuffer();
    onProgress?.(buf.byteLength, total);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  onProgress?.(0, total);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress?.(got, total);
  }
  const blob = new Blob(chunks);
  const buf = await blob.arrayBuffer();
  // Don't duplicate APK-bundled models into WebView Cache Storage
  if (cache && !servedLocally) {
    try {
      await cache.put(
        primaryUrl,
        new Response(buf.slice(0), {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
        })
      );
    } catch {
      // Ignore quota errors
    }
  }
  return buf;
}

function speechOnly(a: Float32Array): Float32Array {
  const hop = 480;
  const nf = Math.floor(a.length / hop);
  if (!nf) return a.subarray(0, 0);
  const db = new Float32Array(nf);
  for (let f = 0; f < nf; f++) {
    let e = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) e += a[i] * a[i];
    db[f] = 10 * Math.log10(e / hop + 1e-12);
  }
  const sorted = [...db].sort((x, y) => x - y);
  const floor = sorted[Math.floor(nf * 0.1)];
  const thr = Math.max(floor + 12, -55);
  const pad = Math.round(0.2 / 0.03);
  const keep = new Uint8Array(nf);
  for (let f = 0; f < nf; f++) {
    if (db[f] > thr) {
      for (let g = Math.max(0, f - pad); g <= Math.min(nf - 1, f + pad); g++) keep[g] = 1;
    }
  }
  let count = 0;
  for (let f = 0; f < nf; f++) if (keep[f]) count++;
  const out = new Float32Array(count * hop);
  let o = 0;
  for (let f = 0; f < nf; f++) {
    if (keep[f]) {
      out.set(a.subarray(f * hop, (f + 1) * hop), o);
      o += hop;
    }
  }
  return out;
}

export interface LiveTranscriptUpdate {
  committed: TranscriptWord[];
  open: TranscriptWord[];
  tail: TranscriptWord[];
  text: string;
}

export interface FileTranscriptionResult {
  text: string;
  words: TranscriptWord[];
  durationSec: number;
  rtf: number;
  language: string;
}

export interface LiveRecordingResult {
  text: string;
  words: TranscriptWord[];
  durationSec: number;
  language: string;
  audioBlob: Blob;
}

class TinyASREngine {
  private worker: Worker | null = null;
  private lidWorker: Worker | null = null;
  private lidLangs: string[] | null = null;
  private lidSeq = 0;
  private lidWait = new Map<number, (probs: Float32Array | null) => void>();

  private readyPromise: Promise<{ threads: number }> | null = null;
  private readyResolve: ((v: { threads: number }) => void) | null = null;
  private readyReject: ((e: Error) => void) | null = null;

  private loadedModels = new Set<string>();
  private loadingModels = new Map<string, { promise: Promise<void>; resolve: () => void; reject: (e: Error) => void }>();

  // Active file job
  private jobSeq = 0;
  private activeFileJob: {
    id: number;
    words: TranscriptWord[];
    onProgress?: (p: number, partialText: string) => void;
    resolve: (res: { words: TranscriptWord[]; rtf: number; lang: string }) => void;
    reject: (err: Error) => void;
  } | null = null;

  // Active live recording
  private recording: {
    stream: MediaStream;
    ctx: AudioContext;
    chunks: Float32Array[];
    committed: TranscriptWord[];
    open: TranscriptWord[];
    tail: TranscriptWord[];
    lang: string;
    onUpdate: (u: LiveTranscriptUpdate) => void;
    onLevel: (rms: number) => void;
    stopResolve?: () => void;
  } | null = null;

  public threads = 1;
  public isReady = false;

  private createInlineWorker(code: string): Worker {
    const src = URL.createObjectURL(new Blob([THREADS_SRC, code], { type: 'text/javascript' }));
    const w = new Worker(src);
    const release = () => URL.revokeObjectURL(src);
    w.addEventListener('message', release, { once: true });
    w.addEventListener('error', release, { once: true });
    return w;
  }

  private async pickWasm(baseName: string): Promise<ArrayBuffer> {
    const getBin = async (path: string) => {
      const r = await fetch(path);
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.arrayBuffer();
    };
    try {
      const relaxed = await getBin(`/wasm/${baseName}-relaxed.wasm`);
      if (WebAssembly.validate(relaxed)) return relaxed;
    } catch {
      // Fallback to standard SIMD build
    }
    return getBin(`/wasm/${baseName}.wasm`);
  }

  public init(onStatus?: (msg: string) => void): Promise<{ threads: number }> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });

    (async () => {
      try {
        onStatus?.('در حال بارگذاری موتور WebAssembly...');
        const threads =
          self.crossOriginIsolated && typeof SharedArrayBuffer === 'function'
            ? Math.min(4, navigator.hardwareConcurrency || 1)
            : 1;

        const [wasm, vadGz, paraGz, mt] = await Promise.all([
          this.pickWasm('tinyasr'),
          fetchWithCache('silero_vad.onnx.gz', 1_940_000),
          fetchWithCache('tinypar.tpar.gz', 715_000).catch(() => null),
          threads > 1 ? this.pickWasm('tinyasr-mt').catch(() => null) : Promise.resolve(null),
        ]);

        const [vad, para] = await Promise.all([gunzip(vadGz), paraGz ? gunzip(paraGz) : Promise.resolve(null)]);

        // Boot language ID worker in background (optional, for auto-detect)
        this.bootLid(wasm.slice(0), mt ? mt.slice(0) : null, threads).catch((err) => {
          console.warn('tinylid init skipped:', err);
        });

        this.worker = this.createInlineWorker(WORKER_SRC);
        this.worker.onmessage = (ev) => this.handleWorkerMessage(ev.data);
        this.worker.onerror = (ev) => {
          const err = new Error(ev.message || 'خطای داخلی WebAssembly');
          this.readyReject?.(err);
        };

        const transfers: Transferable[] = [wasm, vad];
        if (para) transfers.push(para);
        if (mt) transfers.push(mt);
        this.worker.postMessage({ type: 'init', wasm, vad, para, mt, threads, helper: HELPER_SRC }, transfers);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.readyReject?.(error);
        this.readyPromise = null;
      }
    })();

    return this.readyPromise;
  }

  private async bootLid(wasm: ArrayBuffer, mt: ArrayBuffer | null, threads: number): Promise<void> {
    const lidGz = await fetchWithCache('tinylid.bin.gz', 3_880_000);
    const model = await gunzip(lidGz);
    this.lidWorker = this.createInlineWorker(LID_SRC);
    this.lidWorker.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'ready') {
        this.lidLangs = m.langs;
      } else if (m.type === 'probs') {
        const fn = this.lidWait.get(m.id);
        this.lidWait.delete(m.id);
        fn?.(m.probs);
      } else if (m.type === 'error' && m.id) {
        const fn = this.lidWait.get(m.id);
        this.lidWait.delete(m.id);
        fn?.(null);
      }
    };
    const transfers: Transferable[] = [wasm, model];
    if (mt) transfers.push(mt);
    this.lidWorker.postMessage({ type: 'init', wasm, model, mt, threads, helper: HELPER_SRC }, transfers);
  }

  private handleWorkerMessage(m: any) {
    if (m.type === 'ready') {
      this.isReady = true;
      this.threads = m.threads || 1;
      this.readyResolve?.({ threads: this.threads });
    } else if (m.type === 'loaded') {
      this.loadedModels.add(m.file);
      const pending = this.loadingModels.get(m.file);
      this.loadingModels.delete(m.file);
      pending?.resolve();
    } else if (m.type === 'events' && this.recording) {
      for (const e of m.ev) {
        if (e.type === 'commit') {
          this.recording.committed.push(...e.words);
          this.recording.open = [];
          this.recording.tail = [];
        } else if (e.type === 'replace') {
          this.recording.committed = [...e.words];
          this.recording.open = [];
          this.recording.tail = [];
        } else if (e.type === 'partial') {
          this.recording.open = e.open || [];
          this.recording.tail = e.tail || [];
        }
      }
      const allWords = [...this.recording.committed, ...this.recording.open, ...this.recording.tail];
      this.recording.onUpdate({
        committed: [...this.recording.committed],
        open: [...this.recording.open],
        tail: [...this.recording.tail],
        text: wordsToText(allWords),
      });
    } else if (m.type === 'stopped' && this.recording) {
      this.recording.stopResolve?.();
    } else if (m.type === 'file_commit' && this.activeFileJob && m.jobId === this.activeFileJob.id) {
      this.activeFileJob.words.push(...m.words);
    } else if (m.type === 'file_progress' && this.activeFileJob && m.jobId === this.activeFileJob.id) {
      this.activeFileJob.onProgress?.(m.done, wordsToText(this.activeFileJob.words));
    } else if (m.type === 'file_done' && this.activeFileJob && m.jobId === this.activeFileJob.id) {
      const job = this.activeFileJob;
      this.activeFileJob = null;
      job.resolve({ words: job.words, rtf: m.rtf, lang: m.lang });
    } else if (m.type === 'error') {
      const err = new Error(m.text || 'خطا در پردازش صوت');
      if (this.activeFileJob && (!m.jobId || m.jobId === this.activeFileJob.id)) {
        const job = this.activeFileJob;
        this.activeFileJob = null;
        job.reject(err);
      } else {
        for (const [, p] of this.loadingModels) p.reject(err);
        this.loadingModels.clear();
      }
    }
  }

  public async ensureModel(file: string, onProgress?: (p: DownloadProgress) => void): Promise<void> {
    await this.init();
    if (this.loadedModels.has(file)) return;
    const existing = this.loadingModels.get(file);
    if (existing) return existing.promise;

    const spec = MODELS.find((m) => m.file === file);
    const modelName = spec ? spec.nameFa : file;
    const expectedBytes = (spec?.mb || 35) * 1e6;

    let resolve!: () => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    this.loadingModels.set(file, { promise, resolve, reject });

    try {
      const gzBuf = await fetchWithCache(`${file}.gz`, expectedBytes, (loaded, total) => {
        onProgress?.({ file, modelName, loaded, total, phase: 'downloading' });
      });
      onProgress?.({ file, modelName, loaded: gzBuf.byteLength, total: gzBuf.byteLength, phase: 'loading' });
      const rawBuf = await gunzip(gzBuf);
      this.worker!.postMessage({ type: 'model', file, buf: rawBuf }, [rawBuf]);
    } catch (err) {
      this.loadingModels.delete(file);
      const error = err instanceof Error ? err : new Error(String(err));
      reject(error);
      throw error;
    }

    return promise;
  }

  public async detectLanguage(pcm16k: Float32Array): Promise<{ lang: string; prob: number } | null> {
    if (!this.lidWorker || !this.lidLangs) return null;
    const sp = speechOnly(pcm16k);
    if (sp.length < 8000) return null;
    const slice = sp.slice(0, Math.min(sp.length, 30 * 16000));
    const id = ++this.lidSeq;
    const probs = await new Promise<Float32Array | null>((resolve) => {
      this.lidWait.set(id, resolve);
      this.lidWorker!.postMessage({ type: 'predict', id, x: slice }, [slice.buffer]);
    });
    if (!probs) return null;
    let bestIdx = 0;
    for (let i = 1; i < probs.length; i++) {
      if (probs[i] > probs[bestIdx]) bestIdx = i;
    }
    const lang = this.lidLangs[bestIdx];
    const prob = probs[bestIdx];
    if (!lang || lang === 'other' || !(lang in MODEL_BY_LANG)) return null;
    return { lang, prob };
  }

  public async decodeAudioTo16k(file: File): Promise<{ pcm: Float32Array; durationSec: number }> {
    const tmp = new AudioContext();
    try {
      const arrayBuf = await file.arrayBuffer();
      const decoded = await tmp.decodeAudioData(arrayBuf);
      const targetLen = Math.max(1, Math.ceil(decoded.duration * 16000));
      const off = new OfflineAudioContext(1, targetLen, 16000);
      const src = off.createBufferSource();
      src.buffer = decoded;
      src.connect(off.destination);
      src.start();
      const rendered = await off.startRendering();
      const pcm = rendered.getChannelData(0).slice();
      return { pcm, durationSec: decoded.duration };
    } finally {
      await tmp.close().catch(() => {});
    }
  }

  public async transcribeFile(
    file: File,
    langSetting: string, // 'auto' or language code like 'fa', 'en', 'ar'
    callbacks?: {
      onStage?: (msg: string) => void;
      onDownload?: (p: DownloadProgress) => void;
      onProgress?: (ratio: number, partialText: string) => void;
    }
  ): Promise<FileTranscriptionResult> {
    await this.init(callbacks?.onStage);

    callbacks?.onStage?.(`در حال رمزگشایی فایل ${file.name}...`);
    const { pcm, durationSec } = await this.decodeAudioTo16k(file);

    let chosenLang = langSetting === 'auto' ? 'fa' : langSetting;
    if (langSetting === 'auto') {
      callbacks?.onStage?.('در حال تشخیص خودکار زبان...');
      const detected = await this.detectLanguage(pcm);
      if (detected && detected.prob >= 0.35) {
        chosenLang = detected.lang;
      }
    }

    const modelFile = MODEL_BY_LANG[chosenLang] || 'fa.tzf';
    const modelCode = resolveModelCode(modelFile, chosenLang);

    await this.ensureModel(modelFile, callbacks?.onDownload);

    callbacks?.onStage?.('در حال تبدیل صدا به متن روی دستگاه...');
    const jobId = ++this.jobSeq;
    const result = await new Promise<{ words: TranscriptWord[]; rtf: number; lang: string }>((resolve, reject) => {
      this.activeFileJob = {
        id: jobId,
        words: [],
        onProgress: callbacks?.onProgress,
        resolve,
        reject,
      };
      this.worker!.postMessage({ type: 'file', jobId, file: modelFile, lang: modelCode, x: pcm }, [pcm.buffer]);
    });

    return {
      text: wordsToText(result.words),
      words: result.words,
      durationSec,
      rtf: result.rtf,
      language: result.lang || modelCode,
    };
  }

  private async openMicStream(raw: boolean, onChunk: (x: Float32Array) => void): Promise<{ stream: MediaStream; ctx: AudioContext }> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: raw ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true,
    });
    const ctx = new AudioContext();
    const workletUrl = URL.createObjectURL(new Blob([MIC_WORKLET_SRC], { type: 'text/javascript' }));
    try {
      await ctx.audioWorklet.addModule(workletUrl);
    } finally {
      URL.revokeObjectURL(workletUrl);
    }
    const src = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'tinyasr-mic');
    node.port.onmessage = (ev) => onChunk(ev.data as Float32Array);
    src.connect(node);
    if (ctx.state === 'suspended') await ctx.resume();
    return { stream, ctx };
  }

  public async startLiveRecording(
    langSetting: string,
    callbacks: {
      onDownload?: (p: DownloadProgress) => void;
      onUpdate: (u: LiveTranscriptUpdate) => void;
      onLevel: (rms: number) => void;
      onStatus?: (msg: string) => void;
    }
  ): Promise<void> {
    await this.init(callbacks.onStatus);
    const chosenLang = langSetting === 'auto' ? 'fa' : langSetting;
    const modelFile = MODEL_BY_LANG[chosenLang] || 'fa.tzf';
    const modelCode = resolveModelCode(modelFile, chosenLang);

    await this.ensureModel(modelFile, callbacks.onDownload);

    let peak = 0;
    let heard = 0;
    let raw = true;

    const handleChunk = (x: Float32Array) => {
      if (!this.recording) return;
      let sumSq = 0;
      for (let i = 0; i < x.length; i++) {
        const v = x[i];
        sumSq += v * v;
        if (Math.abs(v) > peak) peak = Math.abs(v);
      }
      const rms = Math.sqrt(sumSq / Math.max(1, x.length));
      callbacks.onLevel(Math.min(1, rms * 6));

      heard += x.length;
      if (heard >= 2 * 16000 && peak < 0.001 && raw && this.recording) {
        raw = false;
        heard = 0;
        const old = this.recording;
        old.stream.getTracks().forEach((t) => t.stop());
        old.ctx.close().catch(() => {});
        this.openMicStream(false, handleChunk)
          .then((next) => {
            if (this.recording === old) {
              old.stream = next.stream;
              old.ctx = next.ctx;
            } else {
              next.stream.getTracks().forEach((t) => t.stop());
              next.ctx.close().catch(() => {});
            }
          })
          .catch(() => {});
      }

      this.recording.chunks.push(x.slice());
      this.worker!.postMessage({ type: 'audio', x }, [x.buffer]);
    };

    const { stream, ctx } = await this.openMicStream(true, handleChunk);

    this.recording = {
      stream,
      ctx,
      chunks: [],
      committed: [],
      open: [],
      tail: [],
      lang: modelCode,
      onUpdate: callbacks.onUpdate,
      onLevel: callbacks.onLevel,
    };

    this.worker!.postMessage({ type: 'start', file: modelFile, lang: modelCode });
  }

  public async stopLiveRecording(): Promise<LiveRecordingResult | null> {
    const rec = this.recording;
    if (!rec) return null;

    rec.stream.getTracks().forEach((t) => t.stop());
    rec.ctx.close().catch(() => {});

    await new Promise<void>((resolve) => {
      rec.stopResolve = resolve;
      this.worker!.postMessage({ type: 'stop' });
      setTimeout(resolve, 4000);
    });

    this.recording = null;

    const totalSamples = rec.chunks.reduce((a, c) => a + c.length, 0);
    const words = rec.committed.length > 0 ? rec.committed : [...rec.open, ...rec.tail];
    return {
      text: wordsToText(words),
      words,
      durationSec: totalSamples / 16000,
      language: rec.lang,
      audioBlob: encodeWav(rec.chunks),
    };
  }

  public async getCachedModels(): Promise<string[]> {
    const found = new Set<string>();
    if (isNativeCapacitor()) {
      try {
        const head = await fetch(`${MODEL_BASE_URL}fa.tzf.gz`, { method: 'HEAD' });
        const ct = head.headers.get('content-type') || '';
        if (head.ok && !ct.includes('text/html')) found.add('fa.tzf');
      } catch {
        // ignore
      }
    }
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(MODEL_CACHE_NAME);
        const keys = await cache.keys();
        for (const req of keys) {
          const name = req.url.split('/').pop() || '';
          if (name.endsWith('.tzf.gz')) found.add(name.replace(/\.gz$/, ''));
        }
      } catch {
        // ignore
      }
    }
    return [...found];
  }

  public async clearModelCache(): Promise<void> {
    if (typeof caches !== 'undefined') {
      await caches.delete(MODEL_CACHE_NAME);
    }
  }
}

export const tinyASREngine = new TinyASREngine();
