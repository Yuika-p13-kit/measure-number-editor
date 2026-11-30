import { useState } from 'react';

type Props = {
  label: string;
  value: number | null;
  disabled?: boolean;
  /** 入力が変わるたびに呼ぶ。空欄は null、数字でないものは NaN（受け付けるかは呼び出し側が決める）。 */
  onChange: (value: number | null) => void;
};

/** 欄の文字列を数値にする。全角数字も受け付ける。 */
function parse(text: string): number | null {
  const t = text.normalize('NFKC').trim();
  return t === '' ? null : /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

/**
 * 小節数・番号の入力欄。type="number" にしないのは、ホイールや矢印キーで値が勝手に変わり、
 * 後ろの番号が気づかれないまま変わるのを避けるため（inputMode で iPad には数字キーを出す）。
 * 空欄だけは欄の中に持ち（打ち直しの途中）、それ以外は常に value を表示する。受け付けられない値（0 など）は
 * 元の値に戻し、表示と計算に使う値が食い違わないようにする。
 * effect で後から表示を合わせると素早い入力と競合するため使わず、対象が変わるときは key で作り直す。
 */
export function CountInput({ label, value, disabled, onChange }: Props) {
  const [blank, setBlank] = useState(false);
  const text = blank || value === null ? '' : String(value);
  return (
    <input
      aria-label={label}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      size={4}
      disabled={disabled}
      value={text}
      onChange={(e) => {
        const parsed = parse(e.target.value);
        setBlank(parsed === null);
        onChange(parsed);
      }}
    />
  );
}
