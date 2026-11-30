import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import type { PageViewport } from 'pdfjs-dist';
import { applyXLock, clientToPdf, pdfToElement } from './pdf/coordinateTransform.ts';
import { exportPdf, UnsupportedTextError } from './pdf/exportPdf.ts';
import { toUserMessage } from './errors.ts';
import { createLatestOnly } from './pdf/latestOnly.ts';
import { loadPdfFile, type LoadedPdf } from './pdf/pdfDocument.ts';
import { renderPage } from './pdf/renderPage.ts';
import { canEncodeText, normalizeNumberText } from './pdf/textSupport.ts';
import { DEFAULT_TEXT_STYLE, type NumberPlacement, type PdfPoint } from './pdf/types.ts';
import { baselineOffsetEm, measureFontMetricsEm, PLACEMENT_FONT_FAMILY } from './ui/baseline.ts';
import './App.css';

const SCALES = [0.5, 1, 1.5, 2.5];

let placementSeq = 0;
/** iPadのLAN接続（非secure context）では crypto.randomUUID が無いため連番で採番する。 */
const nextPlacementId = () => `n${++placementSeq}`;

function nextNumberText(text: string): string {
  return /^\d+$/.test(text) ? String(Number(text) + 1) : text;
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
  const [placements, setPlacements] = useState<NumberPlacement[]>([]);
  const [numberText, setNumberText] = useState('1');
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
      setPlacements([]);
      setLockAnchor(null);
      setNumberText('1');
    } catch (e) {
      setError(toUserMessage('load', e));
    }
  }

  // pointerdown ではなく click で置く。タッチのスクロール・ピンチは pointercancel になり click が来ないため。
  function onSurfaceClick(e: MouseEvent<HTMLDivElement>) {
    if (!viewport || !surfaceRef.current) return;
    const text = normalizeNumberText(numberText);
    if (!text) return;
    // 書き出せない文字はここで止める（Phase 1には削除機能がなく、出力時に気づいても直せないため）
    if (!canEncodeText(text, DEFAULT_TEXT_STYLE.font)) {
      setError(new UnsupportedTextError(text, DEFAULT_TEXT_STYLE.font).message);
      return;
    }
    setError(null);
    const raw = clientToPdf(e.clientX, e.clientY, surfaceRef.current.getBoundingClientRect(), viewport);
    const point = xLocked ? applyXLock(raw, lockSource, viewport.rotation) : raw;
    if (xLocked && !lockSource) setLockAnchor({ pageIndex, point });
    setPlacements((prev) => [
      ...prev,
      { id: nextPlacementId(), pageIndex, text, x: point.x, y: point.y, ...DEFAULT_TEXT_STYLE },
    ]);
    setNumberText(nextNumberText(text));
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
    const last = placements.findLast((p) => p.pageIndex === pageIndex);
    return last ? { x: last.x, y: last.y } : null;
  }
  const lockSource = currentLockSource();

  async function onExport() {
    if (!doc) return;
    setError(null);
    try {
      const bytes = await exportPdf(doc.exportBytes, placements);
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

  function goToPage(index: number) {
    setError(null);
    setPageIndex(Math.min(Math.max(index, 0), Math.max(pageCount - 1, 0)));
  }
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
            <label>
              番号 <input aria-label="番号" value={numberText} size={4} onChange={(e) => setNumberText(e.target.value)} />
            </label>
            <label>
              <input type="checkbox" checked={xLocked} onChange={(e) => onXLockChange(e.target.checked)} /> X座標を固定
            </label>
            <button type="button" onClick={onExport}>PDFを出力</button>
            {shareFile && <button type="button" onClick={onShare}>共有</button>}
          </>
        )}
      </header>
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
              placements
                .filter((p) => p.pageIndex === pageIndex)
                .map((p) => {
                  const pos = pdfToElement(p, surfaceSize, viewport);
                  return (
                    <div
                      key={p.id}
                      className="placement"
                      data-testid="placement"
                      data-pdf-x={p.x}
                      data-pdf-y={p.y}
                      style={{ left: pos.left, top: pos.top }}
                    >
                      <span
                        style={{
                          fontSize: p.fontSize * scale,
                          fontFamily: PLACEMENT_FONT_FAMILY,
                          transform: `translateY(${baselineOffset}em)`,
                        }}
                      >
                        {p.text}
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
