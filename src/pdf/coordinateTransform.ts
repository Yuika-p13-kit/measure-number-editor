import type { PageViewport } from 'pdfjs-dist';
import type { PdfPoint } from './types.ts';

/** getBoundingClientRect() 相当の要素矩形（CSS px）。 */
export type ElementRect = { left: number; top: number; width: number; height: number };

export type ViewportLike = Pick<PageViewport, 'width' | 'height' | 'convertToPdfPoint' | 'convertToViewportPoint'>;

/** クライアント座標（CSS px）をPDFユーザー空間の座標へ変換する。 */
export function clientToPdf(clientX: number, clientY: number, rect: ElementRect, viewport: ViewportLike): PdfPoint {
  const vx = ((clientX - rect.left) * viewport.width) / rect.width;
  const vy = ((clientY - rect.top) * viewport.height) / rect.height;
  const [x, y] = viewport.convertToPdfPoint(vx, vy) as [number, number];
  return { x, y };
}

/** PDF座標を、要素左上からのCSS px位置へ変換する。 */
export function pdfToElement(
  point: PdfPoint,
  rect: Pick<ElementRect, 'width' | 'height'>,
  viewport: ViewportLike,
): { left: number; top: number } {
  const [vx, vy] = viewport.convertToViewportPoint(point.x, point.y) as [number, number];
  return { left: (vx * rect.width) / viewport.width, top: (vy * rect.height) / viewport.height };
}

/**
 * 画面上の横位置を基準点に揃える。回転0/180ではPDFのx、回転90/270では
 * 画面の横方向にあたるPDFのyを置き換える。lockSource が null なら何もしない。
 */
export function applyXLock(point: PdfPoint, lockSource: PdfPoint | null, rotation: number): PdfPoint {
  if (!lockSource) return { ...point };
  const quarterTurned = ((rotation % 180) + 180) % 180 === 90;
  return quarterTurned ? { x: point.x, y: lockSource.y } : { x: lockSource.x, y: point.y };
}
