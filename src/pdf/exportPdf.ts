import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont } from 'pdf-lib';
import type { FontName, NumberPlacement } from './types.ts';

/** 選択中のフォントで表現できない文字を含む番号。 */
export class UnsupportedTextError extends Error {
  readonly text: string;
  constructor(text: string, font: FontName) {
    super(`「${text}」は ${font} で出力できない文字を含みます`);
    this.name = 'UnsupportedTextError';
    this.text = text;
  }
}

const STANDARD_FONTS: Record<FontName, StandardFonts> = {
  TimesRoman: StandardFonts.TimesRoman,
};

/**
 * 元PDFに番号を重ねて書き込んだPDFを返す。元の内容ストリームには触れず、
 * 回転ページでは表示上正立するよう文字をページ回転と同じ角度で回す。
 */
export async function exportPdf(sourceBytes: Uint8Array, placements: NumberPlacement[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes.slice());
  const pageCount = doc.getPageCount();
  const fonts = new Map<FontName, PDFFont>();

  for (const p of placements) {
    if (!Number.isInteger(p.pageIndex) || p.pageIndex < 0 || p.pageIndex >= pageCount) {
      throw new RangeError(`pageIndex ${p.pageIndex} はページ範囲外です（全${pageCount}ページ）`);
    }
    let font = fonts.get(p.font);
    if (!font) {
      font = await doc.embedFont(STANDARD_FONTS[p.font]);
      fonts.set(p.font, font);
    }
    try {
      font.encodeText(p.text);
    } catch {
      throw new UnsupportedTextError(p.text, p.font);
    }
    const page = doc.getPage(p.pageIndex);
    page.drawText(p.text, {
      x: p.x,
      y: p.y,
      size: p.fontSize,
      font,
      color: rgb(p.color.r, p.color.g, p.color.b),
      rotate: degrees(page.getRotation().angle),
    });
  }
  return doc.save();
}
