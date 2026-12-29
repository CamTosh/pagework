import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import fs from 'node:fs/promises';
import path from 'node:path';

const outDir = path.resolve('test-fixtures');
await fs.mkdir(outDir, { recursive: true });

async function makeDoc(fileName, pageSpecs) {
  const doc = await PDFDocument.create();
  doc.setTitle(fileName);
  doc.setCreator('Pagework test fixture');
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  for (const spec of pageSpecs) {
    const { width = 595.28, height = 841.89, label, sub = '', rotation = 0, fill = '#f6f2e8', ink = '#12150f' } = spec;
    const page = doc.addPage([width, height]);
    const { r, g, b } = hex(fill);
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(r, g, b) });
    const { r: ir, g: ig, b: ib } = hex(ink);
    page.drawText(label, { x: 48, y: height - 142, size: 66, font: bold, color: rgb(ir, ig, ib) });
    if (sub) {
      page.drawText(sub, { x: 50, y: height - 190, size: 17, font: regular, color: rgb(ir, ig, ib) });
    }
    page.drawRectangle({ x: 48, y: 64, width: width - 96, height: 2, color: rgb(ir, ig, ib) });
    page.drawText(`${fileName} — page ${doc.getPageCount()}`, { x: 48, y: 42, size: 10, font: regular, color: rgb(ir, ig, ib) });
    if (rotation) page.setRotation(degrees(rotation));
  }

  const bytes = await doc.save();
  await fs.writeFile(path.join(outDir, fileName), bytes);
  console.log('wrote', fileName, bytes.length);
}

function hex(value) {
  const clean = value.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

await makeDoc('alpha-notes.pdf', [
  { label: 'ALPHA', sub: 'A three-page test document. Page one of three.', fill: '#f2efe4' },
  { label: 'PAGE 2', sub: 'This page is stored sideways (90°).', rotation: 90, fill: '#e6f451' },
  { label: 'PAGE 3', sub: 'The last page of the alpha document.', fill: '#dde2d2' },
]);

await makeDoc('beta-sheet.pdf', [
  { label: 'BETA 1', sub: 'A wide landscape page.', width: 841.89, height: 595.28, fill: '#dbe7ff', ink: '#163ed6' },
  { label: 'BETA 2', sub: 'The second beta page.', width: 792, height: 612, fill: '#fbfaf5' },
]);

await fs.writeFile(path.join(outDir, 'not-a-pdf.txt'), 'This is plainly not a PDF.\n');
console.log('wrote not-a-pdf.txt');
