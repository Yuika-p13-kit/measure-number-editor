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

test('MissingBarCountError は理由をそのまま出す', async () => {
  const { MissingBarCountError } = await import('./numbering/toPlacements.ts');
  const { DEFAULT_TEXT_STYLE } = await import('./pdf/types.ts');
  const err = new MissingBarCountError({ id: 'x', pageIndex: 2, x: 0, y: 0, barCount: null, startNumber: null, ...DEFAULT_TEXT_STYLE });
  expect(toUserMessage('export', err)).toBe('小節数が入っていない段があります（3ページ目）');
});
