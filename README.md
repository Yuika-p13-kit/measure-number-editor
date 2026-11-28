# Measure Number Editor

楽譜PDFに小節番号を付与する、iPad Safari優先の静的Webアプリケーションです。
PDFの読み込み・編集・出力はブラウザ内で完結し、楽譜データを外部サーバーへ送信しません。

## 開発状況

現在はPhase 1（PDF.jsによる表示、pdf-libによる文字書き込み、座標変換の技術検証）の準備段階です。

## 技術構成

- TypeScript / React / Vite
- PDF.js（PDF表示）
- pdf-lib（PDFへの番号書き込み）
- Vitest / Playwright
- GitHub Actions / GitHub Pages

## 開発計画

要件と工程は [`docs/development-plan.md`](docs/development-plan.md) を参照してください。
