import type { PageGeometry, SystemMark } from './types.ts';

type Placed = { mark: SystemMark; dx: number; dy: number };

function toDisplay(mark: SystemMark, geometry: PageGeometry[]): Placed {
  const t = geometry[mark.pageIndex]?.transform ?? [1, 0, 0, -1, 0, 0];
  return { mark, dx: t[0] * mark.x + t[2] * mark.y + t[4], dy: t[1] * mark.x + t[3] * mark.y + t[5] };
}

/**
 * 段を楽譜上の順番に並べる：ページ順、ページ内は表示上の上から下。
 * 上下の差が文字サイズの半分未満の段は同じ行とみなし、左から右に並べる。
 */
export function sortMarks(marks: SystemMark[], geometry: PageGeometry[]): SystemMark[] {
  const byPage = new Map<number, Placed[]>();
  for (const m of marks) {
    const list = byPage.get(m.pageIndex) ?? [];
    list.push(toDisplay(m, geometry));
    byPage.set(m.pageIndex, list);
  }
  const result: SystemMark[] = [];
  for (const pageIndex of [...byPage.keys()].sort((a, b) => a - b)) {
    const placed = byPage.get(pageIndex)!.sort((a, b) => a.dy - b.dy);
    // 比較関数で許容差を扱うと推移的でなくなるため、y順に並べてから隣どうしで行にまとめる
    let row: Placed[] = [];
    const flush = () => {
      result.push(...row.sort((a, b) => a.dx - b.dx).map((p) => p.mark));
      row = [];
    };
    for (const p of placed) {
      const prev = row.at(-1);
      if (prev && p.dy - prev.dy >= Math.min(p.mark.fontSize, prev.mark.fontSize) / 2) flush();
      row.push(p);
    }
    flush();
  }
  return result;
}

export type NumberingResult = {
  /** 楽譜上の順番に並べた段 */
  ordered: SystemMark[];
  /** 各段の番号。null は「未定」（前の段の小節数が未入力） */
  numbers: Map<string, number | null>;
  /** 出力を止める原因の段（最初の未定の段の一つ前にある、小節数が未入力の段）。なければ null */
  blocker: SystemMark | null;
};

/** 楽譜上の順番に、起点の番号から各段の小節数を足して番号を出す。 */
export function computeNumbers(marks: SystemMark[], geometry: PageGeometry[]): NumberingResult {
  const ordered = sortMarks(marks, geometry);
  const numbers = new Map<string, number | null>();
  let blocker: SystemMark | null = null;
  let prev: { mark: SystemMark; number: number | null } | null = null;
  for (const mark of ordered) {
    let number: number | null;
    if (mark.startNumber !== null) number = mark.startNumber;
    else if (!prev) number = 1;
    else if (prev.number === null) number = null;
    else if (prev.mark.barCount === null) {
      number = null;
      blocker ??= prev.mark;
    } else number = prev.number + prev.mark.barCount;
    numbers.set(mark.id, number);
    prev = { mark, number };
  }
  return { ordered, numbers, blocker };
}

/** mark が楽譜上の順番で最後の段か（marks に mark を含めて判定する）。 */
export function isLastInOrder(mark: SystemMark, marks: SystemMark[], geometry: PageGeometry[]): boolean {
  const all = marks.some((m) => m.id === mark.id) ? marks : [...marks, mark];
  return sortMarks(all, geometry).at(-1)?.id === mark.id;
}
