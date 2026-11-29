import { beforeAll, describe, expect, test } from 'vitest';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { makeFixturePdf, MIXED_PAGES } from '../../test/fixtures/makeFixtures.ts';
import { loadWithPdfjs } from '../../test/pdfjsNode.ts';
import { exportPdf, UnsupportedTextError } from './exportPdf.ts';
import { DEFAULT_TEXT_STYLE, type NumberPlacement } from './types.ts';

let source: Uint8Array;

beforeAll(async () => {
  source = await makeFixturePdf(MIXED_PAGES);
});

function placement(pageIndex: number, text: string, x: number, y: number): NumberPlacement {
  return { id: `p${pageIndex}-${text}`, pageIndex, text, x, y, ...DEFAULT_TEXT_STYLE };
}

/** 各ページのCropBox中心付近に置く点。 */
const TARGETS = [
  { x: 297.5, y: 421 },
  { x: 421, y: 297.5 },
  { x: 297.5, y: 421 },
  { x: 306, y: 396 },
];

const IMAGE_OPS = [
  OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject,
  OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObjectGroup,
  OPS.paintSolidColorImageMask,
];

describe('exportPdf', () => {
  test('ページ数・MediaBox・CropBox・回転を維持する', async () => {
    const out = await PDFDocument.load(
      await exportPdf(source, TARGETS.map((t, i) => placement(i, String(i + 1), t.x, t.y))),
    );
    const src = await PDFDocument.load(source);
    expect(out.getPageCount()).toBe(src.getPageCount());
    for (let i = 0; i < src.getPageCount(); i++) {
      expect(out.getPage(i).getMediaBox()).toEqual(src.getPage(i).getMediaBox());
      expect(out.getPage(i).getCropBox()).toEqual(src.getPage(i).getCropBox());
      expect(out.getPage(i).getRotation().angle).toBe(src.getPage(i).getRotation().angle);
    }
  });

  test('元のベクター内容が残り、画像が増えない', async () => {
    const pdf = await loadWithPdfjs(await exportPdf(source, [placement(0, '7', 100, 100)]));
    for (let n = 1; n <= pdf.numPages; n++) {
      const ops = await (await pdf.getPage(n)).getOperatorList();
      expect(ops.fnArray).toContain(OPS.constructPath);
      expect(ops.fnArray.filter((f) => IMAGE_OPS.includes(f))).toHaveLength(0);
    }
  });

  test('入力バイト列を変更しない', async () => {
    const before = source.slice();
    await exportPdf(source, [placement(0, '1', 50, 50)]);
    expect(source).toEqual(before);
  });

  test.each([0, 1, 2, 3])('ページ%iで 置いた番号が指定位置・正立で出る', async (i) => {
    const t = TARGETS[i];
    const pdf = await loadWithPdfjs(await exportPdf(source, [placement(i, '12', t.x, t.y)]));
    const page = await pdf.getPage(i + 1);
    const items = (await page.getTextContent()).items.filter((it) => 'str' in it && it.str === '12');
    expect(items).toHaveLength(1);
    const m = (items[0] as { transform: number[] }).transform;
    expect(Math.abs(m[4] - t.x)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(m[5] - t.y)).toBeLessThanOrEqual(0.1);
    // 表示座標でのベースライン方向：右向き水平なら正立
    const shown = Util.transform(page.getViewport({ scale: 1 }).transform, m);
    expect(shown[0]).toBeGreaterThan(0);
    expect(Math.abs(shown[1])).toBeLessThan(1e-6);
    // 表示上の文字の上方向は画面の上（y減少）
    expect(shown[3]).toBeLessThan(0);
  });

  test('書式は Times Roman 10pt 黒', async () => {
    const bytes = await exportPdf(source, [placement(0, '5', 100, 100)]);
    const pdf = await loadWithPdfjs(bytes);
    const tc = await (await pdf.getPage(1)).getTextContent();
    const item = tc.items.find((it) => 'str' in it && it.str === '5') as { transform: number[]; fontName: string };
    expect(Math.hypot(item.transform[0], item.transform[1])).toBeCloseTo(10, 6);
    const baseFonts = (await PDFDocument.load(bytes)).context
      .enumerateIndirectObjects()
      .map(([, obj]) => (obj instanceof PDFDict ? obj.get(PDFName.of('BaseFont')) : undefined))
      .filter((v) => v !== undefined)
      .map(String);
    expect(baseFonts).toEqual(['/Times-Roman']);
    const ops = await (await pdf.getPage(1)).getOperatorList();
    const fillIdx = ops.fnArray.lastIndexOf(OPS.setFillRGBColor);
    expect(fillIdx).toBeGreaterThanOrEqual(0);
    expect(ops.argsArray[fillIdx]).toEqual(['#000000']);
  });

  test.each(['①', '１２'])('「%s」は UnsupportedTextError（text付き）で拒否される', async (text) => {
    const err = await exportPdf(source, [placement(0, text, 10, 10)]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnsupportedTextError);
    expect((err as UnsupportedTextError).text).toBe(text);
    expect((err as Error).message).toBe(`「${text}」は TimesRoman で出力できない文字を含みます`);
  });

  test('範囲外の pageIndex は RangeError', async () => {
    await expect(exportPdf(source, [placement(4, '1', 10, 10)])).rejects.toBeInstanceOf(RangeError);
    await expect(exportPdf(source, [placement(-1, '1', 10, 10)])).rejects.toBeInstanceOf(RangeError);
  });
});
