import { beforeAll, expect, test } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import '../../test/pdfjsNode.ts'; // Node用のworker設定
import { makeCcittScanPdf, makeFixturePdf, makeOwnerPasswordOnlyPdf, makePasswordProtectedPdf, makeTruncatedPdf, MIXED_PAGES } from '../../test/fixtures/makeFixtures.ts';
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

test('CCITT圧縮の画像（スキャン譜）をデコードできる', async () => {
  // PDF.js 6 は CCITT / JBIG2 / JPEG2000 を wasm でデコードする。wasmUrl を渡さないと画像が null になり、ページが白紙になる。
  const loaded = await loadPdfBytes(await makeCcittScanPdf(), 'scan.pdf');
  const page = await loaded.pdfjs.getPage(1);
  const ops = await page.getOperatorList();
  const { OPS } = await import('pdfjs-dist');
  const at = ops.fnArray.indexOf(OPS.paintImageXObject);
  expect(at).toBeGreaterThanOrEqual(0);
  const image = await new Promise<{ width: number; height: number } | null>((resolve) =>
    page.objs.get(ops.argsArray[at][0] as string, resolve),
  );
  expect(image).not.toBeNull();
  expect(image).toMatchObject({ width: 64, height: 64 });
  await loaded.destroy();
});

test('途中で切れたPDF（半分で切れたもの）は PdfLoadError で断る', async () => {
  await expect(loadPdfBytes(makeTruncatedPdf(source, 'half'), 'cut.pdf')).rejects.toBeInstanceOf(PdfLoadError);
});

test('相互参照の直前で切れたPDFは、PDF.js・pdf-libが復元して開く。開けたページはそのまま出力できる', async () => {
  // ADR 0002 の区分D（開けるが保証しない）。無理に断らず、出力が壊れないことだけを確かめる
  const loaded = await loadPdfBytes(makeTruncatedPdf(source, 'before-xref'), 'cut.pdf');
  expect(loaded.pdfjs.numPages).toBe(4);
  const out = await PDFDocument.load(await exportPdf(loaded.exportBytes, []));
  expect(out.getPageCount()).toBe(4);
  await loaded.destroy();
});

test('pageGeometry は全ページ分あり、各 transform は getViewport({scale:1}).transform と一致する', async () => {
  const loaded = await loadPdfBytes(source, 'score.pdf');
  expect(loaded.pageGeometry).toHaveLength(4);
  for (let i = 0; i < 4; i++) {
    const vp = (await loaded.pdfjs.getPage(i + 1)).getViewport({ scale: 1 });
    expect(loaded.pageGeometry[i].transform).toEqual(vp.transform);
  }
  await loaded.destroy();
});
