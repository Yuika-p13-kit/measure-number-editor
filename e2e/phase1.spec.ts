import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { loadWithPdfjs } from '../test/pdfjsNode.ts';
import { clientToPdf } from '../src/pdf/coordinateTransform.ts';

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

test('番号に「①」を入れて出力するとエラー表示になる', async ({ page }) => {
  await openMixed(page);
  await page.getByLabel('番号').fill('①');
  await page.getByTestId('page-surface').click({ position: { x: 100, y: 100 } });
  await page.getByRole('button', { name: 'PDFを出力' }).click();
  await expect(page.getByRole('alert')).toHaveText('「①」は TimesRoman で出力できない文字を含みます');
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
