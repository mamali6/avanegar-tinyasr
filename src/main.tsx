import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const isNativeApp = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

// Register Offline-First PWA Service Worker only on Web (native Capacitor APK serves all assets locally offline)
if (!isNativeApp && window.isSecureContext && 'serviceWorker' in navigator) {
  const hadIsolation = self.crossOriginIsolated;
  navigator.serviceWorker
    .register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      navigator.storage?.persist?.().catch(() => {});
      if (!hadIsolation && !self.crossOriginIsolated) {
        let tried = false;
        try {
          tried = sessionStorage.getItem('tinyasr.coi') === '1';
          sessionStorage.setItem('tinyasr.coi', '1');
        } catch {
          // ignore
        }
        if (!tried) location.reload();
      }
    })
    .catch((err) => console.warn('sw.js registration skipped:', err));
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
