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
8. **フォントはpdf-libの標準14フォント（Times Roman）を使う。** 入力はNFKCで正規化して全角英数字を半角にし、それでもWinAnsiで表せない文字（`♪`、漢字など）は配置の時点で断る。出力時にも `UnsupportedTextError` で止め、文字化けしたPDFを出さない。
9. **番号はタップ（`click`）で置く。** `pointerdown` で置くと、iPadでスクロールやピンチを始めた指でも番号が置かれてしまう。
10. **X固定の基準点はページごと。** 別のページ（向きの違うページを含む）へは持ち越さない。ページ間の引き継ぎはPhase 3で設計する。
11. **暗号化PDFは読み込みの時点で断る。** pdf-libは暗号化PDFを復号できず書き出せない。PDF.jsは編集制限だけのPDF（空のユーザーパスワード）を開けてしまうため、読み込み時にpdf-libでも開いて `isEncrypted` を確かめる。
12. **PDF.jsはブラウザでもlegacy buildを使う。** 通常版は `Map.prototype.getOrInsertComputed` などの最新APIをpolyfillなしで呼ぶ。iPad実機（Safari）では読み込みとタップ配置はできたのに、ページ本体が描画されなかった。legacy buildはこれらをpolyfillで補う。代わりに、workerが約5%大きくなる。
13. **PDF.jsの実行時資源（wasm・標準フォント・CMap・ICC）をアプリと一緒に配り、その場所を `getDocument` に渡す。** PDF.js 6 は CCITT / JBIG2 / JPEG2000 の画像を wasm でデコードする。スキャン譜（IMSLPなど）はほぼこの形式で、`wasmUrl` がないと画像が読めず、ページが白紙になる。エラーも出ない。資源は `build/pdfjsAssets.ts` で `pdfjs/<種類>/` に置く。PDF.jsはファイル名を決め打ちで読むので、名前にハッシュを付けない。PDF.jsの警告を隠していた `verbosity: 0` もやめ、こうした問題がコンソールに出るようにした。

## 却下した案

- **自前の行列計算で回転・CropBoxを処理する**：PDF.jsが同じ計算を持っており、二重実装はずれの原因になる。
- **canvasに描いた画像をPDFに合成する**：楽譜がラスタライズされ、画質要件を満たさない。
- **X固定で常にPDFのxを固定する**：90°/270°回転ページでは画面上で縦に揃わない（実装中にテストで確認）。

## 実装中に分かったこと

- pdfjs-dist 6.5 では `PageViewport` クラスを値としてimportできない。viewportは `page.getViewport()` で得る。また `PDFDocumentProxy` には `destroy()` がないため、読み込みタスクの `destroy()` を `LoadedPdf.destroy` として持たせた。
- TypeScript 7.0.2（ネイティブ版 `tsc`）で `tsc -b` とViteのビルドがそのまま通ったため、5系への固定は不要だった。
- pdf-libはオブジェクトストリームで圧縮して保存するため、出力PDFの検査はバイト列の文字列検索ではなく、PDF.jsやpdf-libで読み直して行う。
- **暗号化PDF（出版社配布の楽譜に多い編集制限付きPDFを含む）には番号を書き込めない。** pdf-lib 1.17.1の制約で、回避するには復号できるライブラリへの切り替えか、復号処理の自作が必要になる。Phase 2以降で、実際の利用で問題になるか確かめてから判断する。
- pdf-libのエラークラスはES5向けにトランスパイルされているため `instanceof` で判定できない。判定には `isEncrypted` のようなプロパティを使う。
- Node上のテストでは、`pdfjs-dist` をlegacy buildへ別名解決して同じモジュールを使う（`vite.config.ts`）。
