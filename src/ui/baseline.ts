/** 画面の番号に使うフォント。CSSと計測で同じ値を使う。 */
export const PLACEMENT_FONT_FAMILY = "'Times New Roman', Times, serif";

/**
 * 行の高さ 1em の行ボックスで、下端からベースラインまでの距離（em）。
 * 行ボックスの上下には (1em − ascent − descent) / 2 ずつ余白（half-leading）が付くため、
 * 下端からベースラインまでは half-leading + descent になる。
 */
export function baselineOffsetEm(ascentEm: number, descentEm: number): number {
  return (1 - ascentEm + descentEm) / 2;
}

/** ブラウザが実際に使うフォントの ascent / descent を、100px で測って em にする。 */
export function measureFontMetricsEm(fontFamily: string): { ascentEm: number; descentEm: number } | null {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  ctx.font = `100px ${fontFamily}`;
  const m = ctx.measureText('0');
  if (!Number.isFinite(m.fontBoundingBoxAscent) || !Number.isFinite(m.fontBoundingBoxDescent)) return null;
  return { ascentEm: m.fontBoundingBoxAscent / 100, descentEm: m.fontBoundingBoxDescent / 100 };
}
