import {
  PDFDocument, PDFHexString, PDFName, concatTransformationMatrix, degrees, drawObject, popGraphicsState, pushGraphicsState, rgb,
} from 'pdf-lib';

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

const PASSWORD_PAD = [
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
];

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

const toHex = (bytes: Uint8Array | number[]) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * 空のユーザーパスワードで開ける（＝オーナーパスワードだけの編集制限付き）暗号化PDFを作る。
 * 標準セキュリティハンドラ R2/40bit の U 値を正しく計算する。中身は空ページのみ。
 */
export async function makeOwnerPasswordOnlyPdf(): Promise<Uint8Array> {
  const { createHash } = await import('node:crypto');
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([200, 200]);
  const ctx = doc.context;
  const owner = new Uint8Array(32).fill(0x11);
  const id = new Uint8Array(16).fill(0x33);
  const p = -44;
  const pBytes = new Uint8Array(new Int32Array([p]).buffer); // リトルエンディアン
  const key = createHash('md5').update(Uint8Array.from(PASSWORD_PAD)).update(owner).update(pBytes).update(id).digest().subarray(0, 5);
  const user = rc4(key, Uint8Array.from(PASSWORD_PAD));
  const encrypt = ctx.obj({ Filter: 'Standard', V: 1, R: 2, Length: 40, P: p });
  encrypt.set(PDFName.of('O'), PDFHexString.of(toHex(owner)));
  encrypt.set(PDFName.of('U'), PDFHexString.of(toHex(user)));
  ctx.trailerInfo.Encrypt = ctx.register(encrypt);
  ctx.trailerInfo.ID = ctx.obj([PDFHexString.of(toHex(id)), PDFHexString.of(toHex(id))]);
  return doc.save({ useObjectStreams: false });
}

/**
 * 64×64・1bitで中央に黒い正方形がある CCITT G4 圧縮の画像データ。
 * スキャン譜（IMSLP等）に多い形式。libtiff の `tiffcp -c g4` で作った帯（strip）のバイト列。
 */
const CCITT_G4_SQUARE = Uint8Array.from(
  'ffff350357ffffffffffffffffffffffe3fffe002002'.match(/../g)!.map((h) => parseInt(h, 16)),
);

/** CCITTFaxDecode の画像1枚だけでできた、スキャン譜を模したPDF（200×200pt、1ページ）。 */
export async function makeCcittScanPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  const image = doc.context.stream(CCITT_G4_SQUARE, {
    Type: 'XObject',
    Subtype: 'Image',
    Width: 64,
    Height: 64,
    BitsPerComponent: 1,
    ColorSpace: 'DeviceGray',
    Filter: 'CCITTFaxDecode',
    DecodeParms: { K: -1, Columns: 64, Rows: 64, BlackIs1: false },
  });
  const name = page.node.newXObject('Scan', doc.context.register(image));
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(160, 0, 0, 160, 20, 20), drawObject(name), popGraphicsState());
  return doc.save();
}

/**
 * 途中で切れたPDFを作る（ダウンロードの中断などを想定）。
 * - 'half'：先頭から半分のバイト数で切る。
 * - 'before-xref'：末尾の相互参照（最後の `xref`、なければ `startxref`）の直前で切る。
 */
export function makeTruncatedPdf(source: Uint8Array, cut: 'half' | 'before-xref'): Uint8Array {
  if (cut === 'half') return source.slice(0, Math.floor(source.length / 2));
  const text = new TextDecoder('latin1').decode(source);
  const xref = text.lastIndexOf('\nxref');
  const at = xref >= 0 ? xref + 1 : text.lastIndexOf('startxref');
  if (at <= 0) throw new Error('xref が見つかりません');
  return source.slice(0, at);
}
