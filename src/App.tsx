import { useEffect, useMemo, useReducer, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import type { PageViewport } from 'pdfjs-dist';
import { applyXLock, clientToPdf, pdfToElement } from './pdf/coordinateTransform.ts';
import { exportPdf } from './pdf/exportPdf.ts';
import { toUserMessage } from './errors.ts';
import { computeNumbers } from './numbering/computeNumbers.ts';
import { editorReducer, INITIAL_EDITOR_STATE } from './numbering/editorReducer.ts';
import { MissingBarCountError, toPlacements } from './numbering/toPlacements.ts';
import { createLatestOnly } from './pdf/latestOnly.ts';
import { loadPdfFile, type LoadedPdf } from './pdf/pdfDocument.ts';
import { renderPage } from './pdf/renderPage.ts';
import { DEFAULT_TEXT_STYLE, type PdfPoint } from './pdf/types.ts';
import { baselineOffsetEm, measureFontMetricsEm, PLACEMENT_FONT_FAMILY } from './ui/baseline.ts';
import './App.css';

const SCALES = [0.5, 1, 1.5, 2.5];

let placementSeq = 0;
/** iPadのLAN接続（非secure context）では crypto.randomUUID が無いため連番で採番する。 */
const nextPlacementId = () => `n${++placementSeq}`;

/** 入力欄の文字列を数値にする。空なら null、数でなければ NaN（reducer が受け付けない）。 */
function parseCount(text: string): number | null {
  const t = text.normalize('NFKC').trim();
  return t === '' ? null : Number(t);
}

function outputFileName(name: string): string {
  return `${name.replace(/\.pdf$/i, '')}-numbered.pdf`;
}

/** 計測できないときの近似値（Times New Roman の ascent 0.891・descent 0.216 から計算）。 */
const FALLBACK_BASELINE_OFFSET_EM = baselineOffsetEm(0.891, 0.216);

/** 画面の番号の行ボックス下端を、ベースラインまで下げる量（em）。フォントの読み込み後に実測する。 */
function useBaselineOffsetEm(): number {
  const [offset, setOffset] = useState(FALLBACK_BASELINE_OFFSET_EM);
  useEffect(() => {
    let alive = true;
    void document.fonts.ready.then(() => {
      const m = measureFontMetricsEm(PLACEMENT_FONT_FAMILY);
      if (alive && m) setOffset(baselineOffsetEm(m.ascentEm, m.descentEm));
    });
    return () => {
      alive = false;
    };
  }, []);
  return offset;
}

export default function App() {
  const baselineOffset = useBaselineOffsetEm();
  const [doc, setDoc] = useState<LoadedPdf | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [viewport, setViewport] = useState<PageViewport | null>(null);
  const [renderedRatio, setRenderedRatio] = useState<number | null>(null);
  const [editor, dispatch] = useReducer(editorReducer, INITIAL_EDITOR_STATE);
  const [xLocked, setXLocked] = useState(false);
  const [lockAnchor, setLockAnchor] = useState<{ pageIndex: number; point: PdfPoint } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareFile, setShareFile] = useState<File | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  /** 表示中のdocument。差し替え時に前のものを確実に解放するため、stateとは別に持つ。 */
  const docRef = useRef<LoadedPdf | null>(null);
  /** 素早く続けて選んだとき、最後に選んだファイルの読み込みだけを採用する。 */
  const [runLoad] = useState(() => createLatestOnly<LoadedPdf>((stale) => void stale.destroy()));
  const canvasHostRef = useRef<HTMLDivElement>(null);

  // 現在ページだけを描画する。ページ・拡大率が変わるたびに前の描画を中止し、canvasを作り直す。
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!doc || !host) return;
    let disposed = false;
    let cancel: (() => void) | null = null;
    const canvas = document.createElement('canvas');
    host.replaceChildren(canvas);
    setViewport(null);
    renderPage(doc.pdfjs, pageIndex, scale, canvas)
      .then((rendered) => {
        cancel = rendered.cancel;
        if (disposed) {
          rendered.cancel();
          return;
        }
        setViewport(rendered.viewport);
        setRenderedRatio(rendered.ratio);
        return rendered.done;
      })
      .catch((e: unknown) => {
        if (!disposed) setError(toUserMessage('render', e));
      });
    return () => {
      disposed = true;
      cancel?.();
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [doc, pageIndex, scale]);

  async function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // 同じファイルを選び直しても change が来るよう、選択を空に戻す
    e.target.value = '';
    if (!file) return;
    setError(null);
    setShareFile(null);
    try {
      const result = await runLoad(loadPdfFile(file));
      if (!result.latest) return;
      const loaded = result.value;
      void docRef.current?.destroy();
      docRef.current = loaded;
      setDoc(loaded);
      setPageIndex(0);
      dispatch({ type: 'reset' });
      setLockAnchor(null);
    } catch (e) {
      setError(toUserMessage('load', e));
    }
  }

  // pointerdown ではなく click で置く。タッチのスクロール・ピンチは pointercancel になり click が来ないため。
  function onSurfaceClick(e: MouseEvent<HTMLDivElement>) {
    if (!doc || !viewport || !surfaceRef.current) return;
    setError(null);
    const raw = clientToPdf(e.clientX, e.clientY, surfaceRef.current.getBoundingClientRect(), viewport);
    const point = xLocked ? applyXLock(raw, lockSource, viewport.rotation) : raw;
    if (xLocked && !lockSource) setLockAnchor({ pageIndex, point });
    dispatch({
      type: 'place',
      mark: { id: nextPlacementId(), pageIndex, x: point.x, y: point.y, ...DEFAULT_TEXT_STYLE },
      geometry: doc.pageGeometry,
    });
  }

  function onMarkClick(e: MouseEvent<HTMLButtonElement>, id: string) {
    // 番号のタップは選択だけにし、下の楽譜に新しい段を置かない
    e.stopPropagation();
    setError(null);
    dispatch({ type: 'select', id });
  }

  function onXLockChange(checked: boolean) {
    setXLocked(checked);
    setLockAnchor(null);
  }

  /**
   * 現在ページのX固定の基準点。そのページで決めた基準点があればそれを、なければ
   * そのページの最後の配置を使う。どちらもなければ次の配置が基準点になる。
   * ページ間の引き継ぎはPhase 3で扱うため、別ページの基準点は使わない。
   */
  function currentLockSource(): PdfPoint | null {
    if (!xLocked) return null;
    if (lockAnchor?.pageIndex === pageIndex) return lockAnchor.point;
    // 「最後」は楽譜上の順番ではなく、置いた順の最後
    const last = editor.marks.findLast((p) => p.pageIndex === pageIndex);
    return last ? { x: last.x, y: last.y } : null;
  }
  const lockSource = currentLockSource();

  async function onExport() {
    if (!doc) return;
    setError(null);
    try {
      const bytes = await exportPdf(doc.exportBytes, toPlacements(numbering));
      const name = outputFileName(doc.fileName);
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      const file = new File([blob], name, { type: 'application/pdf' });
      setShareFile(navigator.canShare?.({ files: [file] }) ? file : null);
    } catch (e) {
      setError(toUserMessage('export', e));
      if (e instanceof MissingBarCountError) {
        setPageIndex(e.mark.pageIndex);
        dispatch({ type: 'select', id: e.mark.id });
      }
    }
  }

  async function onShare() {
    if (!shareFile) return;
    setError(null);
    try {
      await navigator.share({ files: [shareFile] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(toUserMessage('share', e));
    }
  }

  const pageCount = doc?.pdfjs.numPages ?? 0;
  const numbering = useMemo(() => computeNumbers(editor.marks, doc?.pageGeometry ?? []), [editor.marks, doc]);

  // Esc で選択を外す（入力欄にフォーカスがあっても効く）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dispatch({ type: 'deselect' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function goToPage(index: number) {
    setError(null);
    dispatch({ type: 'deselect' });
    setPageIndex(Math.min(Math.max(index, 0), Math.max(pageCount - 1, 0)));
  }
  const selected = editor.marks.find((m) => m.id === editor.selectedId) ?? null;
  const selectedNumber = selected ? numbering.numbers.get(selected.id) ?? null : null;
  /** 選択中の段（なければ楽譜上の最後の段）の次に来る番号 */
  const nextNumber = (() => {
    const base = selected ?? numbering.ordered.at(-1);
    if (!base) return '1';
    const n = numbering.numbers.get(base.id);
    return n != null && base.barCount !== null ? String(n + base.barCount) : '?';
  })();
  const surfaceSize = viewport ? { width: viewport.width, height: viewport.height } : null;

  return (
    <main className="app">
      <header className="toolbar">
        <label className="file">
          <span>PDFを選択</span>
          <input type="file" accept="application/pdf" aria-label="PDFを選択" onChange={onFileChange} />
        </label>
        {doc && (
          <>
            <button type="button" disabled={pageIndex === 0} onClick={() => goToPage(pageIndex - 1)}>
              前のページ
            </button>
            <span>{`${pageIndex + 1} / ${pageCount} ページ`}</span>
            <button type="button" disabled={pageIndex >= pageCount - 1} onClick={() => goToPage(pageIndex + 1)}>
              次のページ
            </button>
            <select aria-label="拡大率" value={scale} onChange={(e) => {
                setError(null);
                setScale(Number(e.target.value));
              }}>
              {SCALES.map((s) => (
                <option key={s} value={s}>{`${s * 100}%`}</option>
              ))}
            </select>
            <span>
              次の番号: <output data-testid="next-number">{nextNumber}</output>
            </span>
            <label>
              この段の小節数{' '}
              <input
                aria-label="この段の小節数"
                type="number"
                inputMode="numeric"
                min={1}
                size={4}
                disabled={!selected}
                value={selected?.barCount ?? ''}
                onChange={(e) => selected && dispatch({ type: 'setBarCount', id: selected.id, barCount: parseCount(e.target.value) })}
              />
            </label>
            <label>
              <input type="checkbox" checked={xLocked} onChange={(e) => onXLockChange(e.target.checked)} /> X座標を固定
            </label>
            <button type="button" onClick={onExport}>PDFを出力</button>
            {shareFile && <button type="button" onClick={onShare}>共有</button>}
          </>
        )}
      </header>
      {selected && (
        <div className="edit-panel" data-testid="edit-panel">
          <span>{`選択中: ${selected.pageIndex + 1}ページ目の段（番号 ${selectedNumber ?? '?'}）`}</span>
          <label>
            <input
              type="checkbox"
              checked={selected.startNumber !== null}
              onChange={(e) =>
                dispatch({ type: 'setStartNumber', id: selected.id, startNumber: e.target.checked ? selectedNumber ?? 1 : null })
              }
            />{' '}
            番号を指定する
          </label>
          <input
            aria-label="開始番号"
            type="number"
            inputMode="numeric"
            min={0}
            size={4}
            disabled={selected.startNumber === null}
            value={selected.startNumber ?? ''}
            onChange={(e) => {
              const n = parseCount(e.target.value);
              if (n !== null) dispatch({ type: 'setStartNumber', id: selected.id, startNumber: n });
            }}
          />
          <button type="button" onClick={() => dispatch({ type: 'delete', id: selected.id })}>
            削除
          </button>
          <button type="button" aria-label="選択を解除" onClick={() => dispatch({ type: 'deselect' })}>
            ×
          </button>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      {doc && (
        <div className="viewer">
          <div
            ref={surfaceRef}
            className="page-surface"
            data-testid="page-surface"
            data-rendered={viewport ? 'true' : 'false'}
            data-scale={viewport ? String(scale) : undefined}
            data-render-ratio={viewport && renderedRatio !== null ? String(renderedRatio) : undefined}
            onClick={onSurfaceClick}
          >
            <div ref={canvasHostRef} />
            {viewport && surfaceSize &&
              editor.marks
                .filter((p) => p.pageIndex === pageIndex)
                .map((p) => {
                  const pos = pdfToElement(p, surfaceSize, viewport);
                  const n = numbering.numbers.get(p.id);
                  const text = n == null ? '?' : String(n);
                  const fontPx = p.fontSize * scale;
                  return (
                    <div
                      key={p.id}
                      className="placement"
                      data-testid="placement"
                      data-pdf-x={p.x}
                      data-pdf-y={p.y}
                      data-undetermined={n == null ? 'true' : undefined}
                      style={{ left: pos.left, top: pos.top }}
                    >
                      {/* 当たり判定は文字より広く、最低 32×32 px にする（iPad の指で選べるように） */}
                      <button
                        type="button"
                        className="mark"
                        data-testid="mark"
                        aria-label={`${text}の段`}
                        aria-pressed={p.id === editor.selectedId}
                        style={{
                          left: -8,
                          top: -fontPx - 8,
                          width: Math.max(32, text.length * fontPx * 0.5 + 16),
                          height: Math.max(32, fontPx + 16),
                        }}
                        onClick={(e) => onMarkClick(e, p.id)}
                      />
                      <span
                        style={{
                          fontSize: p.fontSize * scale,
                          fontFamily: PLACEMENT_FONT_FAMILY,
                          transform: `translateY(${baselineOffset}em)`,
                        }}
                      >
                        {text}
                      </span>
                    </div>
                  );
                })}
            {xLocked && lockSource && viewport && surfaceSize && (
              <div className="guide" style={{ left: pdfToElement(lockSource, surfaceSize, viewport).left }} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
