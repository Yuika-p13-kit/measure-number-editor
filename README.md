# Measure Number Editor

楽譜PDFに小節番号を付与する、iPad Safari優先の静的Webアプリケーションです。
PDFの読み込み・編集・出力はブラウザ内で完結し、楽譜データを外部サーバーへ送信しません。

## 開発状況

Phase 1（PDF.jsによる表示、pdf-libによる文字書き込み、座標変換の技術検証）は完了しました。結果は [`docs/phase-1-verification.md`](docs/phase-1-verification.md) にまとめています。Phase 2（基本機能）の自動テストまで完了しています。結果は [`docs/phase-2-verification.md`](docs/phase-2-verification.md) にまとめています。

## 使い方

1. 「PDFを選択」で楽譜PDFを開く。
2. 各段の先頭（番号を置きたい位置）をタップすると、番号が置かれる。最初の段は 1。
3. 「この段の小節数」に、その段の小節数を入れる。次の段をタップすると、前の段の番号＋小節数が付く。同じ小節数が続くときは、入力しなくても前の値が入る。
4. 置いた番号をタップすると選べる。小節数の修正、「番号を指定する」（楽章の始まりなど）、削除ができる。直すと、それより後ろの番号は自動で付け直される。
5. 「PDFを出力」で、番号を書き込んだPDFを保存する。

注意：段の順番は、ページ順・ページ内の上から下で決まります。2段組みなど、上から下が楽譜の順番にならないページは正しく数えられません。

## 開発コマンド

```bash
npm install
npm run dev        # 開発サーバー（iPadから見るときは npm run dev -- --host）
npm test           # 単体テスト（Vitest）
npm run e2e        # E2Eテスト（Playwright、初回は npx playwright install chromium webkit）
npm run build      # 型チェックと本番ビルド
npm run fixtures   # E2E用の合成PDFを作り直す
```

## 技術構成

- TypeScript / React / Vite
- PDF.js（PDF表示）
- pdf-lib（PDFへの番号書き込み）
- Vitest / Playwright
- GitHub Actions / GitHub Pages

## 開発計画

要件と工程は [`docs/development-plan.md`](docs/development-plan.md) を参照してください。
