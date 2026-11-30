import { describe, expect, test } from 'vitest';
import { baselineOffsetEm } from './baseline.ts';

describe('baselineOffsetEm', () => {
  test('ascent+descent が 1em なら、ずらす量は descent に等しい', () => {
    expect(baselineOffsetEm(0.8, 0.2)).toBeCloseTo(0.2, 10);
  });

  test('Times New Roman 相当（ascent 0.891, descent 0.216）', () => {
    expect(baselineOffsetEm(0.891, 0.216)).toBeCloseTo(0.1625, 4);
  });
});
