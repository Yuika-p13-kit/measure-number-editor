import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

/** PDF.jsが実行時に読み込む資源。wasm は CCITT / JBIG2 / JPEG2000 画像（スキャン譜）のデコードに必要。 */
export const PDFJS_ASSET_DIRS = ['wasm', 'standard_fonts', 'cmaps', 'iccs'] as const;

const pdfjsRoot = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

const CONTENT_TYPES: Record<string, string> = { '.wasm': 'application/wasm', '.js': 'text/javascript' };

/**
 * pdfjs-dist の資源を `pdfjs/<dir>/` で配る。開発サーバーでは node_modules から直接返し、
 * ビルドでは dist にそのままの名前でコピーする（PDF.jsはファイル名を決め打ちで読むため、ハッシュを付けない）。
 */
export function pdfjsAssets(): Plugin {
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const [dir] = rel.split('/');
        const file = path.join(pdfjsRoot, rel);
        if (!(PDFJS_ASSET_DIRS as readonly string[]).includes(dir) || !file.startsWith(path.join(pdfjsRoot, dir) + path.sep)) return next();
        try {
          if (!statSync(file).isFile()) return next();
        } catch {
          return next();
        }
        res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const dir of PDFJS_ASSET_DIRS) {
        for (const name of readdirSync(path.join(pdfjsRoot, dir))) {
          if (name.startsWith('LICENSE')) continue;
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: readFileSync(path.join(pdfjsRoot, dir, name)) });
        }
      }
    },
  };
}

/** Node（テスト）用：資源ディレクトリの場所。末尾に区切り文字を付ける。 */
export const pdfjsAssetRootForNode = pdfjsRoot + path.sep;
