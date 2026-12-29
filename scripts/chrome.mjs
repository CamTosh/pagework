import fs from 'node:fs';
import { chromium } from 'playwright-core';

const candidates = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

const found = candidates.find((candidate) => fs.existsSync(candidate));

if (!found) {
  throw new Error(
    'Pagework checks need a Chrome or Chromium executable. Set CHROME_PATH to its absolute path, then try again.',
  );
}

export const chromePath = found;

export function launchBrowser() {
  return chromium.launch({
    executablePath: found,
    headless: true,
    args: process.env.CI ? ['--no-sandbox'] : [],
  });
}
