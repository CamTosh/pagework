# Pagework — launch notes

These are notes for talking about Pagework without turning it into something it is not. Pagework is not an AI launch. Its edge is simpler: **a real PDF editor whose files never leave the browser tab, packaged as one HTML file**.

## The one line

**Fix a PDF. Upload nothing.**

Other versions:

- A PDF workbench that stays in this tab.
- Your PDF editor shouldn't get your files.
- One HTML file. No upload. No account. No watermark.

## Why someone might care

- **No upload means no trust ask.** No account, no email wall, no watermark, no cloud.
- **One file.** `Pagework.html` is 2.5 MB and contains the interface, fonts, PDF renderer, PDF writer, worker and sample. It runs from disk with no network connection.
- **It is a real editor, not a viewer.** Pages from multiple PDFs share one ordered bench. Drag to reorder, rotate, delete, undo, preview, save selected pages, export one clean file.
- **The proof preserves the document.** Export copies the original PDF pages instead of rasterising them. Text stays text and vector stays vector.
- **The demo is useful by itself.** **Try the specimen** loads *The Pocket Proof*, a designed seven-page PDF that is sideways, out of order and has a draft page. The user fixes it in four gestures.
- **It has a point of view.** A proofing table, job ticket, registration mark and misregistration selection — not another generic hero, gradient and dashboard.

## Demo video

`demo/pagework-demo.mp4` is 30 seconds, 1600 × 900, 30 fps H.264, no audio, with captions built in so it works muted.

Beats in order:

1. **Hook** on the empty bench — *Fix a PDF. Upload nothing.*
2. **Try it** — the specimen loads as seven live pages.
3. **Turn** — select page 04, rotate it right; the `270°` tab clears and the blue spread sits upright.
4. **Order** — click *Later* once; page 04 moves after page 03.
5. **Trim** — select the draft, Delete; the bench drops from seven to six pages.
6. **Take** — Export PDF; the browser downloads `pagework-specimen-edited.pdf`, six pages, in order.
7. **Point** — *No upload. No account. No watermark.*
8. **End card** — yellow field, blue band: *Fix a PDF. Upload nothing.*

Poster frame: `demo/pagework-demo-poster.png`. There is no voice-over and no licensed music.

## Draft main post

> I gave myself a day off and spent it building a PDF editor that never sees your files.
>
> Drop in PDFs → turn pages upright → put them in order → drop the draft → export one clean file. It runs entirely in one browser tab. One HTML file, 2.5 MB. No upload, no account, no watermark.
>
> 30 seconds, sound off:

Attach `pagework-demo.mp4`. Keep any link for the first reply, not the main post. If you put the file on a URL, say plainly that it is a single self-contained HTML file; if you attach it instead, say that rather than implying there is a hosted service.

## First reply (copy)

> What's inside:
> • multiple PDFs on one bench, reorder + rotate + delete
> • real page previews, undo/redo, keyboard controls
> • export all pages or export just the selected ones
> • a seven-page designed specimen to try it without digging up a PDF
>
> It's page-level editing only: no OCR, no text rewriting, no sign-up and no server. The demo above is me fixing the specimen with 3 clicks + a scroll.
>
> Source and the single file are here: https://github.com/CamTosh/pagework

## Alternate shorter post

> Your PDF editor doesn't need to see your files.
>
> Pagework is one 2.5 MB HTML file: reorder, rotate, delete and export PDF pages entirely in the browser tab. Works offline. No account, no upload, no watermark.
>
> Built in a day off. 30s demo:

## Proof to show, in this order

1. **The before/after pair** — `screenshots/product-specimen.png` then `screenshots/product-selected.png`: seven pages, a `270°` chip, a draft; then six pages in folio order with page 04 upright.
2. **The 30-second demo** — the whole workflow, not a feature list.
3. **The specimen itself** — `assets/pagework-specimen.pdf`; open it, try to fix it. `assets/the-pocket-proof-fixed.pdf` is the finished six-page result.
4. **Receipts** — `npm test` has 21 browser checks; `npm run check:offline` opens a lone copy of the HTML from a temp folder, loads the specimen, exports it, and sees **zero network requests**.
5. **The mechanics** — a small quote from `DESIGN.md` about the misregistration selection and job ticket, if a design audience is part of the room.

## Claims to keep honest

Say: local-only, one HTML file, no upload, no account, no watermark, works offline, real previews, undo/redo, page-level edits, text/vector preserved in export.

Don't say: "AI", "free forever", "replaces Adobe", "handles every PDF flawlessly", "encrypted". Pagework refuses password-protected PDFs, does no OCR or text editing, and has not been automation-tested across every browser. It has 21 Chrome checks on macOS at desktop size and mobile layout checks at 390 × 844.

## Before posting

- Decide on hosting or attach `Pagework.html` directly. The local file path in this repository is not a public URL.
- Upload `demo/pagework-demo.mp4` natively (don't link to an external video host if you want the timeline to autoplay muted).
- Keep the main post link-free; put the file link in the first reply.
- Stay in the replies for the first hour. The best follow-up is not a feature list — it is someone's real messy PDF fixed in public, or a concrete question about what the tool should do next.
- If the video gets replies about the sample: the specimen is at page 02 of the file, and the misordered/sideways/draft pages are intentional.
- Open the exported test PDFs in a second viewer (Preview, Acrobat, Chrome) before inviting people to trust the writer.

## Not done yet

- A hosted URL and a short landing page.
- A recorded voice-over version (the captions are complete without one).
- Cross-browser automated checks; Firefox/Safari manual pass.
- Real-world feedback on which page-level operation is most missed: page number stamping, page-size normalisation and split-by-range are the obvious next three.
