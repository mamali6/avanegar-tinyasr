import { Reader, type KhatkhanImage, type KhatkhanLine } from './khatkhan/khatkhan.js';

const OCR_CACHE_NAME = 'khatkhan-models-v2';
const OCR_PRIMARY_BASE = '/ocr-models/';
const OCR_FALLBACK_BASE = 'https://huggingface.co/RezaRoustaei/khatkhan/resolve/main/';

const MODEL_FILES = [
  { key: 'dict', path: 'rec.dict.txt', fallbackPath: 'rec.dict.txt', bytes: 2_376, required: true, gunzip: false },
  { key: 'nastaliq', path: 'nastaliq.onnx.gz', fallbackPath: 'nastaliq.onnx', bytes: 44_658, required: false, gunzip: true },
  { key: 'lexicon', path: 'lexicon.txt.gz', fallbackPath: 'lexicon.txt.gz', bytes: 586_167, required: true, gunzip: false },
  { key: 'words', path: 'words.tsv.gz', fallbackPath: 'words.tsv.gz', bytes: 1_007_517, required: true, gunzip: false },
  { key: 'numbers', path: 'numbers.onnx.gz', fallbackPath: 'numbers.onnx', bytes: 1_461_329, required: false, gunzip: true },
  { key: 'rec', path: 'rec.onnx.gz', fallbackPath: 'rec.onnx', bytes: 7_329_163, required: true, gunzip: true },
  { key: 'det', path: 'det/inference.onnx.gz', fallbackPath: 'det/inference.onnx', bytes: 7_526_026, required: true, gunzip: true },
] as const;

const TOTAL_BYTES = MODEL_FILES.reduce((s, f) => s + f.bytes, 0);

const DET_PP = {
  thresh: 0.2,
  boxThresh: 0.45,
  unclipRatio: 1.4,
};

const decoder = new TextDecoder();

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isGzip(bytes)) return bytes;
  const ab = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new Uint8Array(ab);
}

async function gunzipText(bytes: Uint8Array): Promise<string> {
  if (isGzip(bytes)) {
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  return decoder.decode(bytes);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function downloadWithRetry(
  url: string,
  onProgress: (loadedInFile: number) => void,
  maxAttempts = 3
): Promise<Uint8Array> {
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      onProgress(0);
      const res = await fetch(url, { mode: 'cors' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.includes('text/html')) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.body) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        onProgress(bytes.byteLength);
        return bytes;
      }
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        onProgress(got);
      }
      const out = new Uint8Array(got);
      let off = 0;
      for (const p of parts) {
        out.set(p, off);
        off += p.length;
      }
      return out;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await sleep(700 * attempt);
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchModelCached(
  mf: (typeof MODEL_FILES)[number],
  onFileProgress: (loadedInFile: number) => void
): Promise<Uint8Array> {
  const primaryUrl = new URL(`${OCR_PRIMARY_BASE}${mf.path}`, self.location.origin).href;
  const fallbackUrl = `${OCR_FALLBACK_BASE}${mf.fallbackPath}`;

  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(OCR_CACHE_NAME);
      const cached = (await cache.match(primaryUrl)) || (await cache.match(fallbackUrl));
      if (cached && cached.ok) {
        const buf = new Uint8Array(await cached.arrayBuffer());
        onFileProgress(mf.bytes);
        return buf;
      }
    } catch {
      cache = null;
    }
  }

  let bytes: Uint8Array;
  let servedFromLocalApk = false;
  try {
    bytes = await downloadWithRetry(primaryUrl, onFileProgress, 3);
    if (self.location.hostname === 'localhost' && self.location.protocol === 'https:') {
      servedFromLocalApk = true;
    }
  } catch {
    bytes = await downloadWithRetry(fallbackUrl, onFileProgress, 2);
  }

  if (cache && !servedFromLocalApk) {
    try {
      await cache.put(
        primaryUrl,
        new Response(bytes.slice(0), {
          headers: {
            'Content-Type': 'application/octet-stream',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
        })
      );
    } catch {
      // Ignore quota issues
    }
  }
  return bytes;
}

let readerPromise: Promise<Reader> | null = null;

async function ensureReader(): Promise<Reader> {
  if (readerPromise) return readerPromise;

  readerPromise = (async () => {
    postMessage({ type: 'download', loaded: 0, total: TOTAL_BYTES, phase: 'downloading' });

    const ortUrl = new URL('/ort/ort.wasm.min.mjs', self.location.origin).href;
    const bidiUrl = new URL('/ort/bidi.min.mjs', self.location.origin).href;

    const [ort, bidiMod] = await Promise.all([
      import(/* @vite-ignore */ ortUrl),
      import(/* @vite-ignore */ bidiUrl),
    ]);

    ort.env.wasm.wasmPaths = new URL('/ort/', self.location.origin).href;
    ort.env.wasm.numThreads =
      self.crossOriginIsolated && typeof SharedArrayBuffer === 'function'
        ? Math.min(4, navigator.hardwareConcurrency || 1)
        : 1;

    const bidiFactory = bidiMod.default || bidiMod;

    // Sequential download with per-file retry prevents mobile bandwidth contention and partial stalls
    let completedBytes = 0;
    const rawFiles: Record<string, Uint8Array | null> = {};

    for (const mf of MODEL_FILES) {
      try {
        rawFiles[mf.key] = await fetchModelCached(mf, (fileGot) => {
          const current = Math.min(TOTAL_BYTES, completedBytes + Math.min(fileGot, mf.bytes));
          postMessage({
            type: 'download',
            loaded: current,
            total: TOTAL_BYTES,
            phase: 'downloading',
          });
        });
      } catch (err) {
        if (mf.required) throw err;
        rawFiles[mf.key] = null;
      }
      completedBytes += mf.bytes;
      postMessage({
        type: 'download',
        loaded: Math.min(completedBytes, TOTAL_BYTES),
        total: TOTAL_BYTES,
        phase: 'downloading',
      });
    }

    postMessage({ type: 'download', loaded: TOTAL_BYTES, total: TOTAL_BYTES, phase: 'loading' });

    const [det, rec, numbers, finder, lexiconText, wordsText] = await Promise.all([
      gunzipBytes(rawFiles.det!),
      gunzipBytes(rawFiles.rec!),
      rawFiles.numbers ? gunzipBytes(rawFiles.numbers) : Promise.resolve(null),
      rawFiles.nastaliq ? gunzipBytes(rawFiles.nastaliq) : Promise.resolve(null),
      gunzipText(rawFiles.lexicon!),
      gunzipText(rawFiles.words!),
    ]);

    const reader = await Reader.create({
      ort,
      bidi: bidiFactory(),
      det,
      rec,
      dict: decoder.decode(rawFiles.dict!),
      lexicon: lexiconText,
      words: wordsText,
      detPP: DET_PP,
      numbers,
      finder,
      sessionOptions: { executionProviders: ['wasm'] },
    });

    return reader;
  })();

  readerPromise.catch(() => {
    readerPromise = null;
  });

  return readerPromise;
}

self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data;
  try {
    if (m.type === 'preload') {
      await ensureReader();
      postMessage({ type: 'ready', jobId: m.jobId });
    } else if (m.type === 'read') {
      const reader = await ensureReader();
      const t0 = performance.now();
      const img: KhatkhanImage = m.image;
      const rawLines: KhatkhanLine[] = await reader.readPage(img, (stage, done, total) => {
        postMessage({ type: 'progress', jobId: m.jobId, stage, done, total });
      });
      const lines = rawLines.map(({ box, text, conf, unsure, nastaliq }) => ({
        box,
        text,
        conf,
        unsure: !!unsure,
        nastaliq: !!nastaliq,
      }));
      postMessage({
        type: 'result',
        jobId: m.jobId,
        lines,
        ms: Math.round(performance.now() - t0),
      });
    }
  } catch (err) {
    postMessage({
      type: 'error',
      jobId: m?.jobId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
