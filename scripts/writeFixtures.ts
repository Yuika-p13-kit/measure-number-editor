import { writeFile } from 'node:fs/promises';
import { makeFixturePdf, MIXED_PAGES } from '../test/fixtures/makeFixtures.ts';

await writeFile(new URL('../e2e/fixtures/mixed.pdf', import.meta.url), await makeFixturePdf(MIXED_PAGES));
await writeFile(new URL('../e2e/fixtures/not-a-pdf.pdf', import.meta.url), 'this is not a pdf\n');
console.log('wrote e2e/fixtures/mixed.pdf, e2e/fixtures/not-a-pdf.pdf');
