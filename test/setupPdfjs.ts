// Vitest専用のセットアップ。アプリ本体（main.tsx）と同じく、PDF.jsのwasm等の資源の場所を設定する。
// （Playwrightからも読む test/pdfjsNode.ts には置かない。pdfDocument.ts がVite専用の `?url` を含むため）
import { pdfjsAssetRootForNode } from '../build/pdfjsAssets.ts';
import { configurePdfjsAssets } from '../src/pdf/pdfDocument.ts';

configurePdfjsAssets(pdfjsAssetRootForNode);
