import { isLastInOrder } from './computeNumbers.ts';
import type { PageGeometry, SystemMark } from './types.ts';

export type EditorState = {
  /** 置いた順に並ぶ段（番号の順番は computeNumbers が決める） */
  marks: SystemMark[];
  selectedId: string | null;
  /** 直前に入力した小節数。楽譜上の最後に置いた段をこの値で埋める。 */
  lastBarCount: number | null;
};

export const INITIAL_EDITOR_STATE: EditorState = { marks: [], selectedId: null, lastBarCount: null };

export type EditorAction =
  | { type: 'place'; mark: Omit<SystemMark, 'barCount' | 'startNumber'>; geometry: PageGeometry[] }
  | { type: 'select'; id: string }
  | { type: 'deselect' }
  | { type: 'setBarCount'; id: string; barCount: number | null }
  | { type: 'setStartNumber'; id: string; startNumber: number | null }
  | { type: 'delete'; id: string }
  | { type: 'reset' };

const isInt = (n: number, min: number) => Number.isInteger(n) && n >= min;

function update(state: EditorState, id: string, patch: Partial<SystemMark>): EditorState {
  return { ...state, marks: state.marks.map((m) => (m.id === id ? { ...m, ...patch } : m)) };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'place': {
      const draft: SystemMark = { ...action.mark, barCount: null, startNumber: null };
      // 途中に足した段は空にする。推測の値が入ると、後ろの番号が気づかれないまま変わるため
      const barCount = isLastInOrder(draft, state.marks, action.geometry) ? state.lastBarCount : null;
      return { ...state, marks: [...state.marks, { ...draft, barCount }], selectedId: draft.id };
    }
    case 'select':
      return state.marks.some((m) => m.id === action.id) ? { ...state, selectedId: action.id } : state;
    case 'deselect':
      return { ...state, selectedId: null };
    case 'setBarCount': {
      const { barCount } = action;
      if (barCount !== null && !isInt(barCount, 1)) return state;
      const next = update(state, action.id, { barCount });
      return barCount === null ? next : { ...next, lastBarCount: barCount };
    }
    case 'setStartNumber':
      if (action.startNumber !== null && !isInt(action.startNumber, 0)) return state;
      return update(state, action.id, { startNumber: action.startNumber });
    case 'delete':
      return {
        ...state,
        marks: state.marks.filter((m) => m.id !== action.id),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      };
    case 'reset':
      return INITIAL_EDITOR_STATE;
  }
}
