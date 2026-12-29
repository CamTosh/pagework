import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { launchBrowser } from './chrome.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = pathToFileURL(path.join(project, 'Pagework.html')).href;
const fixtures = path.join(project, 'test-fixtures');
const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pagework-tests-'));
const exportsDir = path.join(workDir, 'exports');
await fs.mkdir(exportsDir, { recursive: true });

const browser = await launchBrowser();

const results = [];
let failures = 0;

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures += 1;
    results.push({ name, ok: false, error });
    console.log(`  ✗ ${name}\n    ${String(error.stack || error).split('\n').slice(0, 5).join('\n    ')}`);
  }
}

async function openApp(viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  const warnings = [];
  const remoteRequests = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!/^(file|data|blob):/.test(url)) remoteRequests.push(url);
  });
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
  await page.goto(entry, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#emptyState');
  return { context, page, errors, warnings, remoteRequests };
}

async function waitForCards(page, count) {
  await page.waitForFunction(
    (wanted) => document.querySelectorAll('.page-card').length === wanted,
    count,
    { timeout: 15000 },
  );
}

async function waitForThumbs(page) {
  await page.waitForFunction(
    () => {
      const cards = document.querySelectorAll('.page-card').length;
      const loaded = document.querySelectorAll('.tile-preview.is-loaded .tile-img').length;
      const allLoaded = [...document.querySelectorAll('.tile-preview.is-loaded .tile-img')].every((img) => img.naturalWidth > 0);
      return cards === loaded && allLoaded && document.querySelector('#busyPill').hidden;
    },
    null,
    { timeout: 20000 },
  );
}

async function order(page) {
  return page.locator('.page-card').evaluateAll((cards) =>
    cards.map((card) => {
      const chip = card.querySelector('.tile-rot');
      return {
        file: card.querySelector('.tile-file').textContent,
        source: card.querySelector('.tile-src').textContent,
        rotation: chip.hidden ? 0 : parseInt(chip.textContent, 10),
        selected: card.classList.contains('is-selected'),
      };
    }),
  );
}

async function clickCard(page, index, modifiers = []) {
  await page.locator('.page-card').nth(index).locator('.tile-select').click({ modifiers });
}

async function downloadFrom(page, action, destName) {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  const dest = path.join(exportsDir, destName);
  await download.saveAs(dest);
  await page.waitForFunction(() => document.querySelector('#busyPill').hidden, null, { timeout: 15000 });
  return { download, dest, filename: download.suggestedFilename() };
}

async function inspectPdf(filePath) {
  const bytes = new Uint8Array(await fs.readFile(filePath));
  const lib = await PDFDocument.load(bytes);
  const task = pdfjs.getDocument({ data: Uint8Array.from(bytes), verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const text = content.items.map((item) => item.str).join(' ').replace(/\s+/g, ' ').trim();
    pages.push({ rotation: page.rotate, width: Math.round(viewport.width), height: Math.round(viewport.height), text });
    page.cleanup();
  }
  const info = {
    pageCount: lib.getPageCount(),
    title: lib.getTitle() || '',
    rotations: lib.getPages().map((page) => page.getRotation().angle),
    pages,
  };
  await task.destroy();
  return info;
}

async function expectNoErrors(app) {
  assert.deepEqual(app.errors, []);
  assert.deepEqual(app.remoteRequests, []);
}

/* ——— Scenario A: specimen → fix → delete → export ——— */
{
  console.log('\nScenario A — the specimen, fixed and exported');
  const app = await openApp();
  const { page, context } = app;

  await check('empty state opens with the three jobs implied clearly', async () => {
    assert.match(await page.title(), /Pagework/);
    assert.match(await page.locator('#emptyTitle').innerText(), /PUT A PDF/i);
    assert.equal(await page.locator('.page-card').count(), 0);
    assert.equal(await page.locator('#emptyState').isVisible(), true);
    assert.equal(await page.locator('#exportBtn').isDisabled(), true);
    assert.equal(await page.locator('#undoBtn').isDisabled(), true);
    assert.match(await page.locator('.empty-lede').innerText(), /Reorder pages/);
  });

  await check('specimen loads as seven real pages with thumbnails', async () => {
    await page.locator('#sampleBtn').click();
    await waitForCards(page, 7);
    await waitForThumbs(page);
    const rows = await order(page);
    assert.equal(rows.length, 7);
    assert.deepEqual(rows.map((row) => row.source), ['p. 1', 'p. 2', 'p. 3', 'p. 4', 'p. 5', 'p. 6', 'p. 7']);
    assert.equal(rows.every((row) => row.file === 'pagework-specimen.pdf'), true);
    assert.equal(rows[2].rotation, 270);
    assert.equal(await page.locator('.page-card').nth(2).locator('.tile-rot').innerText(), '270°');
    assert.equal(await page.locator('#ticketCount').innerText(), '07');
    assert.equal(await page.locator('#exportName').inputValue(), 'pagework-specimen-edited');
    assert.match(await page.locator('#benchMeta').innerText(), /7 pages · 1 file/i);
    assert.match(await page.locator('.toast-text').last().innerText(), /Specimen loaded/);
    assert.equal(await page.locator('#exportBtn').isDisabled(), false);
  });

  await check('page 04 is rotated one quarter-turn to read upright', async () => {
    await clickCard(page, 2);
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '1 selected');
    await page.locator('#rotateRightBtn').click();
    await waitForThumbs(page);
    const rows = await order(page);
    assert.equal(rows[2].rotation, 0);
    assert.equal(await page.locator('.page-card').nth(2).locator('.tile-rot').isHidden(), true);
    await page.locator('#moveLaterBtn').click();
    await waitForThumbs(page);
    const afterMove = await order(page);
    assert.deepEqual(afterMove.map((row) => row.source), ['p. 1', 'p. 2', 'p. 4', 'p. 3', 'p. 5', 'p. 6', 'p. 7']);
    assert.equal(afterMove[3].rotation, 0);
    assert.equal(afterMove[3].selected, true);
    assert.equal(await page.locator('#moveLaterBtn').isDisabled(), false);
  });

  await check('draft is removed and the remaining order is 01–06', async () => {
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#selectionBar').isHidden(), true);
    await clickCard(page, 4);
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '1 selected');
    await page.locator('#deleteSelectedBtn').click();
    await waitForCards(page, 6);
    const rows = await order(page);
    assert.deepEqual(rows.map((row) => row.source), ['p. 1', 'p. 2', 'p. 4', 'p. 3', 'p. 6', 'p. 7']);
    assert.equal(rows[3].rotation, 0);
    assert.match(await page.locator('.toast-text').last().innerText(), /Removed 1 page/);
  });

  await check('export produces six pages in the corrected order, with page 04 turned', async () => {
    const result = await downloadFrom(page, () => page.locator('#exportBtn').click(), 'the-pocket-proof-fixed.pdf');
    assert.equal(result.filename, 'pagework-specimen-edited.pdf');
    const pdf = await inspectPdf(result.dest);
    assert.equal(pdf.pageCount, 6);
    assert.deepEqual(pdf.rotations, [0, 0, 0, 0, 0, 0]);
    assert.equal(pdf.pages[3].width, 842);
    assert.equal(pdf.pages[3].height, 595);
    assert.match(pdf.pages[0].text, /POCKET/i);
    assert.match(pdf.pages[1].text, /order/i);
    assert.match(pdf.pages[1].text, /things/i);
    assert.match(pdf.pages[2].text, /Three moves/i);
    assert.match(pdf.pages[3].text, /Sideways/i);
    assert.match(pdf.pages[3].text, /accident/i);
    assert.match(pdf.pages[4].text, /small print/i);
    assert.match(pdf.pages[5].text, /Proof it/i);
    assert.match(pdf.pages[5].text, /Send it/i);
    assert.equal(pdf.title, 'pagework-specimen-edited');
    await fs.copyFile(result.dest, path.join(project, 'assets', 'the-pocket-proof-fixed.pdf'));
  });

  await check('undo after export returns the draft; redo removes it again', async () => {
    await page.locator('#undoBtn').click();
    await waitForCards(page, 7);
    let rows = await order(page);
    assert.equal(rows[4].source, 'p. 5');
    await page.locator('#redoBtn').click();
    await waitForCards(page, 6);
    rows = await order(page);
    assert.deepEqual(rows.map((row) => row.source), ['p. 1', 'p. 2', 'p. 4', 'p. 3', 'p. 6', 'p. 7']);
  });

  await check('no console errors and no network requests escaped the tab', async () => {
    await expectNoErrors(app);
  });

  await context.close();
}

/* ——— Scenario B: two files, selection range, undo, drag, keyboard, save selected, bad file ——— */
{
  console.log('\nScenario B — two documents and the editing controls');
  const app = await openApp();
  const { page, context } = app;

  await page.locator('#fileInput').setInputFiles([
    path.join(fixtures, 'alpha-notes.pdf'),
    path.join(fixtures, 'beta-sheet.pdf'),
  ]);
  await waitForCards(page, 5);
  await waitForThumbs(page);

  await check('two files merge into one export order, with original page rotation shown', async () => {
    const rows = await order(page);
    assert.deepEqual(rows.map((row) => row.source), ['p. 1', 'p. 2', 'p. 3', 'p. 1', 'p. 2']);
    assert.equal(rows[1].rotation, 90);
    assert.equal(await page.locator('#ticketCount').innerText(), '05');
    assert.equal(await page.locator('#sourceList .source-item').count(), 2);
    assert.match(await page.locator('#benchMeta').innerText(), /5 pages · 2 files/i);
    assert.equal(await page.locator('#exportName').inputValue(), 'alpha-notes-edited');
    assert.equal(await page.locator('#exportBtn').isDisabled(), false);
  });

  await check('click plus shift-click selects a contiguous run', async () => {
    await clickCard(page, 0);
    await clickCard(page, 2, ['Shift']);
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '3 selected');
    const rows = await order(page);
    assert.deepEqual(rows.map((row) => row.selected), [true, true, true, false, false]);
    assert.equal(await page.locator('#selectionBar').isVisible(), true);
  });

  await check('Delete removes the selection; undo restores the pages and selection', async () => {
    await page.keyboard.press('Delete');
    await waitForCards(page, 2);
    assert.match(await page.locator('.toast-text').last().innerText(), /Removed 3 pages/);
    await page.keyboard.press('Meta+z');
    await waitForCards(page, 5);
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '3 selected');
    assert.equal((await order(page)).filter((row) => row.selected).length, 3);
    await page.keyboard.press('Meta+Shift+z');
    await waitForCards(page, 2);
    await page.keyboard.press('Meta+z');
    await waitForCards(page, 5);
    assert.deepEqual((await order(page)).map((row) => row.source), ['p. 1', 'p. 2', 'p. 3', 'p. 1', 'p. 2']);
  });

  await check('Escape clears selection; drag moves one page and Undo restores it', async () => {
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#selectionBar').isHidden(), true);
    const cardAt = page.locator('.page-card');
    await cardAt.nth(0).dragTo(cardAt.nth(3));
    await waitForThumbs(page);
    const moved = await order(page);
    assert.deepEqual(moved.map((row) => row.source), ['p. 2', 'p. 3', 'p. 1', 'p. 1', 'p. 2']);
    assert.equal(moved[2].file, 'alpha-notes.pdf');
    assert.equal(moved[3].file, 'beta-sheet.pdf');
    await page.locator('#undoBtn').click();
    await waitForThumbs(page);
    const restored = await order(page);
    assert.deepEqual(restored.map((row) => row.source), ['p. 1', 'p. 2', 'p. 3', 'p. 1', 'p. 2']);
    assert.equal(restored.every((row) => !row.selected), true);
  });

  await check('R rotates the selection right, Shift+R turns it back, undo keeps history straight', async () => {
    await clickCard(page, 0);
    await page.keyboard.press('r');
    await waitForThumbs(page);
    assert.equal((await order(page))[0].rotation, 90);
    await page.keyboard.press('Shift+r');
    await waitForThumbs(page);
    assert.equal((await order(page))[0].rotation, 0);
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '1 selected');
  });

  await check('Save selected exports only that page and leaves the bench alone', async () => {
    const result = await downloadFrom(page, () => page.locator('#saveSelectedBtn').click(), 'alpha-page-one.pdf');
    assert.equal(result.filename, 'alpha-notes-edited.pdf');
    const pdf = await inspectPdf(result.dest);
    assert.equal(pdf.pageCount, 1);
    assert.match(pdf.pages[0].text, /ALPHA/);
    assert.deepEqual(pdf.rotations, [0]);
    assert.equal(await page.locator('.page-card').count(), 5);
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '1 selected');
  });

  await check('a non-PDF is rejected without disturbing the bench', async () => {
    await page.locator('#fileInput').setInputFiles(path.join(fixtures, 'not-a-pdf.txt'));
    await page.waitForSelector('.toast[data-tone="error"]');
    const text = await page.locator('.toast[data-tone="error"] .toast-text').last().innerText();
    assert.match(text, /isn’t a PDF/i);
    assert.equal(await page.locator('.page-card').count(), 5);
    assert.equal(await page.locator('#busyPill').isHidden(), true);
  });

  await check('a new export name renames the download and the PDF title', async () => {
    await page.locator('#exportName').fill('alpha and beta — tidied');
    await page.locator('#benchMeta').click();
    const result = await downloadFrom(page, () => page.locator('#exportBtn').click(), 'renamed-export.pdf');
    assert.equal(result.filename, 'alpha and beta — tidied.pdf');
    const pdf = await inspectPdf(result.dest);
    assert.equal(pdf.pageCount, 5);
    assert.equal(pdf.title, 'alpha and beta — tidied');
    assert.deepEqual(pdf.rotations, [0, 90, 0, 0, 0]);
  });

  await check('Cmd/Ctrl+A selects all; Escape clears; clear and redo stay reversible', async () => {
    await page.locator('#benchMeta').click();
    await page.keyboard.press('Meta+a');
    assert.equal((await page.locator('#selectionCount').innerText()).toLowerCase(), '5 selected');
    assert.equal(await page.locator('.page-card.is-selected').count(), 5);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#selectionBar').isHidden(), true);
    await page.locator('#clearBtn').click();
    await waitForCards(page, 0);
    assert.equal(await page.locator('#emptyState').isVisible(), true);
    assert.equal(await page.locator('#exportBtn').isDisabled(), true);
    await page.locator('#undoBtn').click();
    await waitForCards(page, 5);
    await page.locator('#redoBtn').click();
    await waitForCards(page, 0);
    await page.locator('#undoBtn').click();
    await waitForCards(page, 5);
  });

  await check('no console errors and no network requests escaped the tab', async () => {
    await expectNoErrors(app);
  });

  await context.close();
}

/* ——— Scenario C: preview and responsive sanity ——— */
{
  console.log('\nScenario C — preview, keyboard access, and mobile layout');
  const app = await openApp();
  const { page, context } = app;
  await page.locator('#fileInput').setInputFiles([path.join(fixtures, 'alpha-notes.pdf'), path.join(fixtures, 'beta-sheet.pdf')]);
  await waitForCards(page, 5);
  await waitForThumbs(page);

  await check('preview opens, steps forward, rotates its page, and closes cleanly', async () => {
    await page.locator('.page-card').nth(0).locator('.tile-view').click();
    await page.waitForSelector('#previewDialog[open]');
    await page.waitForFunction(() => {
      const img = document.querySelector('#previewImg');
      return !img.hidden && img.naturalWidth > 0;
    }, null, { timeout: 15000 });
    assert.match(await page.locator('#previewTitle').innerText(), /page 01 of 05/i);
    await page.locator('#previewNextBtn').click();
    await page.waitForFunction(() => document.querySelector('#previewTitle').textContent.includes('02') && !document.querySelector('#previewImg').hidden && document.querySelector('#previewImg').naturalWidth > 0, null, { timeout: 15000 });
    assert.match(await page.locator('#previewMeta').innerText(), /90°/);
    await page.locator('#previewRotateRightBtn').click();
    await page.waitForFunction(() => document.querySelector('#previewMeta').textContent.includes('180°') && !document.querySelector('#previewImg').hidden && document.querySelector('#previewImg').naturalWidth > 0, null, { timeout: 15000 });
    assert.equal(await page.locator('.page-card').nth(1).locator('.tile-rot').innerText(), '180°');
    await page.locator('#previewCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#previewDialog').open);
    assert.equal(await page.locator('#previewImg').isHidden(), true);
  });

  await check('keyboard shortcuts dialog opens and closes', async () => {
    await page.locator('#keysBtn').click();
    await page.waitForSelector('#keysDialog[open]');
    assert.match(await page.locator('#keysDialog').innerText(), /Keyboard shortcuts/i);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#keysDialog').open);
  });

  await context.close();

  const mobile = await openApp({ width: 390, height: 844 });
  await check('mobile empty state has no horizontal overflow', async () => {
    const overflow = await mobile.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `horizontal overflow: ${overflow}px`);
  });

  await check('mobile specimen loads, selects, and keeps the controls reachable', async () => {
    await mobile.page.locator('#sampleBtn').click();
    await waitForCards(mobile.page, 7);
    await waitForThumbs(mobile.page);
    let overflow = await mobile.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `horizontal overflow with pages: ${overflow}px`);
    await mobile.page.locator('.page-card').nth(2).locator('.tile-select').click();
    await mobile.page.waitForTimeout(200);
    overflow = await mobile.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `horizontal overflow with selection hand: ${overflow}px`);
    assert.equal((await mobile.page.locator('#selectionCount').innerText()).toLowerCase(), '1 selected');
    await expectNoErrors(mobile);
  });
  await mobile.context.close();
}

await browser.close();
await fs.rm(workDir, { recursive: true, force: true });

console.log('\n————————————————————————————');
const failed = results.filter((result) => !result.ok);
console.log(`${results.length - failed.length} passed, ${failed.length} failed`);
if (failed.length) {
  for (const failure of failed) console.log(`FAILED: ${failure.name}`);
  process.exitCode = 1;
}
