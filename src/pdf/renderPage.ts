import { RenderingCancelledException, type PageViewport, type PDFDocumentProxy } from 'pdfjs-dist';
import { renderRatio } from './renderRatio.ts';

export type RenderedPage = {
  viewport: PageViewport;
  /** 実際に使った描画の倍率（CSS px あたりの canvas 画素数）。 */
  ratio: number;
  /** 描画を中止し、ページの描画資源を解放する。 */
  cancel: () => void;
  /** 描画完了（キャンセル時も解決する）。 */
  done: Promise<void>;
};

/** 1ページを canvas に描く。canvas のCSSサイズは viewport と同じpxにし、画素数は上限内に収める。 */
export async function renderPage(
  doc: PDFDocumentProxy,
  pageIndex: number,
  scale: number,
  canvas: HTMLCanvasElement,
): Promise<RenderedPage> {
  const page = await doc.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });
  const dpr = renderRatio(viewport.width, viewport.height, globalThis.devicePixelRatio);
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const task = page.render({
    canvas,
    viewport,
    transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0],
  });
  const done = task.promise.catch((error: unknown) => {
    if (!(error instanceof RenderingCancelledException)) throw error;
  });
  let cancelled = false;
  return {
    viewport,
    ratio: dpr,
    done,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      task.cancel();
      void done.finally(() => page.cleanup());
    },
  };
}
