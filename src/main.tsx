import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

// Always register Offline-First PWA Service Worker on secure contexts (localhost / HTTPS)
if (window.isSecureContext && 'serviceWorker' in navigator) {
  const hadIsolation = self.crossOriginIsolated;
  navigator.serviceWorker
    .register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      // Request persistent storage so mobile OS keeps the cached 35 MB Persian model
      navigator.storage?.persist?.().catch(() => {});
      // If host didn't send COOP/COEP headers natively, reload once so sw.js takes control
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
