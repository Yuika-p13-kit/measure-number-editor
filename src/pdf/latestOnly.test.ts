import { describe, expect, test } from 'vitest';
import { createLatestOnly } from './latestOnly.ts';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createLatestOnly', () => {
  test('先に始めた読み込みが後から終わっても、結果は捨てられ dispose される', async () => {
    const disposed: string[] = [];
    const run = createLatestOnly<string>((v) => disposed.push(v));
    const a = deferred<string>();
    const b = deferred<string>();
    const ra = run(a.promise);
    const rb = run(b.promise);
    b.resolve('B');
    a.resolve('A');
    expect(await rb).toEqual({ latest: true, value: 'B' });
    expect(await ra).toEqual({ latest: false });
    expect(disposed).toEqual(['A']);
  });

  test('古い読み込みの失敗は latest:false になり、例外を投げない', async () => {
    const run = createLatestOnly<string>(() => {});
    const a = deferred<string>();
    const b = deferred<string>();
    const ra = run(a.promise);
    const rb = run(b.promise);
    a.reject(new Error('broken'));
    b.resolve('B');
    expect(await ra).toEqual({ latest: false });
    expect(await rb).toEqual({ latest: true, value: 'B' });
  });

  test('最新の読み込みの失敗はそのまま reject する', async () => {
    const run = createLatestOnly<string>(() => {});
    const error = new Error('broken');
    await expect(run(Promise.reject(error))).rejects.toBe(error);
  });
});
