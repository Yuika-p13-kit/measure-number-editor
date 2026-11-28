import { expect, test } from 'vitest';
import { makeFixturePdf } from '../../test/fixtures/makeFixtures.ts';
import { exportPdf, UnsupportedTextError } from './exportPdf.ts';
import { canEncodeText, normalizeNumberText } from './textSupport.ts';
import { DEFAULT_TEXT_STYLE } from './types.ts';

test.each([
  ['１２', '12'],
  [' 3 ', '3'],
  ['12a', '12a'],
  ['Ａ', 'A'],
])('normalizeNumberText(%j) は %j', (input, expected) => {
  expect(normalizeNumberText(input)).toBe(expected);
});

test.each([
  ['12', true],
  ['12a', true],
  ['♪', false],
  ['一', false],
])('canEncodeText(%j, TimesRoman) は %s', (text, expected) => {
  expect(canEncodeText(text, 'TimesRoman')).toBe(expected);
});

test('canEncodeText の判定は exportPdf が受け付けるかどうかと一致する', async () => {
  const source = await makeFixturePdf([{ mediaBox: [0, 0, 200, 200] }]);
  for (const text of ['12', 'é', '♪', '一', '①', '—']) {
    const result = await exportPdf(source, [{ id: 'a', pageIndex: 0, text, x: 10, y: 10, ...DEFAULT_TEXT_STYLE }]).then(
      () => true,
      (e: unknown) => {
        if (e instanceof UnsupportedTextError) return false;
        throw e;
      },
    );
    expect(canEncodeText(text, 'TimesRoman'), text).toBe(result);
  }
});
