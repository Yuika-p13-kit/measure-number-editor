import { afterEach, describe, expect, test, vi } from 'vitest';
import { toUserMessage } from './errors.ts';
import { UnsupportedTextError } from './pdf/exportPdf.ts';
import { EncryptedPdfError } from './pdf/pdfDocument.ts';

describe('toUserMessage', () => {
  afterEach(() => vi.restoreAllMocks());

  test('理由が分かるエラー（PdfLoadError・UnsupportedTextError）は、そのメッセージを使う', () => {
    expect(toUserMessage('load', new EncryptedPdfError())).toBe('このPDFは暗号化（編集制限付き）されているため、番号を書き込めません');
    expect(toUserMessage('export', new UnsupportedTextError('♪', 'TimesRoman'))).toBe('「♪」は TimesRoman で出力できない文字を含みます');
  });

  test.each([
    ['load', 'PDFを読み込めませんでした'],
    ['render', 'このページを表示できませんでした'],
    ['export', 'PDFを出力できませんでした'],
    ['share', '共有できませんでした'],
  ] as const)('それ以外の %s のエラーは「%s」になり、元のエラーはコンソールに出る', (op, msg) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const original = new Error('Invalid PDF structure');
    expect(toUserMessage(op, original)).toBe(msg);
    expect(log).toHaveBeenCalledWith(original);
  });
});
