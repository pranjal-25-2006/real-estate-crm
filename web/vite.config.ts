import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `--mode demo` swaps the HTTP client for the same API running inside the browser.
export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '#backend': fileURLToPath(
        new URL(
          mode === 'demo' ? './src/backend.demo.ts' : './src/backend.http.ts',
          import.meta.url,
        ),
      ),
    },
  },
  build: { outDir: mode === 'demo' ? '../dist-demo' : '../dist', emptyOutDir: true },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
}));
