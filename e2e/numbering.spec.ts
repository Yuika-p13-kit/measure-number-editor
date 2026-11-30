import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { loadWithPdfjs } from '../test/pdfjsNode.ts';

const MIXED = new URL('./fixtures/mixed.pdf', import.meta.url).pathname;
const SCAN = new URL('./fixtures/scan-ccitt.pdf', import.meta.url).pathname;

async function open(page: Page, file = MIXED) {
  await page.goto('/');
  await page.getByLabel('PDFを選択').setInputFiles(file);
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
}

async function goTo(page: Page, pageNo: number) {
  const label = page.getByText(/^\d+ \/ \d+ ページ$/);
  for (;;) {
    const current = Number((await label.textContent())!.split(' ')[0]);
    if (current === pageNo) break;
    await page.getByRole('button', { name: current < pageNo ? '次のページ' : '前のページ' }).click();
    await expect(label).toHaveText(new RegExp(`^${current < pageNo ? current + 1 : current - 1} /`));
  }
  await expect(page.getByTestId('page-surface')).toHaveAttribute('data-rendered', 'true');
}

const tap = (page: Page, x: number, y: number) => page.getByTestId('page-surface').click({ position: { x, y } });
const bars = () => (page: Page) => page.getByLabel('この段の小節数');
const setBars = (page: Page, n: number | '') => bars()(page).fill(String(n));

/** 表示中のページの番号を、上から順に読む。 */
async function shown(page: Page) {
  const items = await page.getByTestId('placement').evaluateAll((els) =>
    els.map((el) => ({ top: el.getBoundingClientRect().top, text: el.textContent ?? '' })),
  );
  return items.sort((a, b) => a.top - b.top).map((i) => i.text);
}

const mark = (page: Page, text: string) => page.getByTestId('mark').and(page.getByRole('button', { name: `${text}の段` }));

async function exportAll(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDFを出力' }).click();
  const pdf = await loadWithPdfjs(new Uint8Array(await readFile(await (await download).path())));
  const result: string[][] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    result.push(tc.items.flatMap((it) => ('str' in it && it.str.trim() ? [it.str] : [])));
  }
  return result;
}

/** 各ページに段を置き、小節数を入れる。counts[i] はページ i+1 の段ごとの小節数（'' は空のまま）。 */
async function fill(page: Page, counts: (number | '')[][]) {
  for (const [i, perPage] of counts.entries()) {
    await goTo(page, i + 1);
    for (const [k, n] of perPage.entries()) {
      await tap(page, 60, 100 + k * 200);
      await setBars(page, n);
    }
  }
}

const SCORE: (number | '')[][] = [[4, 4], [5, 3], [4], ['']];

test('段をタップして小節数を入れていくと、全ページに連番が付き、出力にも同じ番号が書かれる', async ({ page }) => {
  await open(page);
  await fill(page, SCORE);
  const expected = [['1', '5'], ['9', '14'], ['17'], ['21']];
  for (let p = 1; p <= 4; p++) {
    await goTo(page, p);
    expect(await shown(page)).toEqual(expected[p - 1]);
  }
  expect(await exportAll(page)).toEqual(expected);
});

test('2段目の小節数を直すと、それより後ろの番号がすべて変わる', async ({ page }) => {
  await open(page);
  await fill(page, SCORE);
  await goTo(page, 1);
  await mark(page, '5').click();
  await setBars(page, 2);
  expect(await exportAll(page)).toEqual([['1', '5'], ['7', '12'], ['15'], ['19']]);
});

test('段と段のあいだに足した段は小節数が空で、後ろが「?」になり、入力すると付け直される', async ({ page }) => {
  await open(page);
  await fill(page, SCORE);
  await goTo(page, 2);
  await tap(page, 60, 200);
  await expect(bars()(page)).toHaveValue('');
  expect(await shown(page)).toEqual(['9', '14', '?']);
  await goTo(page, 3);
  expect(await shown(page)).toEqual(['?']);
  await goTo(page, 2);
  await mark(page, '14').click();
  await setBars(page, 2);
  expect(await exportAll(page)).toEqual([['1', '5'], ['9', '14', '16'], ['19'], ['23']]);
});

test('段を削除すると後ろが付け直される', async ({ page }) => {
  await open(page);
  await fill(page, SCORE);
  await goTo(page, 2);
  await mark(page, '9').click();
  await page.getByRole('button', { name: '削除' }).click();
  await expect(page.getByTestId('edit-panel')).toHaveCount(0);
  expect(await exportAll(page)).toEqual([['1', '5'], ['9'], ['12'], ['16']]);
});

test('番号を指定すると、そこから数え直す', async ({ page }) => {
  await open(page);
  await fill(page, SCORE);
  await goTo(page, 3);
  await mark(page, '17').click();
  await page.getByLabel('番号を指定する').check();
  await page.getByLabel('開始番号').fill('1');
  expect(await shown(page)).toEqual(['1']);
  await page.getByLabel('番号を指定する').uncheck();
  expect(await shown(page)).toEqual(['17']);
});

test('小節数が空の段があると出力が止まり、日本語で理由が出て、その段のページへ移って選択される', async ({ page }) => {
  await open(page);
  await fill(page, [[4, ''], [3]]);
  await goTo(page, 2);
  let downloaded = false;
  page.on('download', () => (downloaded = true));
  await page.getByRole('button', { name: 'PDFを出力' }).click();
  await expect(page.getByRole('alert')).toHaveText('小節数が入っていない段があります（1ページ目）');
  await expect(page.getByText('1 / 4 ページ')).toBeVisible();
  await expect(page.getByTestId('edit-panel')).toContainText('1ページ目の段（番号 5）');
  await expect(bars()(page)).toHaveValue('');
  expect(downloaded).toBe(false);
  // 足りない小節数を入れたら、エラー表示は消える
  await setBars(page, 4);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('開始番号の欄は空にしてから打ち直せる', async ({ page }) => {
  await open(page);
  await fill(page, SCORE);
  await goTo(page, 3);
  await mark(page, '17').click();
  await page.getByLabel('番号を指定する').check();
  const start = page.getByLabel('開始番号');
  await expect(start).toHaveValue('17');
  await start.fill('');
  await start.pressSequentially('5');
  await expect(start).toHaveValue('5');
  expect(await shown(page)).toEqual(['5']);
});

test('小節数の欄は矢印キーやホイールで勝手に変わらない', async ({ page }) => {
  await open(page);
  await tap(page, 60, 100);
  await setBars(page, 4);
  const field = bars()(page);
  await field.focus();
  await page.keyboard.press('ArrowUp');
  await field.hover();
  await page.mouse.wheel(0, 300);
  await expect(field).toHaveValue('4');
  await expect(page.getByTestId('next-number')).toHaveText('5');
});

test('最後に置いた段の小節数は、直前に入力した値で埋まる', async ({ page }) => {
  await open(page);
  await tap(page, 60, 100);
  await expect(bars()(page)).toHaveValue('');
  await setBars(page, 6);
  await tap(page, 60, 300);
  await expect(bars()(page)).toHaveValue('6');
  await expect(page.getByTestId('next-number')).toHaveText('13');
});

test('ページを切り替えると選択が外れ、小節数欄が使えなくなる', async ({ page }) => {
  await open(page);
  await tap(page, 60, 100);
  await expect(bars()(page)).toBeEnabled();
  await goTo(page, 2);
  await expect(bars()(page)).toBeDisabled();
  await expect(page.getByTestId('edit-panel')).toHaveCount(0);
});

test('別のPDFを読み込むと、段・選択・直前の小節数がすべて消える', async ({ page }) => {
  await open(page);
  await tap(page, 60, 100);
  await setBars(page, 6);
  await page.getByLabel('PDFを選択').setInputFiles(SCAN);
  await expect(page.getByText('1 / 1 ページ')).toBeVisible();
  await expect(page.getByTestId('placement')).toHaveCount(0);
  await expect(bars()(page)).toBeDisabled();
  await tap(page, 30, 30);
  await expect(bars()(page)).toHaveValue('');
});

test('配置済みの番号をタップすると選択され、新しい段は置かれない', async ({ page }) => {
  await open(page);
  await tap(page, 60, 100);
  await setBars(page, 4);
  await tap(page, 60, 300);
  await mark(page, '1').click();
  await expect(page.getByTestId('placement')).toHaveCount(2);
  await expect(mark(page, '1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('edit-panel')).toContainText('1ページ目の段（番号 1）');
});

test('Escキーで選択が外れる', async ({ page }) => {
  await open(page);
  await tap(page, 60, 100);
  await bars()(page).focus();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('edit-panel')).toHaveCount(0);
  await expect(bars()(page)).toBeDisabled();
});

test.describe('タッチ操作', () => {
  test.use({ hasTouch: true });

  test('配置済みの番号をタップすると選択され、新しい段は置かれない（タッチ）', async ({ page }) => {
    await open(page);
    const box = (await page.getByTestId('page-surface').boundingBox())!;
    await page.touchscreen.tap(box.x + 60, box.y + 100);
    await page.getByRole('button', { name: '選択を解除' }).tap();
    const m = (await mark(page, '1').boundingBox())!;
    expect(m.width).toBeGreaterThanOrEqual(32);
    expect(m.height).toBeGreaterThanOrEqual(32);
    await page.touchscreen.tap(m.x + m.width - 4, m.y + m.height - 4);
    await expect(page.getByTestId('placement')).toHaveCount(1);
    await expect(page.getByTestId('edit-panel')).toBeVisible();
  });
});
