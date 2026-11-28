import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

/** PDFとして読み込めなかった（壊れている・PDFでない・パスワード付きなど）。 */
export class PdfLoadError extends Error {
  constructor(cause: unknown) {
    super('PDFを読み込めませんでした', { cause });
    this.name = 'PdfLoadError';
  }
}

export type LoadedPdf = {
  /** 表示用のPDF.js document。 */
  pdfjs: PDFDocumentProxy;
  /** pdf-libでの出力用に、PDF.jsへ渡す前に取った独立コピー。 */
  exportBytes: Uint8Array;
  fileName: string;
  /** PDF.js側の資源（worker上のdocument）を解放する。 */
  destroy: () => Promise<void>;
};

/** PDF.jsのworkerをバンドル内のファイルから読むよう設定する（ブラウザ専用）。 */
export function configurePdfjsWorker(): void {
  GlobalWorkerOptions.workerSrc = workerUrl;
}

export async function loadPdfBytes(bytes: Uint8Array, fileName: string): Promise<LoadedPdf> {
  const exportBytes = bytes.slice();
  let task: ReturnType<typeof getDocument> | undefined;
  try {
    task = getDocument({ data: bytes.slice(), verbosity: 0 });
    const pdfjs = await task.promise;
    const loadingTask = task;
    return { pdfjs, exportBytes, fileName, destroy: () => loadingTask.destroy() };
  } catch (error) {
    void task?.destroy();
    throw new PdfLoadError(error);
  }
}

export async function loadPdfFile(file: File): Promise<LoadedPdf> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    throw new PdfLoadError(error);
  }
  return loadPdfBytes(bytes, file.name);
}
