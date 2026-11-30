import { describe, expect, test } from 'vitest';
import { DEFAULT_TEXT_STYLE } from '../pdf/types.ts';
import { computeNumbers, isLastInOrder, sortMarks } from './computeNumbers.ts';
import type { PageGeometry, SystemMark } from './types.ts';

const A4: PageGeometry = { transform: [1, 0, 0, -1, 0, 842] };
/** mixed.pdf の3ページ目（A4縦・/Rotate 90）の getViewport({scale:1}).transform。表示上のy = PDFのx。 */
const A4_ROT90: PageGeometry = { transform: [0, 1, 1, 0, 0, 0] };
const GEO = [A4, A4, A4_ROT90];

let seq = 0;
function mark(pageIndex: number, x: number, y: number, opts: Partial<SystemMark> = {}): SystemMark {
  return { id: `m${++seq}`, pageIndex, x, y, barCount: null, startNumber: null, ...DEFAULT_TEXT_STYLE, ...opts };
}
const numbersOf = (marks: SystemMark[]) => {
  const r = computeNumbers(marks, GEO);
  return r.ordered.map((m) => r.numbers.get(m.id));
};

function score() {
  return [
    mark(0, 50, 800, { barCount: 4 }),
    mark(0, 50, 600, { barCount: 5 }),
    mark(1, 50, 800, { barCount: 3 }),
    mark(1, 50, 500),
  ];
}

describe('computeNumbers', () => {
  test('複数ページにまたがって 前の番号＋小節数 で数える', () => {
    const r = computeNumbers(score(), GEO);
    expect(r.ordered.map((m) => r.numbers.get(m.id))).toEqual([1, 5, 10, 13]);
    expect(r.blocker).toBeNull();
  });

  test('置いた順ではなく、楽譜上の順で数える', () => {
    expect(numbersOf(score().reverse())).toEqual([1, 5, 10, 13]);
  });

  test('途中の段の小節数を変えると、それより後ろだけが変わる', () => {
    const s = score();
    s[1] = { ...s[1], barCount: 2 };
    expect(numbersOf(s)).toEqual([1, 5, 7, 10]);
  });

  test('途中に段を足す・消すと、後ろが付け直される', () => {
    const s = score();
    expect(numbersOf([...s, mark(0, 50, 400, { barCount: 6 })])).toEqual([1, 5, 10, 16, 19]);
    expect(numbersOf(s.filter((_, i) => i !== 1))).toEqual([1, 5, 8]);
  });

  test('startNumber で始め直し、その後ろは新しい起点から数える', () => {
    const s = score();
    s[1] = { ...s[1], barCount: null };
    s[2] = { ...s[2], startNumber: 1 };
    const r = computeNumbers(s, GEO);
    expect(r.ordered.map((m) => r.numbers.get(m.id))).toEqual([1, 5, 1, 4]);
    expect(r.blocker).toBeNull();
  });

  test('最初の段に startNumber がなければ 1、0 を指定すれば 0（アウフタクト）', () => {
    expect(numbersOf([mark(0, 50, 800, { barCount: 5 }), mark(0, 50, 600)])).toEqual([1, 6]);
    expect(numbersOf([mark(0, 50, 800, { barCount: 5, startNumber: 0 }), mark(0, 50, 600)])).toEqual([0, 5]);
  });

  test('未入力の小節数は後ろへ伝わり、blocker はその未入力の段', () => {
    const s = score();
    s[1] = { ...s[1], barCount: null };
    const r = computeNumbers(s, GEO);
    expect(r.ordered.map((m) => r.numbers.get(m.id))).toEqual([1, 5, null, null]);
    expect(r.blocker?.id).toBe(s[1].id);
  });

  test('最後の段の小節数が空でも blocker は null', () => {
    expect(computeNumbers(score(), GEO).blocker).toBeNull();
    expect(computeNumbers([], GEO)).toEqual({ ordered: [], numbers: new Map(), blocker: null });
  });

  test('回転90のページでは、表示上で上にある段が先', () => {
    // 表示上のy = PDFのx。x=100 の段が x=400 の段より上に見える
    const lower = mark(2, 400, 300, { barCount: 2 });
    const upper = mark(2, 100, 300, { barCount: 3 });
    expect(sortMarks([lower, upper], GEO).map((m) => m.id)).toEqual([upper.id, lower.id]);
  });

  test('同じ高さ（差が文字サイズの半分未満）の段は左から右', () => {
    const right = mark(1, 300, 500);
    const left = mark(1, 100, 498);
    const below = mark(1, 50, 490);
    expect(sortMarks([below, right, left], GEO).map((m) => m.id)).toEqual([left.id, right.id, below.id]);
  });

  test('isLastInOrder は楽譜上の最後の段のときだけ true', () => {
    const s = score();
    expect(isLastInOrder(s[3], s, GEO)).toBe(true);
    expect(isLastInOrder(s[1], s, GEO)).toBe(false);
  });
});
