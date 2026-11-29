import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { pdfjsAssets } from './build/pdfjsAssets.ts';

export default defineConfig({
  base: './',
  plugins: [react(), pdfjsAssets()],
  resolve: {
    // PDF.jsはブラウザでもNodeでもlegacy buildを使う。通常版は最新ブラウザのAPI
    // （Map.prototype.getOrInsertComputed など）を前提にしており、更新の遅れたiPadOSのSafariでは
    // ページが描画されない。legacy buildはそれらをpolyfillで補う。
    alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }],
  },
  test: {
    environment: 'node',
    setupFiles: ['test/setupPdfjs.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
  },
});
