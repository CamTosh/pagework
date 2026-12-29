import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './chrome.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(project, 'screenshots');
const url = pathToFileURL(path.join(project, 'Pagework.html')).href;

const browser = await launchBrowser();

async function waitForThumbs(page) {
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('.page-card').length;
    const loaded = [...document.querySelectorAll('.tile-preview.is-loaded .tile-img')];
    return loaded.length === cards && loaded.every((img) => img.naturalWidth > 0) && document.querySelector('#busyPill').hidden;
  }, null, { timeout: 20000 });
}

async function removeToasts(page) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.remove()));
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('#emptyState');
  await page.screenshot({ path: path.join(shots, 'product-empty.png') });

  await page.locator('#sampleBtn').click();
  await page.waitForFunction(() => document.querySelectorAll('.page-card').length === 7, null, { timeout: 15000 });
  await waitForThumbs(page);
  await page.waitForTimeout(250);
  await removeToasts(page);
  await page.screenshot({ path: path.join(shots, 'product-specimen.png') });

  // Fix the specimen: turn page 04 right, move it after 03, remove the draft.
  await page.locator('.page-card').nth(2).locator('.tile-select').click();
  await page.locator('#rotateRightBtn').click();
  await waitForThumbs(page);
  await page.locator('#moveLaterBtn').click();
  await waitForThumbs(page);
  await page.keyboard.press('Escape');
  await page.locator('.page-card').nth(4).locator('.tile-select').click();
  await page.locator('#deleteSelectedBtn').click();
  await page.waitForFunction(() => document.querySelectorAll('.page-card').length === 6);
  await waitForThumbs(page);
  await page.waitForTimeout(250);
  await removeToasts(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(shots, 'product-fixed.png') });

  // Hero: the corrected page 04 selected, its quarter-turn called out.
  await page.locator('.page-card').nth(3).locator('.tile-select').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(shots, 'product-selected.png') });

  // The preview of the corrected page.
  await page.locator('.page-card').nth(3).locator('.tile-view').click();
  await page.waitForSelector('#previewDialog[open]');
  await page.waitForFunction(() => {
    const img = document.querySelector('#previewImg');
    return !img.hidden && img.naturalWidth > 0;
  }, null, { timeout: 15000 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(shots, 'product-preview.png') });
  await page.locator('#previewCloseBtn').click();

  await context.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage();
  await mobile.goto(url);
  await mobile.waitForSelector('#emptyState');
  await mobile.screenshot({ path: path.join(shots, 'product-empty-mobile.png') });
  await mobile.locator('#sampleBtn').click();
  await mobile.waitForFunction(() => document.querySelectorAll('.page-card').length === 7, null, { timeout: 15000 });
  await waitForThumbs(mobile);
  await removeToasts(mobile);
  await mobile.screenshot({ path: path.join(shots, 'product-loaded-mobile.png') });
  await mobile.locator('.page-card').nth(2).locator('.tile-select').click();
  await mobile.evaluate(() => window.scrollTo(0, 0));
  await mobile.waitForTimeout(200);
  await mobile.screenshot({ path: path.join(shots, 'product-selected-mobile.png') });
  await mobileContext.close();
} finally {
  await browser.close();
}

console.log('Wrote product screenshots to', shots);
