import { describe, expect, test } from 'vitest';
import { DEFAULT_TEXT_STYLE } from '../pdf/types.ts';
import { editorReducer, INITIAL_EDITOR_STATE, type EditorAction, type EditorState } from './editorReducer.ts';
import type { PageGeometry } from './types.ts';

const GEO: PageGeometry[] = [{ transform: [1, 0, 0, -1, 0, 842] }];
const place = (id: string, y: number): EditorAction => ({
  type: 'place',
  mark: { id, pageIndex: 0, x: 50, y, ...DEFAULT_TEXT_STYLE },
  geometry: GEO,
});
const run = (...actions: EditorAction[]) => actions.reduce<EditorState>(editorReducer, INITIAL_EDITOR_STATE);
const barOf = (s: EditorState, id: string) => s.marks.find((m) => m.id === id)?.barCount;

describe('editorReducer', () => {
  test('place：最初の段は lastBarCount が null なので空で、選択される', () => {
    const s = run(place('a', 800));
    expect(barOf(s, 'a')).toBeNull();
    expect(s.selectedId).toBe('a');
  });

  test('place：楽譜上の最後に置いた段は lastBarCount で埋まり、選択される', () => {
    const s = run(place('a', 800), { type: 'setBarCount', id: 'a', barCount: 4 }, place('b', 600));
    expect(barOf(s, 'b')).toBe(4);
    expect(s.selectedId).toBe('b');
  });

  test('place：途中に置いた段は barCount が null', () => {
    const s = run(place('a', 800), { type: 'setBarCount', id: 'a', barCount: 4 }, place('b', 400), place('c', 600));
    expect(barOf(s, 'b')).toBe(4);
    expect(barOf(s, 'c')).toBeNull();
  });

  test('setBarCount は lastBarCount も更新する。null（欄を空にした）では lastBarCount を変えない', () => {
    let s = run(place('a', 800), { type: 'setBarCount', id: 'a', barCount: 4 });
    expect(s.lastBarCount).toBe(4);
    s = editorReducer(s, { type: 'setBarCount', id: 'a', barCount: null });
    expect(barOf(s, 'a')).toBeNull();
    expect(s.lastBarCount).toBe(4);
  });

  test.each([0, -1, 2.5, Number.NaN])('setBarCount は %s を受け付けず、state を変えない', (bad) => {
    const s = run(place('a', 800));
    expect(editorReducer(s, { type: 'setBarCount', id: 'a', barCount: bad })).toBe(s);
  });

  test.each([-1, 1.5, Number.NaN])('setStartNumber は %s を受け付けず、state を変えない', (bad) => {
    const s = run(place('a', 800));
    expect(editorReducer(s, { type: 'setStartNumber', id: 'a', startNumber: bad })).toBe(s);
  });

  test('setStartNumber は 0 以上の整数と null を受け付ける', () => {
    let s = run(place('a', 800), { type: 'setStartNumber', id: 'a', startNumber: 0 });
    expect(s.marks[0].startNumber).toBe(0);
    s = editorReducer(s, { type: 'setStartNumber', id: 'a', startNumber: null });
    expect(s.marks[0].startNumber).toBeNull();
  });

  test('delete：選択中の段を消すと選択が外れ、lastBarCount は残る', () => {
    const s = run(place('a', 800), { type: 'setBarCount', id: 'a', barCount: 3 }, { type: 'delete', id: 'a' });
    expect(s.marks).toEqual([]);
    expect(s.selectedId).toBeNull();
    expect(s.lastBarCount).toBe(3);
  });

  test('delete：選択していない段を消しても選択は残る', () => {
    const s = run(place('a', 800), place('b', 600), { type: 'delete', id: 'a' });
    expect(s.selectedId).toBe('b');
  });

  test('select / deselect。存在しない段は選べない', () => {
    let s = run(place('a', 800), place('b', 600), { type: 'select', id: 'a' });
    expect(s.selectedId).toBe('a');
    s = editorReducer(s, { type: 'deselect' });
    expect(s.selectedId).toBeNull();
    expect(editorReducer(s, { type: 'select', id: 'zzz' }).selectedId).toBeNull();
  });

  test('reset：すべて初期状態に戻る', () => {
    const s = run(place('a', 800), { type: 'setBarCount', id: 'a', barCount: 3 }, { type: 'reset' });
    expect(s).toEqual(INITIAL_EDITOR_STATE);
  });
});
