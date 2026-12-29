import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerSource from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import { PDFDocument, degrees } from 'pdf-lib';

// pdf.js ships its worker as an ES module. A module worker created from a
// blob URL is blocked when this single HTML file is opened from disk, so turn
// the final `export` into a classic script and boot a classic blob worker.
// WorkerMessageHandler initialises itself from `self` in that mode.
const workerScript = pdfWorkerSource
  .replace(/export\s*\{\s*WorkerMessageHandler\s*\};\s*$/, '')
  .replaceAll('import.meta.url', 'self.location.href');
const workerBlob = new Blob([workerScript], { type: 'text/javascript' });
const workerUrl = URL.createObjectURL(workerBlob);
const pdfWorker = new Worker(workerUrl, { name: 'pagework-pdf-worker' });
pdfjsLib.GlobalWorkerOptions.workerPort = pdfWorker;

/**
 * Open a PDF for preview. pdf.js takes ownership of the buffer it is given,
 * so callers pass a copy and keep their own bytes for export.
 */
export async function openPdf(bytes) {
  const task = pdfjsLib.getDocument({
    data: bytes.slice(),
    disableWorkerRendering: true,
  });
  try {
    return await task.promise;
  } catch (error) {
    if (error && error.name === 'PasswordException') {
      error.pageworkKind = 'password';
    } else if (error && (error.name === 'InvalidPDFException' || error.name === 'FormatError')) {
      error.pageworkKind = 'invalid';
    } else {
      error.pageworkKind = 'open';
    }
    throw error;
  }
}

/** Read just what the bench needs to know about every page. */
export async function readPages(doc) {
  const pages = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const rawRotation = Number.isFinite(page.rotate) ? page.rotate : 0;
    pages.push({
      pageNumber,
      origRotation: ((rawRotation % 360) + 360) % 360,
      width: viewport.width,
      height: viewport.height,
    });
    page.cleanup();
  }
  return pages;
}

/**
 * Rasterise one page for display. `rotation` is the absolute viewing rotation
 * (original page rotation already added).
 */
export async function renderPageImage(doc, pageNumber, rotation, maxSide = 640, mime = 'image/jpeg', quality = 0.9) {
  const page = await doc.getPage(pageNumber);
  try {
    const base = page.getViewport({ scale: 1, rotation });
    const scale = maxSide / Math.max(base.width, base.height);
    const viewport = page.getViewport({ scale, rotation });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser could not create a drawing canvas.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport, background: '#ffffff', intent: 'display' }).promise;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
    if (!blob) throw new Error('This browser could not encode the page preview.');
    return { blob, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height };
  } finally {
    page.cleanup();
  }
}

/**
 * Build a fresh PDF from the ordered items on the bench. Copying pages keeps
 * the original page contents and resources; only page rotation is changed.
 */
export async function buildPdf({ items, sources, title }) {
  if (!items.length) throw new Error('There are no pages to export.');

  const output = await PDFDocument.create();
  const loaded = new Map();

  for (const item of items) {
    if (!loaded.has(item.sourceId)) {
      const source = sources.get(item.sourceId);
      if (!source) throw new Error('A source PDF is missing from this tab.');
      loaded.set(item.sourceId, await PDFDocument.load(source.bytes, { updateMetadata: false }));
    }
    const [page] = await output.copyPages(loaded.get(item.sourceId), [item.sourcePage - 1]);
    const absoluteRotation = (((item.origRotation + item.rotation) % 360) + 360) % 360;
    page.setRotation(degrees(absoluteRotation));
    output.addPage(page);
  }

  output.setTitle(title || 'Pagework export');
  output.setAuthor('');
  output.setSubject('');
  output.setCreator('Pagework — local PDF workbench');
  output.setProducer('Pagework');
  output.setCreationDate(new Date());
  const bytes = await output.save();
  return new Blob([bytes], { type: 'application/pdf' });
}
