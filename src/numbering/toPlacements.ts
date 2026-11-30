import type { NumberPlacement } from '../pdf/types.ts';
import type { NumberingResult } from './computeNumbers.ts';
import type { SystemMark } from './types.ts';

/** 小節数が未入力の段があり、後ろの番号が決まらない。 */
export class MissingBarCountError extends Error {
  readonly mark: SystemMark;
  constructor(mark: SystemMark) {
    super(`小節数が入っていない段があります（${mark.pageIndex + 1}ページ目）`);
    this.name = 'MissingBarCountError';
    this.mark = mark;
  }
}

/** 計算した番号を付けて、出力用の配置データにする。番号が決まらない段があれば止める。 */
export function toPlacements(result: NumberingResult): NumberPlacement[] {
  if (result.blocker) throw new MissingBarCountError(result.blocker);
  return result.ordered.map(({ barCount: _bar, startNumber: _start, ...m }) => ({
    ...m,
    text: String(result.numbers.get(m.id)),
  }));
}
