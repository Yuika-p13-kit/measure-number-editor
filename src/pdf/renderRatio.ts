/** canvas の総画素数の上限。iOS Safari の上限（16,777,216）に余裕をみた値。 */
export const MAX_CANVAS_PIXELS = 16_000_000;
/** canvas の1辺の上限（Chromium・Firefox）。 */
export const MAX_CANVAS_SIDE = 32_767;

/**
 * CSS上 cssWidth × cssHeight px のページを描くときの、CSS px あたりの canvas 画素数。
 * devicePixelRatio を基本に、canvas が上限を超える場合だけ下げる（表示はぼやけるが白紙にはならない）。
 */
export function renderRatio(cssWidth: number, cssHeight: number, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const byArea = Math.sqrt(MAX_CANVAS_PIXELS / (cssWidth * cssHeight));
  const bySide = MAX_CANVAS_SIDE / Math.max(cssWidth, cssHeight);
  return Math.min(dpr, byArea, bySide);
}
