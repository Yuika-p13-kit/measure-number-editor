export type LatestResult<T> = { latest: true; value: T } | { latest: false };

/**
 * 最後に始めた非同期処理の結果だけを採用する関数を作る。
 * 後から別の処理が始まっていたら、前の処理の結果は `latest: false` にし、
 * 成功していた値は dispose に渡して解放する（失敗は握りつぶす）。
 */
export function createLatestOnly<T>(dispose: (stale: T) => void): (task: Promise<T>) => Promise<LatestResult<T>> {
  let seq = 0;
  return async (task) => {
    const mine = ++seq;
    let value: T;
    try {
      value = await task;
    } catch (error) {
      if (mine !== seq) return { latest: false };
      throw error;
    }
    if (mine !== seq) {
      dispose(value);
      return { latest: false };
    }
    return { latest: true, value };
  };
}
