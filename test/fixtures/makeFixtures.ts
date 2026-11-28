import { PDFDocument, PDFHexString, degrees, rgb } from 'pdf-lib';

export type FixturePageSpec = {
  mediaBox: [number, number, number, number];
  cropBox?: [number, number, number, number];
  rotate?: 0 | 90 | 180 | 270;
};

/** 指定のボックス・回転を持ち、各ページにベクター矩形を1つ描いた合成PDFを作る。 */
export async function makeFixturePdf(pages: FixturePageSpec[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const spec of pages) {
    const [x0, y0, x1, y1] = spec.mediaBox;
    const page = doc.addPage([x1 - x0, y1 - y0]);
    page.setMediaBox(x0, y0, x1 - x0, y1 - y0);
    if (spec.cropBox) {
      const [cx0, cy0, cx1, cy1] = spec.cropBox;
      page.setCropBox(cx0, cy0, cx1 - cx0, cy1 - cy0);
    }
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    const box = page.getCropBox();
    page.drawRectangle({
      x: box.x + 20,
      y: box.y + 20,
      width: box.width - 40,
      height: box.height - 40,
      borderColor: rgb(0.2, 0.2, 0.2),
      borderWidth: 1,
    });
  }
  return doc.save();
}

export const MIXED_PAGES: FixturePageSpec[] = [
  { mediaBox: [0, 0, 595, 842] },
  { mediaBox: [0, 0, 842, 595] },
  { mediaBox: [0, 0, 595, 842], rotate: 90 },
  { mediaBox: [0, 0, 612, 792], cropBox: [36, 48, 576, 744], rotate: 270 },
];

/**
 * 空パスワードでは開けない（ユーザーパスワード付き）PDFを作る。
 * 中身の暗号化は行わず、/Encrypt 辞書の検証値をわざと不一致にしてある。
 */
export async function makePasswordProtectedPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  const ctx = doc.context;
  const filled = (byte: string) => PDFHexString.of(byte.repeat(32));
  const encrypt = ctx.obj({
    Filter: 'Standard',
    V: 1,
    R: 2,
    Length: 40,
    P: -44,
    O: filled('11'),
    U: filled('22'),
  });
  ctx.trailerInfo.Encrypt = ctx.register(encrypt);
  ctx.trailerInfo.ID = ctx.obj([filled('33'), filled('33')]);
  return doc.save({ useObjectStreams: false });
}
