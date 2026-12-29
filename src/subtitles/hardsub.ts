// 100% Client-Side Offline Hardsub Video Burner (Canvas + AudioContext + MediaRecorder)
// Works on Desktop, Mobile Browser, AND Capacitor Android WebView with zero external server or FFmpeg binary.

import type { SubtitleCue } from './srt';

export type HardsubStyle = 'box' | 'cinema' | 'reels';
export type HardsubPosition = 'bottom' | 'middle' | 'top';
export type HardsubSize = 'sm' | 'md' | 'lg';

export interface HardsubOptions {
  style: HardsubStyle;
  position: HardsubPosition;
  size: HardsubSize;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

function pickRecorderMime(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const rawLines = text.split('\n');
  const out: string[] = [];
  for (const raw of rawLines) {
    const words = raw.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${cur} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        cur = candidate;
      } else {
        out.push(cur);
        cur = words[i];
      }
    }
    out.push(cur);
  }
  return out;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawSubtitleFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cueText: string,
  opts: HardsubOptions
) {
  const scaleFactor = opts.size === 'sm' ? 0.036 : opts.size === 'lg' ? 0.056 : 0.045;
  const fontSize = Math.max(18, Math.min(68, Math.round(Math.min(w, h) * scaleFactor)));
  const lineHeight = Math.round(fontSize * 1.42);
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.35);

  ctx.save();
  ctx.font = `700 ${fontSize}px Vazirmatn, Tahoma, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = /[\u0600-\u06FF]/.test(cueText) ? 'rtl' : 'ltr';

  const maxWidth = w * 0.86;
  const lines = wrapLines(ctx, cueText, maxWidth);
  if (!lines.length) {
    ctx.restore();
    return;
  }

  const blockH = lines.length * lineHeight + padY * 2;
  let startY: number;
  if (opts.position === 'top') {
    startY = Math.round(h * 0.08);
  } else if (opts.position === 'middle') {
    startY = Math.round((h - blockH) / 2);
  } else {
    startY = Math.round(h - blockH - h * 0.065);
  }

  if (opts.style === 'box') {
    const widest = Math.min(maxWidth, Math.max(...lines.map((l) => ctx.measureText(l).width)));
    const boxW = widest + padX * 2;
    const boxX = (w - boxW) / 2;
    ctx.fillStyle = 'rgba(9, 13, 24, 0.78)';
    drawRoundedRect(ctx, boxX, startY, boxW, blockH, Math.round(fontSize * 0.32));
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    lines.forEach((line, idx) => {
      const y = startY + padY + lineHeight * (idx + 0.5);
      ctx.fillText(line, w / 2, y);
    });
  } else if (opts.style === 'cinema') {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.14));
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fde047';
    lines.forEach((line, idx) => {
      const y = startY + padY + lineHeight * (idx + 0.5);
      ctx.strokeText(line, w / 2, y);
      ctx.fillText(line, w / 2, y);
    });
  } else {
    // 'reels' modern style: vibrant pill behind each line
    lines.forEach((line, idx) => {
      const tw = ctx.measureText(line).width;
      const pillW = tw + padX * 1.7;
      const pillH = lineHeight * 0.94;
      const yCenter = startY + padY + lineHeight * (idx + 0.5);
      const pillX = (w - pillW) / 2;
      const pillY = yCenter - pillH / 2;

      ctx.fillStyle = idx === 0 ? 'rgba(37, 99, 235, 0.92)' : 'rgba(15, 23, 42, 0.88)';
      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, Math.round(fontSize * 0.28));
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.fillText(line, w / 2, yCenter);
    });
  }

  ctx.restore();
}

export async function burnSubtitlesToVideo(
  videoBlob: Blob,
  cues: SubtitleCue[],
  options: HardsubOptions
): Promise<{ blob: Blob; ext: string }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('مرورگر این دستگاه از ضبط ویدیو (MediaRecorder) پشتیبانی نمی‌کند.');
  }

  const videoUrl = URL.createObjectURL(videoBlob);
  const video = document.createElement('video');
  video.src = videoUrl;
  video.playsInline = true;
  video.muted = false;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';

  let audioCtx: AudioContext | null = null;
  let rafId = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('ویدیو برای چسباندن زیرنویس قابل بارگذاری نیست.'));
    });

    // Clamp max dimension to 1280px so mobile RAM stays smooth
    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const scale = Math.min(1, 1280 / Math.max(srcW, srcH));
    const width = Math.max(2, Math.round((srcW * scale) / 2) * 2);
    const height = Math.max(2, Math.round((srcH * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('عدم دسترسی به Canvas 2D');

    // Ensure Vazirmatn font is ready before rendering frames
    if (document.fonts?.ready) {
      await document.fonts.ready.catch(() => {});
    }

    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Route video audio into MediaRecorder without playing loud audio on speaker
    try {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaElementSource(video);
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(dest);
      // Do NOT connect to audioCtx.destination so rendering is silent!
      for (const t of dest.stream.getAudioTracks()) {
        tracks.push(t);
      }
      if (audioCtx.state === 'suspended') await audioCtx.resume();
    } catch {
      // Video may have no audio track; continue video-only
    }

    const combinedStream = new MediaStream(tracks);
    const { mimeType, ext } = pickRecorderMime();
    const recorder = new MediaRecorder(
      combinedStream,
      mimeType ? { mimeType, videoBitsPerSecond: 3_500_000 } : { videoBitsPerSecond: 3_500_000 }
    );

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      recorder.onerror = (ev: any) => reject(new Error(ev?.error?.message || 'خطا در کدگذاری ویدیو'));
    });

    const onAbort = () => {
      video.pause();
      if (recorder.state !== 'inactive') recorder.stop();
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;

    const renderLoop = () => {
      if (video.paused || video.ended || options.signal?.aborted) return;
      ctx.drawImage(video, 0, 0, width, height);
      const t = video.currentTime;
      const cue = cues.find((c) => t >= c.start - 0.04 && t <= c.end + 0.06);
      if (cue) {
        drawSubtitleFrame(ctx, width, height, cue.text, options);
      }
      options.onProgress?.(Math.min(0.99, t / duration));
      rafId = requestAnimationFrame(renderLoop);
    };

    recorder.start(250);
    video.currentTime = 0;
    await video.play();
    renderLoop();

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
      if (options.signal?.aborted) resolve();
      options.signal?.addEventListener('abort', () => resolve(), { once: true });
    });

    cancelAnimationFrame(rafId);

    // Draw final frame cleanly before stopping
    if (!options.signal?.aborted) {
      ctx.drawImage(video, 0, 0, width, height);
      options.onProgress?.(1);
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const outBlob = await donePromise;
    if (options.signal?.aborted) {
      throw new Error('عملیات ساخت ویدیو لغو شد.');
    }
    return { blob: outBlob, ext };
  } finally {
    cancelAnimationFrame(rafId);
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(videoUrl);
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
  }
}
