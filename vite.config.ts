import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    // PDF.jsはブラウザでもNodeでもlegacy buildを使う。通常版は最新ブラウザのAPI
    // （Map.prototype.getOrInsertComputed など）を前提にしており、更新の遅れたiPadOSのSafariでは
    // ページが描画されない。legacy buildはそれらをpolyfillで補う。
    alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
  },
});
