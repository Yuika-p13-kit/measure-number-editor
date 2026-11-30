import type { TextStyle } from '../pdf/types.ts';

/** 段の先頭に置いた番号1つ分の編集データ。番号そのものは持たず、computeNumbers で計算する。 */
export type SystemMark = {
  id: string;
  pageIndex: number;
  /** PDF座標（表示上の文字列左端） */
  x: number;
  /** PDF座標（ベースライン） */
  y: number;
  /** この段の小節数（1以上の整数）。未入力は null。 */
  barCount: number | null;
  /** 起点の番号（0以上の整数）。null なら前の段から計算する。 */
  startNumber: number | null;
} & TextStyle;

/** 拡大率1の viewport.transform（PDF座標→表示座標）。ページの回転・枠を反映する。 */
export type PageGeometry = { transform: [number, number, number, number, number, number] };
