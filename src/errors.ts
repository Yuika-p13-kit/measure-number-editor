import { MissingBarCountError } from './numbering/toPlacements.ts';
import { UnsupportedTextError } from './pdf/exportPdf.ts';
import { PdfLoadError } from './pdf/pdfDocument.ts';

export type Operation = 'load' | 'render' | 'export' | 'share';

const FALLBACK: Record<Operation, string> = {
  load: 'PDFを読み込めませんでした',
  render: 'このページを表示できませんでした',
  export: 'PDFを出力できませんでした',
  share: '共有できませんでした',
};

/** 理由を日本語で示せるエラー。メッセージをそのまま画面に出す。 */
function isExplained(error: unknown): error is Error {
  return error instanceof PdfLoadError || error instanceof UnsupportedTextError || error instanceof MissingBarCountError;
}

/**
 * 画面に出すエラーメッセージ。理由が分かるものはその理由を、それ以外は操作ごとの定型文を返す。
 * 定型文にするときは、調べられるよう元のエラーをコンソールに出す。
 */
export function toUserMessage(op: Operation, error: unknown): string {
  if (isExplained(error)) return error.message;
  console.error(error);
  return FALLBACK[op];
}
