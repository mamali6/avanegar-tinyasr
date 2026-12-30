// Smart file download helper that uses native Android Downloads bridge inside Capacitor APK,
// and standard blob download on Web/PWA.

interface AndroidBridge {
  saveFile?: (base64: string, filename: string, mime: string) => boolean;
  speak?: (text: string, lang: string, rate: number) => boolean;
  stopSpeak?: () => void;
  printHtml?: (html: string, jobName: string) => boolean;
  consumePendingShare?: () => string;
  startBgRecording?: () => boolean;
  stopBgRecording?: () => void;
  scheduleReminder?: (title: string, body: string, triggerAtMs: number) => boolean;
}

export function getAndroidBridge(): AndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { AvanegarAndroid?: AndroidBridge }).AvanegarAndroid;
  return b || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('خطا در خواندن فایل'));
    reader.readAsDataURL(blob);
  });
}

export async function downloadBlobSmart(blob: Blob, filename: string): Promise<boolean> {
  const bridge = getAndroidBridge();
  // On native Android APK, save directly to public Downloads/Avanegar via Java bridge (for files up to ~40 MB)
  if (bridge?.saveFile && blob.size <= 45 * 1024 * 1024) {
    try {
      const b64 = await blobToBase64(blob);
      const ok = bridge.saveFile(b64, filename, blob.type || 'application/octet-stream');
      if (ok) return true;
    } catch {
      // Fall back to Web Share / anchor download
    }
  }

  // Fallback for large mobile blobs via Web Share API if supported on Android WebView
  const isCapacitor = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
  if (isCapacitor && navigator.share && navigator.canShare) {
    try {
      const f = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: filename });
        return true;
      }
    } catch {
      // continue to anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  return true;
}

export function downloadTextSmart(content: string, filename: string, mime: string): Promise<boolean> {
  return downloadBlobSmart(new Blob([content], { type: mime }), filename);
}
