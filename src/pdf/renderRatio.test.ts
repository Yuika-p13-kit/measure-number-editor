import { describe, expect, test } from 'vitest';
import { MAX_CANVAS_PIXELS, MAX_CANVAS_SIDE, renderRatio } from './renderRatio.ts';

describe('renderRatio', () => {
  test('上限内なら devicePixelRatio をそのまま使う', () => {
    expect(renderRatio(595, 842, 2)).toBe(2);
  });

  test('総画素数が上限を超えるときは下げる（A3・250%・dpr2）', () => {
    const w = 842 * 2.5;
    const h = 1191 * 2.5;
    const r = renderRatio(w, h, 2);
    expect(r).toBeLessThan(2);
    expect(Math.floor(w * r) * Math.floor(h * r)).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  });

  test('1辺が上限を超えるときは下げる（細長いページ）', () => {
    const r = renderRatio(200, 20_000, 2);
    expect(Math.floor(20_000 * r)).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
  });

  test('devicePixelRatio が 0 や NaN なら 1 とみなす', () => {
    expect(renderRatio(100, 100, 0)).toBe(1);
    expect(renderRatio(100, 100, Number.NaN)).toBe(1);
  });
});
