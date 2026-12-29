import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { launchBrowser } from './chrome.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pagework-offline-'));
const html = path.join(temp, 'Pagework.html');
await fs.copyFile(path.join(project, 'Pagework.html'), html);

let browser;
try {
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    if (!/^(file|data|blob):/.test(request.url())) external.push(request.url());
  });
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}));

  await page.goto(pathToFileURL(html).href);
  await page.waitForSelector('#emptyState');

  await page.locator('#sampleBtn').click();
  await page.waitForFunction(
    () => {
      const cards = document.querySelectorAll('.page-card').length;
      const loaded = [...document.querySelectorAll('.tile-preview.is-loaded .tile-img')];
      return cards === 7 && loaded.length === 7 && loaded.every((img) => img.naturalWidth > 0);
    },
    null,
    { timeout: 20000 },
  );

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  const out = path.join(temp, 'export.pdf');
  await download.saveAs(out);
  const pdf = await PDFDocument.load(await fs.readFile(out));

  assert.equal(pdf.getPageCount(), 7);
  assert.equal(pdf.getTitle(), 'pagework-specimen-edited');
  assert.deepEqual(pdf.getPages().map((p) => p.getRotation().angle), [0, 0, 270, 0, 0, 0, 0]);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);

  console.log('Single-file offline check passed — opened a lone copy of Pagework.html in a temp folder, loaded the 7-page specimen, exported it, and made zero network requests.');
  await context.close();
} finally {
  if (browser) await browser.close();
  await fs.rm(temp, { recursive: true, force: true });
}
