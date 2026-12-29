import { PDFDocument, degrees } from 'pdf-lib';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './chrome.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = project;
const outPdf = path.join(project, 'assets', 'pagework-specimen.pdf');
const outModule = path.join(project, 'src', 'sample-data.js');
const shotDir = path.join(project, 'screenshots');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
};

const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
    const filePath = path.resolve(root, `.${pathname}`);
    if (!filePath.startsWith(root + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    const data = await fs.readFile(filePath);
    res.writeHead(200, { 'content-type': mime[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const browser = await launchBrowser();

try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(`http://127.0.0.1:${port}/sample/sample.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'screen' });
  await page.waitForTimeout(300);

  const pageCount = await page.locator('.page').count();
  console.log('sample pages:', pageCount);
  console.log('document fonts loaded:', await page.evaluate(() => ({ archivo: document.fonts.check('40px "Archivo Black"'), instrument: document.fonts.check('16px "Instrument Sans"'), mono: document.fonts.check('12px "DM Mono"') })));

  // Check that content stays inside each page.
  const overflow = await page.evaluate(() => {
    const problems = [];
    for (const pageEl of document.querySelectorAll('.page')) {
      const pageRect = pageEl.getBoundingClientRect();
      for (const el of pageEl.querySelectorAll('*')) {
        if (el.closest('.turned-inner')) continue; // the whole inner spread is rotated on purpose
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.right > pageRect.right + 1 || r.bottom > pageRect.bottom + 1 || r.left < pageRect.left - 1 || r.top < pageRect.top - 1) {
          problems.push({ page: pageEl.dataset.page, tag: el.tagName, cls: el.className, right: Math.round(r.right - pageRect.right), bottom: Math.round(r.bottom - pageRect.bottom), text: (el.textContent || '').trim().slice(0, 30) });
        }
      }
    }
    return problems;
  });
  console.log('overflow problems:', overflow.length);
  for (const problem of overflow.slice(0, 10)) console.log(problem);

  await fs.mkdir(shotDir, { recursive: true });
  for (let i = 0; i < pageCount; i += 1) {
    const numberOf = await page.locator('.page').nth(i).getAttribute('data-page');
    await page.locator('.page').nth(i).screenshot({ path: path.join(shotDir, `sample-${String(i + 1).padStart(2, '0')}-${numberOf}.png`) });
  }

  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: outPdf,
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
  });

  console.log('page errors:', errors);
} finally {
  await browser.close();
  server.close();
}

const raw = await fs.readFile(outPdf);
const pdf = await PDFDocument.load(raw);
// The sideways page is a genuine landscape page set to 270°: the viewer
// shows it sideways, and Pagework's "Rotate right" turns it upright.
const printedPages = pdf.getPages();
const sideways = printedPages[2];
if (Math.round(sideways.getWidth()) < Math.round(sideways.getHeight())) {
  throw new Error('Expected the turned page to be printed landscape.');
}
sideways.setRotation(degrees(270));

pdf.setTitle('The Pocket Proof — a Pagework specimen');
pdf.setAuthor('Pagework');
pdf.setSubject('A seven-page specimen for Pagework, a local PDF workbench.');
pdf.setKeywords(['Pagework', 'PDF', 'specimen', 'page design']);
pdf.setCreator('Pagework specimen — printed from a browser tab');
pdf.setProducer('Pagework specimen');
await fs.writeFile(outPdf, await pdf.save());

console.log('printed PDF pages:', pdf.getPageCount());
for (const [i, p] of pdf.getPages().entries()) {
  console.log(i + 1, 'size', Math.round(p.getWidth()), 'x', Math.round(p.getHeight()), 'rotation', p.getRotation().angle);
}

const finalBytes = await fs.readFile(outPdf);
const base64 = finalBytes.toString('base64');
await fs.writeFile(outModule, `// Generated by scripts/make-sample.mjs — do not edit by hand.\nexport const SAMPLE_PDF_BASE64 = ${JSON.stringify(base64)};\n`);
console.log('specimen bytes:', finalBytes.length, '| base64 chars:', base64.length, '| module:', outModule);
