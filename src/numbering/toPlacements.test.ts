import { describe, expect, test } from 'vitest';
import { DEFAULT_TEXT_STYLE } from '../pdf/types.ts';
import { computeNumbers } from './computeNumbers.ts';
import { MissingBarCountError, toPlacements } from './toPlacements.ts';
import type { PageGeometry, SystemMark } from './types.ts';

const GEO: PageGeometry[] = [{ transform: [1, 0, 0, -1, 0, 842] }, { transform: [1, 0, 0, -1, 0, 842] }];
const mark = (id: string, pageIndex: number, y: number, barCount: number | null): SystemMark => ({
  id, pageIndex, x: 40, y, barCount, startNumber: null, ...DEFAULT_TEXT_STYLE,
});

describe('toPlacements', () => {
  test('番号を文字にして NumberPlacement を返す', () => {
    const marks = [mark('b', 1, 700, null), mark('a', 0, 700, 4)];
    expect(toPlacements(computeNumbers(marks, GEO))).toEqual([
      { id: 'a', pageIndex: 0, x: 40, y: 700, text: '1', ...DEFAULT_TEXT_STYLE },
      { id: 'b', pageIndex: 1, x: 40, y: 700, text: '5', ...DEFAULT_TEXT_STYLE },
    ]);
  });

  test('blocker があれば MissingBarCountError（ページ番号入りの日本語）を投げる', () => {
    const marks = [mark('a', 0, 700, 4), mark('b', 0, 500, null), mark('c', 1, 700, 2)];
    const err = (() => {
      try {
        toPlacements(computeNumbers(marks, GEO));
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(MissingBarCountError);
    expect((err as MissingBarCountError).message).toBe('小節数が入っていない段があります（1ページ目）');
    expect((err as MissingBarCountError).mark.id).toBe('b');
  });
});
