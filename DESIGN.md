# Pagework — design notes

## The brief I set myself

**Subject:** a browser PDF workbench for anyone who has a messy document and does not want to hand it to a website.  
**Single job:** take pages in, make one clean file out.  
**Audience:** people sending contracts, applications, reading packets, or small-business paperwork. They are not designers, but they know when a tool feels cheap.  
**Thesis:** privacy is not a banner or a badge — it is the physical feeling of working at a small print desk in one room, with everything within reach.

## Direction: the proofing table

Pagework's world is a print shop proof: a printed job ticket pinned beside a self-healing cutting mat, sheets laid out in export order with folio tabs, a registration mark in the corner. That gave the interface its structure instead of overlaying a generic app frame with "paper" decoration.

- The **job ticket** is the sidebar: page count, export name, sources, privacy note, keyboard reference. On narrow screens it moves below the bench rather than becoming a hamburger.
- The **bench** is a sage cutting-mat grid with a visible "Export order — left to right, top to bottom" rule. That rule is information, not ornament.
- A selected page does not just get an outline. It lifts two pixels and grows a flat **cobalt misregistration shadow** (7 px right/down), like a second ink plate out of alignment. Its folio tab flips to white on blue. This is the one loud gesture; the rest stays quiet.
- A rotated page gets a small **lemondrop rotation tab** (`90°`, `270°`) so a sideways thumbnail is never mistaken for a rendering bug.

### What I rejected

- The default cream + serif + terracotta landing page. This is a tool, not a manifesto. The empty state is left-aligned type, not a centred hero with feature cards.
- Dark-mode gradients, glassmorphism, purple glows, floating pill-arsenals, and big-number stats. None of them say anything about pages.
- Numbering steps just for visual rhythm. Numbered things on the page have jobs: page folios, export order, the three moves in the guide.
- A "PDF to Word / AI summarise / sign here" kitchen sink. The restriction to page-level moves is the product; the copy says so.
- Putting a long marketing landing page before the app. Double-click → the tool itself, with a live specimen one click away.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#10140e` | type, selection bar, outline |
| `--paper` | `#f3f1e8` | ticket surface, default page field |
| `--paper-bright` | `#fbfaf5` | page cards, toast |
| `--mat` | `#dde2d2` | cutting-mat bench, 28 px rule grid at 5% ink |
| `--blue` | `#2247ee` | primary action, selection, registration mark |
| `--lemon` | `#e6f451` | proof sticker, rotation tab, selection count, small highlights |
| `--red` | `#cf4328` | destructive hover, draft stamp, error toast border |
| `--blue-deep` | `#1735c7` | primary hover |
| `--line` / `--line-strong` | 14% / 36% ink | hairlines and boundaries |

Roles by type:

- **Archivo Black** — poster-weight display at 24–103 pt. Wordmark, "ON THE BENCH", empty-state headline, big folio numerals, sample headlines. Used with tight tracking and line-height below 0.9.
- **Instrument Sans Variable** — everything you read or click. 400–650 weight, 15 px base. It keeps long instructions plain and keeps buttons from feeling like kids' blocks.
- **DM Mono** — the machine's voice: labels, folio tabs, source page numbers, rotated angles, keyboard references, case-like metadata. 10 px, 0.1–0.15 em tracking, uppercase.

No pure white and no pure black layout fields. The darkest field is ink, the lightest is paper-bright. The only large blue field is the deliberate turn-page spread in the sample and the primary export action.

## Layout and composition

```
desktop                           tablet / phone
┌ topbar ────────────────────┐    ┌ topbar: brand+history   ┐
│ job ticket │ cutting mat    │    │ actions                 │
│ 06         │ pages in       │    ├─────────────────────────┤
│ export     │ export order   │    │ ON THE BENCH / 2 cols   │
│ sources    │ [01] [02]      │    │ [01] [02]               │
│ privacy    │ [03] [04]      │    ├─────────────────────────┤
│            │ [05] [06]      │    │ job ticket (full width) │
└────────────┴────────────────┘    └─────────────────────────┘
```

- Ticket is a 304 px sticky column on desktop, 282 px at medium width, then moves beneath the bench at 940 px. Topbar goes two rows below 760 px.
- Cards are CSS grid `auto-fill minmax(210px, 1fr)`; the grid becomes two columns at 700 px. The page preview keeps a 4:5 field so mixed page sizes don't produce ragged rows. The actual page image is fit inside and can be landscape.
- The selection bar is a fixed dark docket at bottom centre. On small screens it splits into count/close row plus a three-column action grid. The caption bar in the demo is not part of the product.
- Dialogs use the native `<dialog>` element so focus trapping, Escape and return focus are browser-managed. The preview is a dark room; the keyboard reference is a white paper slip with a blue offset shadow.

## Signature & motion

- **Misregistration selection** — selected pages take an offset blue plate. It is the app's only "3D" effect and it's flat offset, not a blur.
- **Loading** — a slow diagonal shimmer on the paper field hints that a page is being drawn. Two render jobs max; visible rows first.
- **Small motion only** — hover lifts on cards, button offsets, toast entrance, caption transition. Everything is removed under `prefers-reduced-motion`.
- No auto-playing carousel, no floating shapes, no confetti.

## Accessibility and behaviour

- Native buttons, `aria-pressed` on every page selector and Select all, labelled icon buttons, a live region for structural announcements, toasts with `role=status/alert`, native dialog semantics.
- Visible `:focus-visible` blue outlines; lemon outline on the dark selection bar. Keyboard: select all, rotate, delete, undo/redo, escape, arrow navigation in preview.
- Focus does not get stolen mid-task; the export field suppresses global shortcuts.
- Error toasts say what happened and what to do: unreadable file vs. password-protected PDF. Removing pages is reversible via Undo and a toast action.
- Touch support is deliberately honest: dragging is pointer-only, but Earlier/Later gives the same result. Buttons are >= 38 px; large taps are 50 px.
- Copy is written from the user's side of the screen: "Stays on this device", "Click a page to select it", "The files go from your disk to this tab, and that's the whole trip." Buttons keep their names through the flow: Export PDF → "Exported …", Save selected → "Saved …", Delete → "Removed …".

## The specimen

*The Pocket Proof — a field guide to putting pages in their place.* It is a 6-page guide with one interloper, made to feel like a small independent print object:

1. **01 Cover** — lemon field, black display type, blue band and a 01 numeral.
2. **02 The order of things** — a contents page with the intended folios 03–06, plus a callout explaining that the specimen is out of sorts on purpose.
3. **04 Sideways, by accident.** — the real page is landscape, saved with `/Rotate 270`. In Pagework it arrives sideways with a `270°` tab. Turning it right makes it upright at 0°.
4. **03 Three moves, then done.** — Trim. Turn. Order. The last step is export; the button names in the guide match the app.
5. **Draft** — a red stamp, a paper background with diagonal rules and reasons for removal. The page has no folio. Delete it.
6. **05 The small print** — a checklist, plus the actual small print about local-only edits and exporting before closing the tab.
7. **06 Colophon** — ink field, lemon "SEND IT.", a registration mark that echoes the brand mark, the typefaces and the "built for a day off" line.

File order is deliberately `01, 02, 04, 03, DRAFT, 05, 06`. A user fixes it by turning page 04 right, moving it after page 03, and deleting the draft — after which the six pages export in folio order. The sample is generated from HTML/CSS by Chrome's PDF engine; see [scripts/make-sample.mjs](scripts/make-sample.mjs). Tabs and underscores in labels are real text; there are no screenshots in the sample.

The empty-state illustration echoes the same system: a white specimen sheet with a cobalt offset, a lemon sheet behind it, the word PDF, "On the table. Off the record.", a blue "NO UPLOAD / NO ACCOUNT" sticker, crop marks and a figure caption. It disappears below 700 px so the empty screen leads with the actions.

## Small decisions worth keeping

- The export name field sits above sources because name choice is the last decision before export, and the field remains visible while working.
- Source rows show original page counts; after deletes they say `6 of 7 kept`, which answers "what happened to my file?"
- A rotation chip disappears at 0°; users only see a number when a page has been turned.
- The page footer says `p. 3` (original source page) while the folio tab shows current export position. Tooltip on the source label spells out "Original page 3 of …".
- Clear pages is not a modal confirm. It is a history action with Undo and a toast that names how many pages were removed.
- The sample data, font files and worker are inlined. Any build that reintroduces a network request fails the test's request assertion.
