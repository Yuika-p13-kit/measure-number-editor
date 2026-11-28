# ADR 0001: PDF座標の扱いと番号の書き込み方法

- 状態：採用
- 日付：2026-11-29
- 対象：Phase 1 技術検証

## 背景

小節番号は画面上でタップした位置に置き、出力PDFでも同じ位置に出なければならない。拡大率・ページサイズ・CropBoxの原点・ページ回転（`/Rotate`）が違っても位置がずれないこと、元の楽譜をラスタライズしないことが要件である。

## 決定

1. **配置データはPDFユーザー空間の座標（pt）で持つ。** 画面ピクセルは保存しない。
2. **画面↔PDFの変換はPDF.jsの `PageViewport.convertToPdfPoint` / `convertToViewportPoint` に任せる。** 自前で行うのは「要素の表示サイズ（CSS px）→viewportピクセル」の拡縮だけ（`src/pdf/coordinateTransform.ts`）。CropBoxのずれと回転はviewportの変換行列が吸収する。
3. **基準点は「表示上の文字列の左端・ベースライン」。**
4. **出力はpdf-libで元PDFに `drawText` を重ねるだけ。** 元ページの内容ストリームには触れない。
5. **回転ページでは文字を `rotate: degrees(ページ回転角)` で描く。** pdf-libの回転は反時計回り、`/Rotate` は表示時の時計回りなので、両者が打ち消し合って表示上正立する。
6. **X座標の固定は「画面上の横位置」を固定する。** 回転0°/180°ではPDFのx、90°/270°では画面の横方向にあたるPDFのyを基準点の値に揃える（`applyXLock(point, lockSource, rotation)`）。
7. **pdf-lib用のバイト列は、PDF.jsへ渡す前に別コピーを取る。** PDF.jsは渡された `ArrayBuffer` をworkerへ移譲し、元の配列が使えなくなることがあるため。
8. **フォントはpdf-libの標準14フォント（Times Roman）を使う。** WinAnsiで表せない文字（`①`、全角数字など）は `UnsupportedTextError` で出力を止め、文字化けしたPDFを出さない。

## 却下した案

- **自前の行列計算で回転・CropBoxを処理する**：PDF.jsが同じ計算を持っており、二重実装はずれの原因になる。
- **canvasに描いた画像をPDFに合成する**：楽譜がラスタライズされ、画質要件を満たさない。
- **X固定で常にPDFのxを固定する**：90°/270°回転ページでは画面上で縦に揃わない（実装中にテストで確認）。

## 実装中に分かったこと

- pdfjs-dist 6.5 では `PageViewport` クラスを値としてimportできない。viewportは `page.getViewport()` で得る。また `PDFDocumentProxy` には `destroy()` がないため、読み込みタスクの `destroy()` を `LoadedPdf.destroy` として持たせた。
- TypeScript 7.0.2（ネイティブ版 `tsc`）で `tsc -b` とViteのビルドがそのまま通ったため、5系への固定は不要だった。
- pdf-libはオブジェクトストリームで圧縮して保存するため、出力PDFの検査はバイト列の文字列検索ではなく、PDF.jsやpdf-libで読み直して行う。
- Node上のテストでは、`pdfjs-dist` をlegacy buildへ別名解決して同じモジュールを使う（`vite.config.ts`）。
