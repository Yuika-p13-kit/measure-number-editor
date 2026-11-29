# Measure Number Editor

楽譜PDFに小節番号を付与する、iPad Safari優先の静的Webアプリケーションです。
PDFの読み込み・編集・出力はブラウザ内で完結し、楽譜データを外部サーバーへ送信しません。

## 開発状況

Phase 1（PDF.jsによる表示、pdf-libによる文字書き込み、座標変換の技術検証）の自動テストまで完了しています。iPad Safari・forScoreでの実機確認が残っています。結果は [`docs/phase-1-verification.md`](docs/phase-1-verification.md) にまとめています。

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
