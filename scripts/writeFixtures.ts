import { writeFile } from 'node:fs/promises';
import { makeCcittScanPdf, makeFixturePdf, MIXED_PAGES } from '../test/fixtures/makeFixtures.ts';

await writeFile(new URL('../e2e/fixtures/mixed.pdf', import.meta.url), await makeFixturePdf(MIXED_PAGES));
await writeFile(new URL('../e2e/fixtures/scan-ccitt.pdf', import.meta.url), await makeCcittScanPdf());
await writeFile(new URL('../e2e/fixtures/not-a-pdf.pdf', import.meta.url), 'this is not a pdf\n');
console.log('wrote e2e/fixtures/mixed.pdf, scan-ccitt.pdf, not-a-pdf.pdf');
