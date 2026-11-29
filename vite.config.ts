import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
    // Node上ではPDF.jsのlegacy buildを使う（アプリ本体のimportはそのまま）
    alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
  },
});
