import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: path.resolve(import.meta.dirname, '../..'),
  cacheDir: path.resolve(import.meta.dirname, '../../../../generated-artifacts/completion-vite'),
  optimizeDeps: { entries: ['tests/completion/harness.html'] },
  server: {
    host: '127.0.0.1', port: 5199, strictPort: true,
  },
});
