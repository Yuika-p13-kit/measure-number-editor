import { beforeAll, describe, expect, test } from 'vitest';
import type { PDFPageProxy } from 'pdfjs-dist';
import { makeFixturePdf, MIXED_PAGES } from '../../test/fixtures/makeFixtures.ts';
import { loadWithPdfjs } from '../../test/pdfjsNode.ts';
import { applyXLock, clientToPdf, pdfToElement, type ElementRect } from './coordinateTransform.ts';

let pages: PDFPageProxy[];

beforeAll(async () => {
  const pdf = await loadWithPdfjs(await makeFixturePdf(MIXED_PAGES));
  pages = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push((await pdf.getPage(i)) as unknown as PDFPageProxy);
});

/** viewportをCSS上で ratio 倍に表示した要素の矩形。 */
function rectFor(vp: { width: number; height: number }, ratio = 0.8): ElementRect {
  return { left: 20, top: 30, width: vp.width * ratio, height: vp.height * ratio };
}

describe('clientToPdf / pdfToElement', () => {
  test.each([0, 1, 2, 3])('ページ%iで 要素→PDF→要素 の往復誤差が0.01px未満', (i) => {
    for (const scale of [0.5, 1, 2.5]) {
      const vp = pages[i].getViewport({ scale });
      const rect = rectFor(vp);
      const samples = [
        [5, 5], [rect.width - 5, 5], [5, rect.height - 5], [rect.width - 5, rect.height - 5],
        [rect.width / 2, rect.height / 2],
      ];
      for (const [ex, ey] of samples) {
        const pdf = clientToPdf(rect.left + ex, rect.top + ey, rect, vp);
        const back = pdfToElement(pdf, rect, vp);
        expect(Math.abs(back.left - ex)).toBeLessThan(0.01);
        expect(Math.abs(back.top - ey)).toBeLessThan(0.01);
      }
    }
  });

  test('回転0のA4縦：要素左上はPDF(0,842)、左下はPDF(0,0)', () => {
    const vp = pages[0].getViewport({ scale: 1 });
    const rect = rectFor(vp);
    const tl = clientToPdf(rect.left, rect.top, rect, vp);
    expect(tl.x).toBeCloseTo(0, 6);
    expect(tl.y).toBeCloseTo(842, 6);
    const bl = clientToPdf(rect.left, rect.top + rect.height, rect, vp);
    expect(bl.x).toBeCloseTo(0, 6);
    expect(bl.y).toBeCloseTo(0, 6);
  });

  test('rotate 90：要素の左上はPDF(0,0)に対応する', () => {
    const vp = pages[2].getViewport({ scale: 1 });
    const rect = rectFor(vp);
    const tl = clientToPdf(rect.left, rect.top, rect, vp);
    expect(tl.x).toBeCloseTo(0, 6);
    expect(tl.y).toBeCloseTo(0, 6);
  });

  test('CropBox[36,48,576,744]+rotate 270：要素の中心はCropBox中心(306,396)に対応する', () => {
    const vp = pages[3].getViewport({ scale: 1.7 });
    const rect = rectFor(vp);
    const c = clientToPdf(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, vp);
    expect(c.x).toBeCloseTo(306, 6);
    expect(c.y).toBeCloseTo(396, 6);
  });

  test('同じ要素内の相対位置は拡大率が変わっても同じPDF座標になる', () => {
    for (const page of pages) {
      const vp1 = page.getViewport({ scale: 1 });
      const vp2 = page.getViewport({ scale: 2.5 });
      const r1 = rectFor(vp1);
      const r2 = rectFor(vp2);
      const a = clientToPdf(r1.left + r1.width * 0.3, r1.top + r1.height * 0.6, r1, vp1);
      const b = clientToPdf(r2.left + r2.width * 0.3, r2.top + r2.height * 0.6, r2, vp2);
      expect(Math.abs(a.x - b.x)).toBeLessThan(0.01);
      expect(Math.abs(a.y - b.y)).toBeLessThan(0.01);
    }
  });
});

describe('applyXLock', () => {
  test('回転0：基準点のxに置き換え、yは保つ', () => {
    expect(applyXLock({ x: 10, y: 33.5 }, { x: 120.25, y: 700 }, 0)).toEqual({ x: 120.25, y: 33.5 });
  });

  test('回転90/270：画面の横方向にあたるPDFのyを基準点に揃え、xは保つ', () => {
    expect(applyXLock({ x: 10, y: 33.5 }, { x: 300, y: 64.75 }, 90)).toEqual({ x: 10, y: 64.75 });
    expect(applyXLock({ x: 10, y: 33.5 }, { x: 300, y: 64.75 }, 270)).toEqual({ x: 10, y: 64.75 });
  });

  test('基準点が null なら元の点を返す', () => {
    expect(applyXLock({ x: 10, y: 33.5 }, null, 0)).toEqual({ x: 10, y: 33.5 });
  });

  test.each([0, 3])('ページ%iでX固定で置いた10点は画面上の左端が0.1pt相当以内で揃う', (i) => {
    const vp = pages[i].getViewport({ scale: 1.3 });
    const rect = rectFor(vp, 0.77);
    const first = clientToPdf(rect.left + 40, rect.top + 50, rect, vp);
    const lefts: number[] = [];
    for (let k = 0; k < 10; k++) {
      const p = clientToPdf(rect.left + 35 + k * 1.7, rect.top + 50 + k * 37, rect, vp);
      lefts.push(pdfToElement(applyXLock(p, first, vp.rotation), rect, vp).left);
    }
    // 要素上のpxをptへ換算（1pt = scale*0.77 px）
    const spreadPt = (Math.max(...lefts) - Math.min(...lefts)) / (1.3 * 0.77);
    expect(spreadPt).toBeLessThanOrEqual(0.1);
  });
});
