import { Encodings } from '@pdf-lib/standard-fonts';
import type { FontName } from './types.ts';

/** 全角英数字などを半角へ寄せ（NFKC）、前後の空白を除く。 */
export function normalizeNumberText(text: string): string {
  return text.normalize('NFKC').trim();
}

/** 標準14フォント（WinAnsi）で書き出せる文字だけでできているか。 */
export function canEncodeText(text: string, _font: FontName): boolean {
  for (const ch of text) {
    if (!Encodings.WinAnsi.canEncodeUnicodeCodePoint(ch.codePointAt(0)!)) return false;
  }
  return true;
}
