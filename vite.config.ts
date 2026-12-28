import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    proxy: {
      '/models': {
        target: 'https://dkaraush.github.io/tinyasr',
        changeOrigin: true,
      },
      '/ocr-models': {
        target: 'https://huggingface.co',
        changeOrigin: true,
        followRedirects: true,
        rewrite: (p) => p.replace(/^\/ocr-models/, '/RezaRoustaei/khatkhan/resolve/main'),
      },
    },
  },
  preview: {
    port: 4173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    proxy: {
      '/models': {
        target: 'https://dkaraush.github.io/tinyasr',
        changeOrigin: true,
      },
      '/ocr-models': {
        target: 'https://huggingface.co',
        changeOrigin: true,
        followRedirects: true,
        rewrite: (p) => p.replace(/^\/ocr-models/, '/RezaRoustaei/khatkhan/resolve/main'),
      },
    },
  },
});
