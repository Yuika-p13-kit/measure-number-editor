import { expect, test } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { makeFixturePdf, makeOwnerPasswordOnlyPdf, MIXED_PAGES } from './makeFixtures.ts';
import { loadWithPdfjs } from '../pdfjsNode.ts';

test('MIXED_PAGES は指定どおりのボックスと回転を持つ', async () => {
  const doc = await PDFDocument.load(await makeFixturePdf(MIXED_PAGES));
  expect(doc.getPageCount()).toBe(4);
  expect(doc.getPage(1).getMediaBox()).toEqual({ x: 0, y: 0, width: 842, height: 595 });
  expect(doc.getPage(2).getRotation().angle).toBe(90);
  const p4 = doc.getPage(3);
  expect(p4.getCropBox()).toEqual({ x: 36, y: 48, width: 540, height: 696 });
  expect(p4.getRotation().angle).toBe(270);
});

test('PDF.js(Node)で読める', async () => {
  const pdf = await loadWithPdfjs(await makeFixturePdf(MIXED_PAGES));
  expect(pdf.numPages).toBe(4);
  // PDF.jsのgetPageは1始まり：3ページ目＝A4縦+rotate 90
  const vp = (await pdf.getPage(3)).getViewport({ scale: 1 });
  expect([vp.width, vp.height]).toEqual([842, 595]);
  const vp4 = (await pdf.getPage(4)).getViewport({ scale: 1 });
  expect([vp4.width, vp4.height]).toEqual([696, 540]);
});

test('makeOwnerPasswordOnlyPdf はPDF.jsでは開けるが、pdf-libは暗号化を理由に拒否する', async () => {
  const bytes = await makeOwnerPasswordOnlyPdf();
  const pdf = await loadWithPdfjs(bytes);
  expect(pdf.numPages).toBe(1);
  await expect(PDFDocument.load(bytes)).rejects.toThrow(/is encrypted/);
  expect((await PDFDocument.load(bytes, { ignoreEncryption: true })).isEncrypted).toBe(true);
});
