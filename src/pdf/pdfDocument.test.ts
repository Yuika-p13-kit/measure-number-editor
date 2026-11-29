import { beforeAll, expect, test } from 'vitest';
import '../../test/pdfjsNode.ts'; // Node用のworker設定
import { makeFixturePdf, makeOwnerPasswordOnlyPdf, makePasswordProtectedPdf, MIXED_PAGES } from '../../test/fixtures/makeFixtures.ts';
import { exportPdf } from './exportPdf.ts';
import { EncryptedPdfError, loadPdfBytes, PdfLoadError } from './pdfDocument.ts';

let source: Uint8Array;

beforeAll(async () => {
  source = await makeFixturePdf(MIXED_PAGES);
});

test('exportBytes はPDF.js読み込み後も元と同じ内容で使える', async () => {
  const original = source.slice();
  const loaded = await loadPdfBytes(source, 'score.pdf');
  expect(loaded.fileName).toBe('score.pdf');
  expect(loaded.pdfjs.numPages).toBe(4);
  expect(loaded.exportBytes).toEqual(original);
  expect(loaded.exportBytes.buffer).not.toBe(source.buffer);
  await expect(exportPdf(loaded.exportBytes, [])).resolves.toBeInstanceOf(Uint8Array);
});

test('PDFでないバイト列は PdfLoadError（メッセージ「PDFを読み込めませんでした」）', async () => {
  const err = await loadPdfBytes(new TextEncoder().encode('hello, not a pdf'), 'a.txt').catch((e: unknown) => e);
  expect(err).toBeInstanceOf(PdfLoadError);
  expect((err as Error).message).toBe('PDFを読み込めませんでした');
  expect((err as Error).cause).toBeDefined();
});

test('パスワード付きPDFは PdfLoadError', async () => {
  await expect(loadPdfBytes(await makePasswordProtectedPdf(), 'locked.pdf')).rejects.toBeInstanceOf(PdfLoadError);
});

test('編集制限付き（暗号化）PDFは EncryptedPdfError（書き込めない理由を示す）', async () => {
  const err = await loadPdfBytes(await makeOwnerPasswordOnlyPdf(), 'restricted.pdf').catch((e: unknown) => e);
  expect(err).toBeInstanceOf(EncryptedPdfError);
  expect(err).toBeInstanceOf(PdfLoadError);
  expect((err as Error).message).toBe('このPDFは暗号化（編集制限付き）されているため、番号を書き込めません');
});
