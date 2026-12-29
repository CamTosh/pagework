import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { launchBrowser } from './chrome.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.join(project, 'demo');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pagework-demo-'));
const rawDir = path.join(temp, 'record');
await fs.mkdir(rawDir, { recursive: true });
await fs.mkdir(demoDir, { recursive: true });

const APP_URL = pathToFileURL(path.join(project, 'Pagework.html')).href;
const WIDTH = 1600;
const HEIGHT = 900;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const DEMO_CSS = `
  html { background: #11150f; }
  .ticket-foot { display: none !important; }
  .selection-bar { bottom: 126px !important; }
  .toast-region {
    top: calc(var(--topbar-h) + 12px) !important;
    right: 24px !important;
    bottom: auto !important;
    left: auto !important;
    align-items: flex-end !important;
    width: 390px !important;
    transform: none !important;
  }
  #demo-cursor {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 1500;
    width: 34px;
    height: 40px;
    margin-top: -3px;
    margin-left: -4px;
    pointer-events: none;
    filter: drop-shadow(0 2px 2px rgb(0 0 0 / 28%));
    will-change: transform;
  }
  #demo-cursor svg { display: block; width: 100%; height: 100%; overflow: visible; }
  #demo-caption {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 910;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 24px;
    height: 112px;
    padding: 0 34px;
    color: var(--paper);
    background: var(--ink);
    border-top: 3px solid var(--lemon);
  }
  .demo-caption-label {
    flex: none;
    width: 250px;
    color: var(--lemon);
    font-family: var(--mono);
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1.45;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .demo-caption-title {
    font-family: var(--sans);
    font-size: 44px;
    font-weight: 650;
    line-height: 1.05;
    letter-spacing: -0.025em;
    text-wrap: balance;
  }
  .demo-endcard {
    position: fixed;
    inset: 0;
    z-index: 1400;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    padding: 42px 52px 0;
    color: var(--ink);
    background: var(--lemon);
    font-family: var(--sans);
  }
  .demo-endcard .ec-top {
    display: flex;
    justify-content: space-between;
    font-family: var(--mono);
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }
  .demo-endcard .ec-main { flex: 1; padding-top: 68px; }
  .demo-endcard .ec-kicker {
    margin: 0 0 18px;
    font-family: var(--mono);
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .demo-endcard h1 {
    margin: 0;
    font-family: var(--display);
    font-size: 132px;
    font-weight: 400;
    line-height: 0.79;
    letter-spacing: -0.06em;
    text-transform: uppercase;
  }
  .demo-endcard h1 span { color: var(--blue); }
  .demo-endcard .ec-sub {
    margin: 34px 0 0;
    font-size: 25px;
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }
  .demo-endcard .ec-band {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 24px;
    margin: 0 -52px;
    padding: 24px 52px 28px;
    color: var(--paper);
    background: var(--blue);
    font-family: var(--mono);
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }
  .demo-endcard .ec-big {
    font-family: var(--display);
    font-size: 56px;
    line-height: 0.7;
    letter-spacing: -0.05em;
  }
`;

const CURSOR_SVG = [
  '<svg viewBox="0 0 34 40" aria-hidden="true">',
  '<path d="M4 3 L30 20 L18.2 21.9 L24.4 34.2 L18.7 37 L12.4 24.6 L4 33 Z"',
  ' fill="#11150f" stroke="#fbfaf5" stroke-width="2.2" stroke-linejoin="round"/>',
  '</svg>',
].join('');

const ENDCARD_HTML = [
  '<div class="demo-endcard" id="demo-endcard">',
  '  <div class="ec-top"><span>Pagework</span><span>A local PDF workbench</span></div>',
  '  <div class="ec-main">',
  '    <p class="ec-kicker">One HTML file. No install.</p>',
  '    <h1>Fix a PDF.<br><span>Upload nothing.</span></h1>',
  '    <p class="ec-sub">Reorder, rotate, remove, export. All in one tab.</p>',
  '  </div>',
  '  <div class="ec-band"><span>No upload · No account · No watermark</span><span class="ec-big">PW</span></div>',
  '</div>',
].join('\n');

const browser = await launchBrowser();
let context;
let video;
const marks = {};

try {
  context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    recordVideo: { dir: rawDir, size: { width: WIDTH, height: HEIGHT } },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}));

  const recordingEpoch = Date.now();
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#emptyState');
  await page.addStyleTag({ content: DEMO_CSS });

  await page.evaluate(
    ({ cursorSvg }) => {
      const style = document.createElement('style');
      style.textContent = '#demo-caption .demo-caption-title, #demo-caption .demo-caption-label { will-change: transform, opacity; }';
      document.head.append(style);

      const cursor = document.createElement('div');
      cursor.id = 'demo-cursor';
      cursor.innerHTML = cursorSvg;
      cursor.style.transform = 'translate3d(1040px, 650px, 0)';
      document.body.append(cursor);

      const caption = document.createElement('div');
      caption.id = 'demo-caption';
      caption.innerHTML = '<div class="demo-caption-label"></div><div class="demo-caption-title"></div>';
      document.body.append(caption);

      const state = { x: 1040, y: 650 };
      window.__demoMoveCursor = (x, y, duration) =>
        new Promise((resolve) => {
          const startX = state.x;
          const startY = state.y;
          const start = performance.now();
          const step = (now) => {
            const t = Math.min(1, (now - start) / Math.max(1, duration));
            const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
            const cx = startX + (x - startX) * eased;
            const cy = startY + (y - startY) * eased;
            cursor.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
            state.x = cx;
            state.y = cy;
            if (t < 1) requestAnimationFrame(step);
            else {
              state.x = x;
              state.y = y;
              resolve();
            }
          };
          requestAnimationFrame(step);
        });
      window.__demoClickPulse = () => {
        cursor.firstElementChild.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(0.8)' }, { transform: 'scale(1)' }],
          { duration: 180, easing: 'ease-out' },
        );
      };
    },
    { cursorSvg: CURSOR_SVG },
  );

  const setCaption = async (label, title) => {
    await page.evaluate(
      ({ label, title }) => {
        const caption = document.querySelector('#demo-caption');
        caption.querySelector('.demo-caption-label').textContent = label;
        caption.querySelector('.demo-caption-title').textContent = title;
        for (const el of caption.children) {
          el.animate(
            [
              { opacity: 0, transform: 'translateY(10px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ],
            { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' },
          );
        }
      },
      { label, title },
    );
  };

  const cursorTo = async (locator, duration = 700) => {
    await locator.waitFor({ state: 'visible' });
    const box = await locator.boundingBox();
    if (!box) throw new Error('No bounding box for cursor target');
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    await page.evaluate(({ x, y, duration }) => window.__demoMoveCursor(x, y, duration), { x, y, duration });
    await wait(120);
  };

  const clickAt = async (locator, after = 450) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('No bounding box for click target');
    await page.mouse.click(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
    await page.evaluate(() => window.__demoClickPulse());
    await wait(after);
  };

  const removeToasts = () => page.evaluate(() => document.querySelectorAll('.toast').forEach((toast) => toast.remove()));

  const waitForThumbs = () =>
    page.waitForFunction(
      () => {
        const cards = document.querySelectorAll('.page-card').length;
        const loaded = [...document.querySelectorAll('.tile-preview.is-loaded .tile-img')];
        return cards === loaded.length && loaded.every((img) => img.naturalWidth > 0);
      },
      null,
      { timeout: 25000 },
    );

  await page.evaluate(() => document.fonts.ready);
  marks.ready = Date.now();
  await wait(450);

  // HOLD ON THE EMPTY TABLE
  await setCaption('PAGEWORK — LOCAL PDF WORKBENCH', 'Fix a PDF. Upload nothing.');
  await wait(5200);
  marks.hook = Date.now();

  // 01 — TRY IT
  await setCaption('01 / TRY IT', 'Seven pages, a little out of sorts.');
  await cursorTo(page.locator('#sampleBtn'), 850);
  await clickAt(page.locator('#sampleBtn'), 200);
  await page.waitForFunction(() => document.querySelectorAll('.page-card').length === 7, null, { timeout: 15000 });
  await waitForThumbs();
  await wait(1700);
  await removeToasts();

  // 02 — TURN
  await setCaption('02 / TURN', 'Turn the sideways page upright.');
  const turned = page.locator('.page-card').nth(2).locator('.tile-select');
  await cursorTo(turned, 850);
  await clickAt(turned, 350);
  await cursorTo(page.locator('#rotateRightBtn'), 700);
  await clickAt(page.locator('#rotateRightBtn'), 250);
  await waitForThumbs();
  await wait(1100);

  // 03 — ORDER
  await setCaption('03 / ORDER', 'Put page 04 back after page 03.');
  await cursorTo(page.locator('#moveLaterBtn'), 650);
  await clickAt(page.locator('#moveLaterBtn'), 250);
  await wait(1200);

  // 04 — TRIM
  await setCaption('04 / TRIM', 'Lose the draft.');
  await page.keyboard.press('Escape');
  await wait(300);
  await page.evaluate(() => window.scrollTo({ top: 260, behavior: 'smooth' }));
  await wait(850);
  await cursorTo(page.locator('.page-card').nth(4).locator('.tile-select'), 800);
  await clickAt(page.locator('.page-card').nth(4).locator('.tile-select'), 500);
  await cursorTo(page.locator('#deleteSelectedBtn'), 650);
  await clickAt(page.locator('#deleteSelectedBtn'), 250);
  await page.waitForFunction(() => document.querySelectorAll('.page-card').length === 6, null, { timeout: 10000 });
  await waitForThumbs();
  await wait(1400);
  await removeToasts();

  // 05 — TAKE
  await setCaption('05 / TAKE', 'Export one clean file.');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await wait(900);
  const downloadPromise = page.waitForEvent('download');
  await cursorTo(page.locator('#exportBtn'), 700);
  await clickAt(page.locator('#exportBtn'), 200);
  await downloadPromise;
  await wait(1400);

  // 06 — THE POINT
  await setCaption('06 / DONE', 'No upload. No account. No watermark.');
  await wait(2950);

  // Closing card.
  await page.evaluate(
    ({ endcardHtml }) => {
      document.querySelector('#demo-cursor')?.remove();
      const holder = document.createElement('div');
      holder.innerHTML = endcardHtml;
      const endcard = holder.firstElementChild;
      endcard.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
      document.body.append(endcard);
    },
    { endcardHtml: ENDCARD_HTML },
  );
  await wait(3500);
  marks.end = Date.now();

  if (errors.length) console.warn('Page errors during recording:', errors);
  video = page.video();
  const videoPath = await video.path();
  await context.close();
  context = undefined;
  await fs.copyFile(videoPath, path.join(temp, 'raw.webm'));
  console.log('Recorded video:', path.join(temp, 'raw.webm'));
  console.log('setup → hook:', Math.round((marks.hook - recordingEpoch) / 100) / 10, 's; hook → end:', Math.round((marks.end - marks.hook) / 100) / 10, 's');
} finally {
  if (context) await context.close();
  await browser.close();
}

const raw = path.join(temp, 'raw.webm');
const mp4 = path.join(demoDir, 'pagework-demo.mp4');
const TRIM_START_SECONDS = 2.0;
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', raw], { encoding: 'utf8' }).trim();
console.log('raw duration:', probe, 's');

execFileSync(
  'ffmpeg',
  [
    '-y',
    '-i',
    raw,
    '-ss',
    String(TRIM_START_SECONDS),
    '-vf',
    'fps=30',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '19',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4,
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
console.log('Wrote', mp4, Math.round((await fs.stat(mp4)).size / 1024), 'kB');

const poster = path.join(demoDir, 'pagework-demo-poster.png');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1.4', '-i', mp4, '-frames:v', '1', poster]);
console.log('Wrote', poster);

await fs.rm(temp, { recursive: true, force: true });
