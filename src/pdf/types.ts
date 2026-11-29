/** PDFユーザー空間の座標（pt）。 */
export type PdfPoint = { x: number; y: number };

/** 各成分 0〜1 のRGB色。 */
export type RgbColor = { r: number; g: number; b: number };

export type FontName = 'TimesRoman';

export type TextStyle = { font: FontName; fontSize: number; color: RgbColor };

/** 小節番号1つ分の配置データ。x/y は表示上の文字列左端・ベースラインのPDF座標。 */
export type NumberPlacement = {
  id: string;
  pageIndex: number;
  text: string;
  x: number;
  y: number;
} & TextStyle;

export const DEFAULT_TEXT_STYLE: TextStyle = {
  font: 'TimesRoman',
  fontSize: 10,
  color: { r: 0, g: 0, b: 0 },
};
