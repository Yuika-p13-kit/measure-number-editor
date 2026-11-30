import { PDFDocument } from 'pdf-lib';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
// workerもlegacy build（本体と同じ版）を使う。vite.config.ts の alias を参照。
import type { PageGeometry } from '../numbering/types.ts';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** PDFとして読み込めなかった（壊れている・PDFでない・パスワード付きなど）。 */
export class PdfLoadError extends Error {
  constructor(cause: unknown, message = 'PDFを読み込めませんでした') {
    super(message, { cause });
    this.name = 'PdfLoadError';
  }
}

/** 暗号化されたPDF。PDF.jsで表示できても、pdf-libは暗号化PDFを書き出せない。 */
export class EncryptedPdfError extends PdfLoadError {
  constructor() {
    super(undefined, 'このPDFは暗号化（編集制限付き）されているため、番号を書き込めません');
    this.name = 'EncryptedPdfError';
  }
}

/** 出力に使うpdf-libで読めるか、暗号化されていないかを先に確かめる（作業後に出力できない事態を防ぐ）。 */
async function assertWritable(bytes: Uint8Array): Promise<void> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch (error) {
    throw new PdfLoadError(error);
  }
  if (doc.isEncrypted) throw new EncryptedPdfError();
}

export type LoadedPdf = {
  /** 表示用のPDF.js document。 */
  pdfjs: PDFDocumentProxy;
  /** pdf-libでの出力用に、PDF.jsへ渡す前に取った独立コピー。 */
  exportBytes: Uint8Array;
  fileName: string;
  /** 各ページの拡大率1の表示変換。段を楽譜上の順番に並べるのに使う。 */
  pageGeometry: PageGeometry[];
  /** PDF.js側の資源（worker上のdocument）を解放する。 */
  destroy: () => Promise<void>;
};

type PdfjsAssetOptions = {
  wasmUrl?: string;
  standardFontDataUrl?: string;
  cMapUrl?: string;
  cMapPacked?: boolean;
  iccUrl?: string;
};

let assetOptions: PdfjsAssetOptions = {};

/**
 * PDF.jsが実行時に読む資源（wasm・標準フォント・CMap・ICC）の置き場所を設定する。
 * `base` の下に wasm/ standard_fonts/ cmaps/ iccs/ がある前提（build/pdfjsAssets.ts が配る）。
 * これがないと、スキャン譜に多い CCITT / JBIG2 / JPEG2000 画像がデコードされず、ページが白紙になる。
 */
export function configurePdfjsAssets(base: string): void {
  assetOptions = {
    wasmUrl: `${base}wasm/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    iccUrl: `${base}iccs/`,
  };
}

/** PDF.jsのworkerをバンドル内のファイルから読むよう設定する（ブラウザ専用）。 */
export function configurePdfjsWorker(): void {
  GlobalWorkerOptions.workerSrc = workerUrl;
}

/** 全ページの表示変換を取る。描画はしないので、ページごとに資源をすぐ解放する。 */
async function readPageGeometry(pdfjs: PDFDocumentProxy): Promise<PageGeometry[]> {
  const result: PageGeometry[] = [];
  for (let i = 1; i <= pdfjs.numPages; i++) {
    const page = await pdfjs.getPage(i);
    result.push({ transform: page.getViewport({ scale: 1 }).transform as PageGeometry['transform'] });
    page.cleanup();
  }
  return result;
}

export async function loadPdfBytes(bytes: Uint8Array, fileName: string): Promise<LoadedPdf> {
  const exportBytes = bytes.slice();
  await assertWritable(exportBytes);
  let task: ReturnType<typeof getDocument> | undefined;
  try {
    task = getDocument({ data: bytes.slice(), ...assetOptions });
    const pdfjs = await task.promise;
    const pageGeometry = await readPageGeometry(pdfjs);
    const loadingTask = task;
    return { pdfjs, exportBytes, fileName, pageGeometry, destroy: () => loadingTask.destroy() };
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
