import { Reader, type KhatkhanImage, type KhatkhanLine } from './khatkhan/khatkhan.js';

const OCR_CACHE_NAME = 'khatkhan-models-v1';
const OCR_PRIMARY_BASE = '/ocr-models/';
const OCR_FALLBACK_BASE = 'https://huggingface.co/RezaRoustaei/khatkhan/resolve/main/';

const MODEL_FILES = [
  { key: 'det', path: 'det/inference.onnx', bytes: 9_880_512, required: true },
  { key: 'rec', path: 'rec.onnx', bytes: 7_999_915, required: true },
  { key: 'numbers', path: 'numbers.onnx', bytes: 1_587_413, required: false },
  { key: 'words', path: 'words.tsv.gz', bytes: 1_007_517, required: true },
  { key: 'lexicon', path: 'lexicon.txt.gz', bytes: 586_167, required: true },
  { key: 'nastaliq', path: 'nastaliq.onnx', bytes: 49_617, required: false },
  { key: 'dict', path: 'rec.dict.txt', bytes: 2_376, required: true },
] as const;

const TOTAL_BYTES = MODEL_FILES.reduce((s, f) => s + f.bytes, 0);

const DET_PP = {
  thresh: 0.2,
  boxThresh: 0.45,
  unclipRatio: 1.4,
};

const decoder = new TextDecoder();

async function gunzipText(bytes: Uint8Array): Promise<string> {
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  return decoder.decode(bytes);
}

async function fetchModelCached(
  path: string,
  expectedBytes: number,
  onChunk: (delta: number) => void
): Promise<Uint8Array> {
  const primaryUrl = new URL(`${OCR_PRIMARY_BASE}${path}`, self.location.origin).href;
  const fallbackUrl = `${OCR_FALLBACK_BASE}${path}`;

  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(OCR_CACHE_NAME);
      const cached = (await cache.match(primaryUrl)) || (await cache.match(fallbackUrl));
      if (cached && cached.ok) {
        const buf = new Uint8Array(await cached.arrayBuffer());
        onChunk(buf.byteLength || expectedBytes);
        return buf;
      }
    } catch {
      cache = null;
    }
  }

  let res: Response;
  try {
    res = await fetch(primaryUrl, { mode: 'cors' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      res = await fetch(fallbackUrl, { mode: 'cors' });
    }
  } catch {
    res = await fetch(fallbackUrl, { mode: 'cors' });
  }

  if (!res.ok) {
    throw new Error(`خطا در دانلود مدل خط‌خوان (${path}: ${res.status})`);
  }

  let bytes: Uint8Array;
  if (!res.body) {
    bytes = new Uint8Array(await res.arrayBuffer());
    onChunk(bytes.byteLength);
  } else {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      onChunk(value.length);
    }
    bytes = new Uint8Array(got);
    let offset = 0;
    for (const p of parts) {
      bytes.set(p, offset);
      offset += p.length;
    }
  }

  if (cache) {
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

    let loadedBytes = 0;
    const files: Record<string, Uint8Array | null> = {};

    await Promise.all(
      MODEL_FILES.map(async (mf) => {
        try {
          files[mf.key] = await fetchModelCached(mf.path, mf.bytes, (delta) => {
            loadedBytes += delta;
            postMessage({
              type: 'download',
              loaded: Math.min(loadedBytes, TOTAL_BYTES),
              total: TOTAL_BYTES,
              phase: 'downloading',
            });
          });
        } catch (err) {
          if (mf.required) throw err;
          files[mf.key] = null;
        }
      })
    );

    postMessage({ type: 'download', loaded: TOTAL_BYTES, total: TOTAL_BYTES, phase: 'loading' });

    const [lexiconText, wordsText] = await Promise.all([
      gunzipText(files.lexicon!),
      gunzipText(files.words!),
    ]);

    const reader = await Reader.create({
      ort,
      bidi: bidiFactory(),
      det: files.det!,
      rec: files.rec!,
      dict: decoder.decode(files.dict!),
      lexicon: lexiconText,
      words: wordsText,
      detPP: DET_PP,
      numbers: files.numbers,
      finder: files.nastaliq,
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
