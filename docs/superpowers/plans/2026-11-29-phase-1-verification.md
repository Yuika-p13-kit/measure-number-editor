# Phase 1 技術検証 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ローカルPDFを表示し、クリック／タップ位置に番号を置き、その番号を書き込んだPDFを画質を保ったまま出力できることを、自動テストと最小UIで確かめる。

**Architecture:** 配置データは常にPDFユーザー空間座標（pt）で持つ。画面→PDFの変換はPDF.jsの `PageViewport.convertToPdfPoint` / `convertToViewportPoint` に任せ、自前で行うのは「要素の表示サイズ→viewportピクセル」の拡縮だけ。出力はpdf-libで元PDFに `drawText` を重ねるだけで、元ページの内容ストリームには触れない。回転ページでは文字を `rotate: degrees(ページ回転)` で描き、表示上正立させる。

**Tech Stack:** TypeScript 7.0.2 / React 19.3.1 / Vite 8.4.0 / pdfjs-dist 6.5.438 / pdf-lib 1.17.1 / Vitest 5.1.2 / Playwright 1.65.1（Node v26.8.1）

**Spec:** [`docs/phase-1-design.md`](../../phase-1-design.md)（上位要件は [`docs/development-plan.md`](../../development-plan.md)）

## Global Constraints

- PDFデータをネットワークへ送信しない。外部API・解析・CDN読み込みを入れない（PDF.js workerもバンドルから読む）。
- 依存はすべて `--save-exact` でバージョン固定する（上記Tech Stackの値）。
- 書式の初期値：Times Roman（pdf-lib `StandardFonts.TimesRoman`）、10pt、黒 `rgb(0, 0, 0)`。
- 元PDFをラスタライズしない。ページ数・MediaBox・CropBox・`/Rotate` を維持する。
- X固定時、同一ページ内のX座標差は0.1pt以内。
- 配置の基準点は「表示上の文字列の左端・ベースライン」とする（Phase 1での決定。ADRに記録）。
- UI文言は日本語。Phase 1対象外（Undo/Redo、保存、自動加算、五線検出、PWA、公開デプロイ）は作らない。
- pdfjs-dist 6 では `PageViewport` クラスは値としてexportされていない。viewportは必ず `page.getViewport({ scale })` で得る。描画は `page.render({ canvas, viewport })`（`canvasContext` 指定は旧API）。実際の型定義（`node_modules/pdfjs-dist/types/`）で確認してから使うこと。

## Review Focus

1. **CropBoxの原点が(0,0)でないページ** — タップした位置にそのまま番号が出る（Task 2・3のテストで固定）。
2. **回転90°/270°ページ** — 番号が表示上正立し、タップ位置に出る（Task 3のテストで固定）。
3. **PDFでないファイル・壊れたPDF・パスワード付きPDFを選んだ** — 画面が壊れず「PDFを読み込めませんでした」と表示される（Task 4・5）。
4. **Times Romanで表現できない文字（例：`①`、全角数字`１２`）の入力** — 出力時に原因を示すエラーになり、黙って文字化けしない（Task 3）。
5. **拡大率変更直後・ページを素早く連続切替した直後のクリック** — 前の描画がキャンセルされ、現在のviewportで正しく変換される（Task 5のE2E）。

---

## File Structure

| ファイル | 責務 |
| --- | --- |
| `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx` | Vite/React/TS雛形、Vitest設定 |
| `src/pdf/types.ts` | `NumberPlacement`, `PdfPoint`, `TextStyle` 型と既定書式 |
| `src/pdf/coordinateTransform.ts` | 要素座標→viewport→PDF座標、逆変換、X固定 |
| `src/pdf/exportPdf.ts` | pdf-libで番号を書き込み `Uint8Array` を返す |
| `src/pdf/pdfDocument.ts` | Fileを読み、PDF.js document と pdf-lib用バイト列コピーを用意 |
| `src/pdf/renderPage.ts` | 1ページの描画とキャンセル |
| `src/App.tsx` | 検証用画面 |
| `test/fixtures/makeFixtures.ts` | テスト用合成PDF（pdf-libで生成） |
| `test/pdfjsNode.ts` | Node上でPDF.js（legacy build）を使うヘルパ |
| `e2e/phase1.spec.ts`, `playwright.config.ts` | ブラウザでの往復確認 |
| `docs/adr/0001-pdf-coordinate-handling.md`, `docs/phase-1-verification.md` | 判断記録と検証結果 |

---

### Task 1: 雛形・型・テスト用フィクスチャ

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`（仮）, `src/pdf/types.ts`, `test/fixtures/makeFixtures.ts`, `test/pdfjsNode.ts`
- Test: `test/fixtures/makeFixtures.test.ts`

**Interfaces:**
- Produces:
  - `src/pdf/types.ts`
    ```ts
    export type PdfPoint = { x: number; y: number };            // PDFユーザー空間(pt)
    export type RgbColor = { r: number; g: number; b: number };  // 0〜1
    export type FontName = 'TimesRoman';
    export type TextStyle = { font: FontName; fontSize: number; color: RgbColor };
    export type NumberPlacement = { id: string; pageIndex: number; text: string; x: number; y: number } & TextStyle;
    export const DEFAULT_TEXT_STYLE: TextStyle; // { font: 'TimesRoman', fontSize: 10, color: { r: 0, g: 0, b: 0 } }
    ```
  - `test/fixtures/makeFixtures.ts`
    ```ts
    export type FixturePageSpec = { mediaBox: [number, number, number, number]; cropBox?: [number, number, number, number]; rotate?: 0 | 90 | 180 | 270 };
    export function makeFixturePdf(pages: FixturePageSpec[]): Promise<Uint8Array>;
    export const MIXED_PAGES: FixturePageSpec[];
    ```
    各ページにベクター矩形（`drawRectangle`）を1つ描く（非ラスタライズ確認用）。`MIXED_PAGES` は次の4ページ：A4縦 `[0,0,595,842]`／A4横 `[0,0,842,595]`／A4縦 `rotate: 90`／`mediaBox [0,0,612,792]` + `cropBox [36,48,576,744]` + `rotate: 270`。
  - `test/pdfjsNode.ts`
    ```ts
    export function loadWithPdfjs(bytes: Uint8Array): Promise<PDFDocumentProxy>; // pdfjs-dist/legacy/build/pdf.mjs を使用
    ```

- [ ] **Step 1: 雛形を作る**

`npm create vite@latest . -- --template react-ts` 相当の構成を作り、依存をTech Stackの版で `--save-exact` 指定して入れる（追加: `pdfjs-dist pdf-lib`、dev: `vitest jsdom @playwright/test`）。scripts は `dev` / `build`（`tsc -b && vite build`）/ `typecheck`（`tsc -b --noEmit` 相当）/ `test`（`vitest run`）/ `e2e`（`playwright test`）。Vitestの既定環境は `node`、`src/**/*.test.ts(x)` と `test/**/*.test.ts` を対象にする。TypeScript 7.0.2 で `tsc -b` が通らない場合は、その旨と回避策をADR（Task 6）に書き、5系の最新版へ固定してよい。

- [ ] **Step 2: フィクスチャの失敗テストを書く**

```ts
test('MIXED_PAGES は指定どおりのボックスと回転を持つ', async () => {
  const doc = await PDFDocument.load(await makeFixturePdf(MIXED_PAGES));
  expect(doc.getPageCount()).toBe(4);
  expect(doc.getPage(2).getRotation().angle).toBe(90);
  const p4 = doc.getPage(3);
  expect(p4.getCropBox()).toEqual({ x: 36, y: 48, width: 540, height: 696 });
  expect(p4.getRotation().angle).toBe(270);
});

test('PDF.js(Node)で読める', async () => {
  const pdf = await loadWithPdfjs(await makeFixturePdf(MIXED_PAGES));
  expect(pdf.numPages).toBe(4);
  const vp = (await pdf.getPage(3)).getViewport({ scale: 1 }); // PDF.jsのgetPageは1始まり：3ページ目＝A4縦+rotate 90
  expect([vp.width, vp.height]).toEqual([842, 595]);
});
```

- [ ] **Step 3: 失敗を確認** — `npm test -- test/fixtures` → FAIL（モジュール未定義）

- [ ] **Step 4: `types.ts`・`makeFixtures.ts`・`pdfjsNode.ts` を実装**

PDF.jsの `getDocument` には `data: bytes.slice()` を渡す（移譲で元配列が使えなくなるのを防ぐ）。Nodeでworkerが要る場合は `GlobalWorkerOptions.workerSrc` に legacy の `pdf.worker.mjs` のパスを設定する。

- [ ] **Step 5: 通過を確認** — `npm test` → PASS、`npm run typecheck` と `npm run build` も成功

- [ ] **Step 6: Commit** — `git add -A && git commit -m "chore: scaffold vite app with pdf fixtures"`

---

### Task 2: 座標変換

**Files:**
- Create: `src/pdf/coordinateTransform.ts`
- Test: `src/pdf/coordinateTransform.test.ts`

**Interfaces:**
- Consumes: `PdfPoint`（Task 1）、`makeFixturePdf` / `MIXED_PAGES` / `loadWithPdfjs`（Task 1）
- Produces:
  ```ts
  export type ElementRect = { left: number; top: number; width: number; height: number }; // getBoundingClientRect() 相当
  export type ViewportLike = Pick<PageViewport, 'width' | 'height' | 'convertToPdfPoint' | 'convertToViewportPoint'>;
  export function clientToPdf(clientX: number, clientY: number, rect: ElementRect, viewport: ViewportLike): PdfPoint;
  export function pdfToElement(point: PdfPoint, rect: Pick<ElementRect, 'width' | 'height'>, viewport: ViewportLike): { left: number; top: number }; // 要素左上からのCSS px
  export function applyXLock(point: PdfPoint, lockedX: number | null): PdfPoint;
  ```
  `clientToPdf` は `(clientX - rect.left) * viewport.width / rect.width`（yも同様）でviewport座標にしてから `convertToPdfPoint`。`pdfToElement` はその逆。

- [ ] **Step 1: 失敗するテストを書く**（ページはすべて `MIXED_PAGES` をPDF.jsで読んだ実ページの `getViewport` を使う）

```ts
test.each([0, 1, 2, 3])('ページ%iで 要素→PDF→要素 の往復誤差が0.01px未満（scale 0.5/1/2.5、CSS表示はviewportの0.8倍）', ...);
// 各scaleで rect = { left: 20, top: 30, width: vp.width*0.8, height: vp.height*0.8 }、
// 要素内の5点（四隅付近と中央）を clientToPdf → pdfToElement して元の値と比較。

test('回転0のA4縦：要素左上はPDF(0,842)、左下はPDF(0,0)', ...);       // toBeCloseTo(…, 6)
test('rotate 90：要素の左上はPDF(0,0)に対応する', ...);
test('CropBox[36,48,576,744]+rotate 270：要素の中心はCropBox中心(306,396)に対応する', ...);
test('同じ要素座標は拡大率が変わっても同じPDF座標になる', ...);        // scale 1 と 2.5 で rect を比例させて比較、差 < 0.01pt
test('applyXLock：lockedX=120.25 ならyを保ったままxを置き換え、nullなら元の点を返す', ...);
test('X固定で置いた10点のx座標差は0.1pt以内', ...);                  // 異なるy/クリックXで clientToPdf→applyXLock、max-min <= 0.1
```

- [ ] **Step 2: 失敗を確認** — `npm test -- coordinateTransform` → FAIL

- [ ] **Step 3: `coordinateTransform.ts` を実装**

- [ ] **Step 4: 通過を確認** — `npm test -- coordinateTransform` → PASS

- [ ] **Step 5: Commit** — `git commit -m "feat: add viewport/pdf coordinate transform"`

---

### Task 3: PDF出力

**Files:**
- Create: `src/pdf/exportPdf.ts`
- Test: `src/pdf/exportPdf.test.ts`

**Interfaces:**
- Consumes: `NumberPlacement`, `DEFAULT_TEXT_STYLE`（Task 1）、フィクスチャ・`loadWithPdfjs`（Task 1）
- Produces:
  ```ts
  export class UnsupportedTextError extends Error { readonly text: string } // message: `「${text}」は ${font} で出力できない文字を含みます`
  export function exportPdf(sourceBytes: Uint8Array, placements: NumberPlacement[]): Promise<Uint8Array>;
  ```
  `sourceBytes` を変更しない。ページごとに `page.getRotation().angle` を読み、`drawText(text, { x, y, size, font, color, rotate: degrees(angle) })`。フォントは `embedFont(StandardFonts.TimesRoman)` を1回だけ。描画前に `font.encodeText(text)` で検査し、失敗したら `UnsupportedTextError`。`pageIndex` が範囲外なら `RangeError`。

- [ ] **Step 1: 失敗するテストを書く**

```ts
test('ページ数・MediaBox・CropBox・回転を維持する', ...);            // MIXED_PAGES の全ページで入力と出力を比較
test('元のベクター内容が残り、画像が増えない', ...);                // PDF.js getOperatorList: 出力にも constructPath があり、paintImageXObject 等の画像系OPSが0件
test('入力バイト列を変更しない', ...);                              // 呼び出し前のコピーと toEqual
test.each([0, 1, 2, 3])('ページ%iで 置いた番号がPDF.jsのテキスト抽出で指定位置・正立で出る', ...);
// placement { text: '12', x/y = 各ページのCropBox中心付近 }。出力を loadWithPdfjs → getTextContent。
// item.str === '12'、item.transform[4..5] が (x, y) と 0.1pt 以内。
// さらに Util.transform(viewport.transform, item.transform) の成分から、表示上のベースラインが水平（文字の向きが回転0と同じ）であることを確認。
test('書式は Times Roman 10pt 黒', ...);                            // getTextContent の fontName/styles で Times 系、高さ≈10
test('「①」「１２」は UnsupportedTextError（text付き）で拒否される', ...);
test('範囲外の pageIndex は RangeError', ...);
```

- [ ] **Step 2: 失敗を確認** — `npm test -- exportPdf` → FAIL

- [ ] **Step 3: `exportPdf.ts` を実装**

- [ ] **Step 4: 通過を確認** — `npm test -- exportPdf` → PASS。回転ページの位置テストが落ちる場合は `rotate` の符号・基準点を調整し、調整内容をTask 6のADRに書く。

- [ ] **Step 5: Commit** — `git commit -m "feat: export placements onto pdf with pdf-lib"`

---

### Task 4: PDF読み込みとページ描画

**Files:**
- Create: `src/pdf/pdfDocument.ts`, `src/pdf/renderPage.ts`
- Test: `src/pdf/pdfDocument.test.ts`

**Interfaces:**
- Consumes: フィクスチャ（Task 1）
- Produces:
  ```ts
  // pdfDocument.ts
  export class PdfLoadError extends Error {}   // message: 'PDFを読み込めませんでした'、cause に元エラー
  export type LoadedPdf = { pdfjs: PDFDocumentProxy; exportBytes: Uint8Array; fileName: string };
  export function loadPdfBytes(bytes: Uint8Array, fileName: string): Promise<LoadedPdf>;
  export function loadPdfFile(file: File): Promise<LoadedPdf>; // file.arrayBuffer() → loadPdfBytes
  export function configurePdfjsWorker(): void;               // GlobalWorkerOptions.workerSrc = (Vite ?url import の) worker URL。ブラウザ側でのみ呼ぶ
  // renderPage.ts
  export type RenderedPage = { viewport: PageViewport; cancel: () => void; done: Promise<void> };
  export function renderPage(doc: PDFDocumentProxy, pageIndex: number, scale: number, canvas: HTMLCanvasElement): Promise<RenderedPage>;
  ```
  `exportBytes` はPDF.jsへ渡す前に取った独立コピー。`renderPage` はcanvasの実ピクセルを `viewport × devicePixelRatio` にし、CSSサイズを `viewport.width/height` px にする。`cancel` は render task をキャンセルし、`page.cleanup()` を呼ぶ。キャンセルによる `RenderingCancelledException` は `done` で握りつぶす。

- [ ] **Step 1: 失敗するテストを書く**（Nodeで `loadPdfBytes` を対象。テスト内ではworkerを `test/pdfjsNode.ts` と同じ方法で設定）

```ts
test('exportBytes はPDF.js読み込み後も元と同じ内容で使える', ...);  // 元と toEqual、exportPdf(exportBytes, []) が成功
test('PDFでないバイト列は PdfLoadError（メッセージ「PDFを読み込めませんでした」）', ...);
test('パスワード付きPDFは PdfLoadError', ...);                       // pdf-lib では暗号化を作れないため、test/fixtures に小さな暗号化PDFを置くか、PasswordException を返すモックで代替
```

- [ ] **Step 2: 失敗を確認** — `npm test -- pdfDocument` → FAIL

- [ ] **Step 3: `pdfDocument.ts`・`renderPage.ts` を実装**（`renderPage` はTask 5のE2Eで検証する）

- [ ] **Step 4: 通過を確認** — `npm test` と `npm run typecheck` → PASS

- [ ] **Step 5: Commit** — `git commit -m "feat: load local pdf and render single page"`

---

### Task 5: 検証用画面とE2E

**Files:**
- Modify: `src/App.tsx`, `src/main.tsx`
- Create: `src/App.css`, `playwright.config.ts`, `e2e/phase1.spec.ts`, `e2e/fixtures/mixed.pdf`（`makeFixturePdf(MIXED_PAGES)` を書き出す `npm run fixtures` スクリプトで生成しコミット）

**Interfaces:**
- Consumes: Task 2〜4のすべて、`DEFAULT_TEXT_STYLE`
- Produces: 画面要素（E2Eが使う）
  - `<input type="file" accept="application/pdf" aria-label="PDFを選択">`
  - ボタン「前のページ」「次のページ」、表示「n / N ページ」
  - `<select aria-label="拡大率">`：50% / 100% / 150% / 250%（既定100%）
  - `<input aria-label="番号" >`（既定 `1`。配置ごとに整数なら+1）、チェックボックス「X座標を固定」（オンにした時点の直前の配置のxを固定値にする）
  - canvas を包む `data-testid="page-surface"` 要素。`pointerdown` で `clientToPdf`（→X固定時 `applyXLock`）し配置を追加。配置は `pdfToElement` で絶対配置した `data-testid="placement"` の要素として表示（基準点＝左端ベースライン）
  - ボタン「PDFを出力」：`exportPdf` → Blob → `<a download="{元名}-numbered.pdf">`。Web Share API（`navigator.canShare({ files })`）が使えるならボタン「共有」も出す
  - エラーは `role="alert"` に表示（`PdfLoadError` / `UnsupportedTextError` のmessage）
  - ページ切替・拡大率変更時は前の `RenderedPage.cancel()` を呼んでから描画する

- [ ] **Step 1: 失敗するE2Eを書く**（Chromium と WebKit の2プロジェクト。`webServer` は `npm run dev`）

```ts
test('100%でクリックした位置に番号が出て、出力PDFの同位置に書かれる', ...);
// mixed.pdf を読み込み、page-surface の (100, 200) をクリック → placement が (100, 200) 付近（±1px）に表示。
// 「PDFを出力」でダウンロードしたPDFを pdf-lib で開き、ページ数4を確認。
// さらにNode側の loadWithPdfjs + getTextContent で '1' の位置を、同じクリックをテスト内で clientToPdf した値と0.1pt以内で比較。
test('拡大率を250%に変えても、表示済みの番号は同じPDF位置に追従し、新しいクリックも正しく変換される', ...);
test('4ページ目（CropBox+270°）でもクリック位置と表示・出力が一致する', ...);
test('X固定で3回クリックすると出力のx座標差が0.1pt以内', ...);
test('次のページを素早く5回押してもコンソールエラーが出ず、最後のページが表示される', ...);
test('PDFでないファイルを選ぶと「PDFを読み込めませんでした」が表示される', ...);
test('番号に「①」を入れて出力するとエラー表示になる', ...);
test('操作中、localhost以外へのリクエストが1件もない', ...);         // page.on('request') で収集
```

- [ ] **Step 2: 失敗を確認** — `npx playwright install chromium webkit` の後 `npm run e2e` → FAIL

- [ ] **Step 3: `App.tsx` を実装**（見た目は最小限。タッチ対応のため `pointerdown` を使い、`page-surface` に `touch-action: manipulation`）

- [ ] **Step 4: 通過を確認** — `npm run e2e`、`npm test`、`npm run build` → すべてPASS

- [ ] **Step 5: Commit** — `git commit -m "feat: add phase 1 verification screen with e2e"`

---

### Task 6: 判断記録と検証結果

**Files:**
- Create: `docs/adr/0001-pdf-coordinate-handling.md`, `docs/phase-1-verification.md`
- Modify: `README.md`（開発状況と `npm` コマンド）

**Interfaces:**
- Consumes: Task 1〜5の結果

- [ ] **Step 1: ADRを書く** — 背景／決定（PDFユーザー空間で保持、PDF.js viewport APIで変換、基準点は左端ベースライン、回転ページは `rotate: degrees(angle)`、exportBytesの別コピー）／却下案（自前の行列計算、canvasへのラスタ合成）／Task 1・3で起きた調整があればその内容。

- [ ] **Step 2: 検証結果を書く** — 設計案「確認方法と完了条件」1〜6の各項目について、結果（合格／未確認）と根拠（テスト名・コマンド）を表にする。5（iPad Safari）と6（forScore）は「未確認：ユーザー実機で確認待ち」とし、確認手順（`npm run dev -- --host` でLAN公開しiPadから開く、ファイル選択→タップ→出力/共有→forScoreで開く）を書く。

- [ ] **Step 3: 最終確認** — `npm run typecheck && npm test && npm run build && npm run e2e` → すべて成功

- [ ] **Step 4: Commit** — `git commit -m "docs: record phase 1 decisions and verification results"`
