# Phase 1 技術検証 設計案

## 目的

楽譜PDFの画質を保ったまま、小節番号を指定位置へ追加して出力できる技術経路を確認する。Phase 1では完成UIではなく、後続の基本機能実装で採用するPDF表示・座標変換・書き出しの前提を検証する。

## 対象範囲

- Vite + React + TypeScriptで最小のブラウザ画面を用意する。
- PDF.jsでローカルPDFの選択と1ページずつの表示を行う。
- タップまたはクリックした位置へ番号を仮表示する。
- PDF.jsのviewport座標とPDFページ座標を相互変換し、PDF座標で配置データを保持する。
- pdf-libで元PDFを読み込み、Times Roman 10pt、黒色の番号を重ねて書き出す。
- 元PDFのページ数、各ページのMediaBox/CropBox、回転を維持できるか確認する。

## 技術方針

- アプリに渡すPDFデータはローカルメモリ内だけで扱う。ネットワーク送信を行わない。
- 座標変換は表示倍率やcanvasサイズを手作業で逆算せず、PDF.jsのviewport変換APIを利用する。
- 画面座標は要素の境界を基準にcanvas CSSピクセルへ直し、`viewport.convertToPdfPoint` でPDFページ座標へ変換する。
- 出力時は同じページ番号とPDF座標を使ってpdf-libのページへ描画する。回転ページで変換が一致しない場合は、PDF.jsとpdf-libの回転・原点差を調整する変換層として切り出す。
- PDF.jsに渡すバイト列がPDF.js内部で移譲される可能性を考慮し、pdf-lib用の入力バイト列は別コピーを保持する。
- 描画対象は現在ページだけとし、ページ切替時に前ページのrender task/canvas資源を解放する。

## 主な構成

- `src/App.tsx`: ファイル選択、ページ移動、配置プレビュー、出力操作をつなぐ検証用画面。
- `src/pdf/pdfDocument.ts`: ローカルPDFの読み込み、PDF.js documentとpdf-lib入力バイト列の準備。
- `src/pdf/coordinateTransform.ts`: viewport座標とPDFページ座標の変換。
- `src/pdf/renderPage.ts`: 現在ページの描画とrender taskの解放。
- `src/pdf/exportPdf.ts`: PDFへ番号を書き込みBlobとして返す。
- `src/pdf/types.ts`: ページ番号とPDF座標を含む配置データ型。
- `src/pdf/coordinateTransform.test.ts`: 通常、拡大縮小、縦横、回転ページでの往復変換確認。
- `src/pdf/exportPdf.test.ts`: ページ数・ページ寸法・ページ回転の維持と番号描画の確認。

ファイル名は既存のVite/React構成やライブラリのAPIに合わせて調整する。

## 確認方法と完了条件

1. 単体テストで画面→PDF→画面の座標往復誤差を確認する。X座標固定では同一ページ内の出力X差が0.1pt以内であること。
2. PDF.jsでページを表示し、倍率を変えてもクリック位置と番号プレビューが一致すること。
3. pdf-libで出力後、ページ数、ページサイズ、回転を維持し、元ページのベクター/画像内容をラスター化しないことを確認する。
4. 通常向き、縦横混在、回転ページを含む合成PDFで、出力上の番号位置が指定位置に合うことを確認する。
5. iPad Safariでローカルファイル選択、タップ配置、PDF保存または共有が可能か手動確認する。
6. 出力PDFをforScoreへ取り込み表示する。実機確認がまだできない項目は未確認として記録する。

## Phase 1で決めないこと

Undo/Redo、永続的なプロジェクト保存、自動番号加算、五線検出、PWA、公開デプロイは対象外。UIデザインも検証に必要な最小限に留める。

## 主なリスク

- 回転やCropBoxを含むPDFで、PDF.jsの座標とpdf-libの描画座標に原点・向きの差が出る可能性がある。
- iPad Safariでは大きなPDFのメモリ使用量、ファイル共有の挙動がデスクトップと異なる可能性がある。
- forScoreと実機Safariでの確認にはユーザー端末が必要になる。
