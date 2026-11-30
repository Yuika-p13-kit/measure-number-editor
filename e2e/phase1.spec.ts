import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { loadWithPdfjs } from '../test/pdfjsNode.ts';
import { clientToPdf } from '../src/pdf/coordinateTransform.ts';
import { makeFixturePdf } from '../test/fixtures/makeFixtures.ts';

const MIXED = new URL('./fixtures/mixed.pdf', import.meta.url).pathname;
const NOT_PDF = new URL('./fixtures/not-a-pdf.pdf', import.meta.url).pathname;

async function openMixed(page: Page) {
  await page.goto('/');
  await page.getByLabel('PDFを選択').setInputFiles(MIXED);
  await expect(page.getByText('1 / 4 ページ')).toBeVisible();
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
}

async function surfaceBox(page: Page) {
  const box = await page.getByTestId('page-surface').boundingBox();
  if (!box) throw new Error('page-surface が見えません');
  return box;
}

/** fixtureをNodeのPDF.jsで開き、画面と同じ条件で要素座標→PDF座標を計算する。 */
async function expectedPdfPoint(pageNo: number, scale: number, ex: number, ey: number, box: { width: number; height: number }) {
  const pdf = await loadWithPdfjs(new Uint8Array(await readFile(MIXED)));
  const vp = (await pdf.getPage(pageNo)).getViewport({ scale });
  return clientToPdf(ex, ey, { left: 0, top: 0, width: box.width, height: box.height }, vp);
}

async function exportAndReadText(page: Page, pageNo: number) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDFを出力' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('mixed-numbered.pdf');
  const bytes = new Uint8Array(await readFile(await file.path()));
  const pdf = await loadWithPdfjs(bytes);
  expect(pdf.numPages).toBe(4);
  const tc = await (await pdf.getPage(pageNo)).getTextContent();
  return tc.items.flatMap((it) => ('str' in it && it.str.trim() ? [{ str: it.str, x: it.transform[4], y: it.transform[5] }] : []));
}

async function placementOffsets(page: Page) {
  const box = await surfaceBox(page);
  const els = await page.getByTestId('placement').all();
  return Promise.all(
    els.map(async (el) => {
      const b = (await el.boundingBox())!;
      return { left: b.x - box.x, top: b.y - box.y };
    }),
  );
}

test('100%でクリックした位置に番号が出て、出力PDFの同位置に書かれる', async ({ page }) => {
  await openMixed(page);
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 200 } });
  const [pos] = await placementOffsets(page);
  expect(Math.abs(pos.left - 100)).toBeLessThanOrEqual(1);
  expect(Math.abs(pos.top - 200)).toBeLessThanOrEqual(1);
  // 回転0のA4縦・100%：要素(100,200) → PDF(100, 842-200)
  const items = await exportAndReadText(page, 1);
  expect(items).toHaveLength(1);
  expect(items[0].str).toBe('1');
  expect(Math.abs(items[0].x - 100)).toBeLessThanOrEqual(0.1);
  expect(Math.abs(items[0].y - 642)).toBeLessThanOrEqual(0.1);
});

test('拡大率を250%に変えても、表示済みの番号は同じPDF位置に追従し、新しいクリックも正しく変換される', async ({ page }) => {
  await openMixed(page);
  await page.getByTestId('page-surface').click({ position: { x: 80, y: 120 } });
  await page.getByLabel('拡大率').selectOption('2.5');
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-scale', '2.5');
  const [moved] = await placementOffsets(page);
  expect(Math.abs(moved.left - 200)).toBeLessThanOrEqual(1);
  expect(Math.abs(moved.top - 300)).toBeLessThanOrEqual(1);

  await page.getByTestId('page-surface').click({ position: { x: 500, y: 900 } });
  const box = await surfaceBox(page);
  const expected = await expectedPdfPoint(1, 2.5, 500, 900, box);
  const items = await exportAndReadText(page, 1);
  const second = items.find((i) => i.str === '2')!;
  expect(Math.abs(second.x - expected.x)).toBeLessThanOrEqual(0.1);
  expect(Math.abs(second.y - expected.y)).toBeLessThanOrEqual(0.1);
});

test('4ページ目（CropBox+270°）でもクリック位置と表示・出力が一致する', async ({ page }) => {
  await openMixed(page);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '次のページ' }).click();
  await expect(page.getByText('4 / 4 ページ')).toBeVisible();
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
  await page.getByTestId('page-surface').click({ position: { x: 150, y: 300 } });
  const [pos] = await placementOffsets(page);
  expect(Math.abs(pos.left - 150)).toBeLessThanOrEqual(1);
  expect(Math.abs(pos.top - 300)).toBeLessThanOrEqual(1);
  const expected = await expectedPdfPoint(4, 1, 150, 300, await surfaceBox(page));
  const items = await exportAndReadText(page, 4);
  expect(items).toHaveLength(1);
  expect(Math.abs(items[0].x - expected.x)).toBeLessThanOrEqual(0.1);
  expect(Math.abs(items[0].y - expected.y)).toBeLessThanOrEqual(0.1);
});

test('X固定で3回クリックすると出力のx座標差が0.1pt以内', async ({ page }) => {
  await openMixed(page);
  const surface = page.getByTestId('page-surface');
  await surface.click({ position: { x: 60, y: 100 } });
  await page.getByLabel('X座標を固定').check();
  await surface.click({ position: { x: 73, y: 250 } });
  await surface.click({ position: { x: 52, y: 400 } });
  const items = await exportAndReadText(page, 1);
  expect(items.map((i) => i.str)).toEqual(['1', '2', '3']);
  const xs = items.map((i) => i.x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(0.1);
});

test('ページを素早く連続切替してもコンソールエラーが出ず、最後のページが表示される', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openMixed(page);
  const next = page.getByRole('button', { name: '次のページ' });
  const prev = page.getByRole('button', { name: '前のページ' });
  for (const b of [next, next, next, prev, prev, next, next]) await b.click({ delay: 0 });
  await expect(page.getByText('4 / 4 ページ')).toBeVisible();
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
  const box = await surfaceBox(page);
  expect(Math.round(box.width)).toBe(696);
  expect(Math.round(box.height)).toBe(540);
  expect(errors).toEqual([]);
});

test('PDFでないファイルを選ぶと「PDFを読み込めませんでした」が表示される', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('PDFを選択').setInputFiles(NOT_PDF);
  await expect(page.getByRole('alert')).toHaveText('PDFを読み込めませんでした');
});

test('書き出せない文字（♪）は配置しようとした時点でエラーになり、置かれない', async ({ page }) => {
  await openMixed(page);
  await page.getByLabel('番号').fill('♪');
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 100 } });
  await expect(page.getByRole('alert')).toHaveText('「♪」は TimesRoman で出力できない文字を含みます');
  await expect(page.getByTestId('placement')).toHaveCount(0);
  // 直したら置けて、エラーも消える
  await page.getByLabel('番号').fill('5');
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 100 } });
  await expect(page.getByTestId('placement')).toHaveCount(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('全角数字は半角にして置かれ、そのまま出力できる', async ({ page }) => {
  await openMixed(page);
  await page.getByLabel('番号').fill('１２');
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 100 } });
  await expect(page.getByTestId('placement')).toHaveText('12');
  await expect(page.getByLabel('番号')).toHaveValue('13');
  const items = await exportAndReadText(page, 1);
  expect(items.map((i) => i.str)).toEqual(['12']);
});

test('操作中、localhost以外へのリクエストが1件もない', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && !['blob:', 'data:'].includes(url.protocol)) external.push(r.url());
  });
  await openMixed(page);
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 100 } });
  await exportAndReadText(page, 1);
  expect(external).toEqual([]);
});

test.describe('タッチ操作', () => {
  test.use({ hasTouch: true });

  test('タップすると番号が置かれる', async ({ page }) => {
    await openMixed(page);
    const box = await surfaceBox(page);
    await page.touchscreen.tap(box.x + 120, box.y + 160);
    const [pos] = await placementOffsets(page);
    expect(Math.abs(pos.left - 120)).toBeLessThanOrEqual(1);
    expect(Math.abs(pos.top - 160)).toBeLessThanOrEqual(1);
  });

  test('スクロールやピンチで中断されたタッチ（pointercancel）では番号が置かれない', async ({ page }) => {
    await openMixed(page);
    const surface = page.getByTestId('page-surface');
    const box = await surfaceBox(page);
    const init = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: box.x + 50, clientY: box.y + 50 };
    await surface.dispatchEvent('pointerdown', init);
    await surface.dispatchEvent('pointermove', { ...init, clientY: box.y + 150 });
    await surface.dispatchEvent('pointercancel', init);
    await expect(page.getByTestId('placement')).toHaveCount(0);
    await expect(page.getByLabel('番号')).toHaveValue('1');
  });
});

test('X固定の基準点は別のページへ持ち越さない（回転ページでもタップ位置に置かれる）', async ({ page }) => {
  await openMixed(page);
  const surface = page.getByTestId('page-surface');
  await surface.click({ position: { x: 60, y: 100 } });
  await page.getByLabel('X座標を固定').check();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '次のページ' }).click();
  await expect(page.getByText('3 / 4 ページ')).toBeVisible();
  await expect(surface).toHaveAttribute('data-rendered', 'true');
  await surface.click({ position: { x: 60, y: 200 } });
  await surface.click({ position: { x: 75, y: 400 } });
  const [first, second] = await placementOffsets(page);
  expect(Math.abs(first.left - 60)).toBeLessThanOrEqual(1);
  expect(Math.abs(second.left - 60)).toBeLessThanOrEqual(1);
  // 1ページ目へ戻ると、そのページの最後の配置が基準点になる
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '前のページ' }).click();
  await expect(surface).toHaveAttribute('data-rendered', 'true');
  await surface.click({ position: { x: 90, y: 300 } });
  const offsets = await placementOffsets(page);
  expect(Math.abs(offsets[1].left - 60)).toBeLessThanOrEqual(1);
});

/** canvasの中で暗い画素（fixtureの枠線など）の数を数える。0なら楽譜が描けていない。 */
async function canvasDarkPixels(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid=page-surface] canvas') as HTMLCanvasElement | null;
    if (!c || c.width === 0) return 0;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i] < 200) dark++;
    return dark;
  });
}

test('ページ本体がcanvasに描画される', async ({ page }) => {
  await openMixed(page);
  await expect.poll(() => canvasDarkPixels(page)).toBeGreaterThan(0);
});

test('最新の組み込みAPIがない少し古いSafari相当でも、ページ本体が描画される', async ({ page }) => {
  // iPadOSのSafariは更新が遅れがちなので、PDF.js通常版が前提とする新しいAPIを消して確認する
  await page.addInitScript(() => {
    const drop = (o: object, k: string) => { try { delete (o as Record<string, unknown>)[k]; } catch { /* 読み取り専用なら無視 */ } };
    for (const C of [Map, WeakMap]) { drop(C.prototype, 'getOrInsertComputed'); drop(C.prototype, 'getOrInsert'); }
    drop(Math, 'sumPrecise');
    drop(Promise, 'try');
    drop(Uint8Array.prototype, 'toHex');
    drop(Uint8Array.prototype, 'toBase64');
    drop(Uint8Array, 'fromBase64');
  });
  await openMixed(page);
  await expect.poll(() => canvasDarkPixels(page)).toBeGreaterThan(0);
});

test('CCITT圧縮の画像だけでできたスキャン譜でも、ページ本体が描画される', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('PDFを選択').setInputFiles(new URL('./fixtures/scan-ccitt.pdf', import.meta.url).pathname);
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
  await expect.poll(() => canvasDarkPixels(page)).toBeGreaterThan(0);
});

test('大きいページを250%で開くと、canvasの画素数が上限内に収まり、白紙にならない', async ({ page }) => {
  const buffer = Buffer.from(await makeFixturePdf([{ mediaBox: [0, 0, 2384, 3370] }]));
  await page.goto('/');
  await page.getByLabel('PDFを選択').setInputFiles({ name: 'a0.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
  await page.getByLabel('拡大率').selectOption('2.5');
  const surface = page.getByTestId('page-surface');
  await expect(surface).toHaveAttribute('data-scale', '2.5');
  await expect(surface).toHaveAttribute('data-render-ratio', /^0\.\d+$/);
  const size = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=page-surface] canvas') as HTMLCanvasElement;
    return { w: c.width, h: c.height };
  });
  expect(size.w * size.h).toBeLessThanOrEqual(16_000_000);
  await expect.poll(() => canvasDarkPixels(page)).toBeGreaterThan(0);
});

test('大きいPDFを選んですぐ別のPDFを選ぶと、後から選んだPDFが表示される', async ({ page }) => {
  const big = Buffer.from(await makeFixturePdf(Array.from({ length: 300 }, () => ({ mediaBox: [0, 0, 595, 842] as [number, number, number, number] }))));
  await page.goto('/');
  const input = page.getByLabel('PDFを選択');
  await input.setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: big });
  await input.setInputFiles(MIXED);
  await expect(page.getByText('1 / 4 ページ')).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(page.getByText('1 / 4 ページ')).toBeVisible();
  await expect(page.getByText('1 / 300 ページ')).toHaveCount(0);
});

test('同じPDFを選び直すと読み込み直され、配置が消える', async ({ page }) => {
  await openMixed(page);
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 100 } });
  await expect(page.getByTestId('placement')).toHaveCount(1);
  await page.getByLabel('PDFを選択').setInputFiles(MIXED);
  await expect(page.getByTestId('placement')).toHaveCount(0);
});

test('途中で切れたPDFを選ぶと日本語で理由が表示される', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('PDFを選択').setInputFiles(new URL('./fixtures/truncated-half.pdf', import.meta.url).pathname);
  await expect(page.getByRole('alert')).toHaveText('PDFを読み込めませんでした');
  await expect(page.getByRole('alert')).not.toHaveText(/(?!PDF\b)\b[A-Za-z]{4,}/);
});

test('エラー表示は次の操作で消える', async ({ page }) => {
  await openMixed(page);
  await page.getByLabel('PDFを選択').setInputFiles(NOT_PDF);
  await expect(page.getByRole('alert')).toHaveText('PDFを読み込めませんでした');
  await page.getByRole('button', { name: '次のページ' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('PDFを選択').setInputFiles(NOT_PDF);
  await expect(page.getByRole('alert')).toHaveCount(1);
  await page.getByLabel('拡大率').selectOption('1.5');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** 要素の周りを撮り、最も下にある暗い画素の行（要素の上端からのCSS px）を返す。 */
async function inkBottom(page: Page, selector: string) {
  const el = page.locator(selector).first();
  const box = (await el.boundingBox())!;
  // スクショの画素と CSS px の対応がずれないよう、切り抜く範囲は整数の CSS px にそろえる
  const x = Math.floor(box.x) - 4;
  const y = Math.floor(box.y) - 4;
  const clip = { x, y, width: Math.ceil(box.x + box.width) + 4 - x, height: Math.ceil(box.y + box.height) + 4 - y };
  const png = (await page.screenshot({ clip })).toString('base64');
  const lastDarkRow = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let last = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (d[i] < 128) last = y;
      }
    }
    return { last, height: c.height };
  }, png);
  // スクショの1画素はCSS pxの (画素の高さ / clip.height) 分の1
  const pxPerCss = lastDarkRow.height / clip.height;
  return clip.y + (lastDarkRow.last + 1) / pxPerCss;
}

test('画面の番号のベースラインが、出力位置（基準点）と0.5px以内で一致する', async ({ page }) => {
  await openMixed(page);
  await page.getByLabel('拡大率').selectOption('2.5');
  const surface = page.getByTestId('page-surface');
  await expect(surface).toHaveAttribute('data-scale', '2.5');
  await surface.click({ position: { x: 300, y: 300 } });
  await page.locator('[data-testid=page-surface] canvas').evaluate((c) => ((c as HTMLElement).style.visibility = 'hidden'));
  const anchor = (await page.getByTestId('placement').boundingBox())!;
  const bottom = await inkBottom(page, '[data-testid=placement] span');
  expect(Math.abs(bottom - anchor.y)).toBeLessThanOrEqual(0.5);
});
