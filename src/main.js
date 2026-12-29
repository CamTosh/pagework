import './styles.css';
import '@fontsource/archivo-black/latin-400.css';
import '@fontsource-variable/instrument-sans/wght.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';

import { buildPdf, openPdf, readPages, renderPageImage } from './pdf-engine.js';
import { SAMPLE_PDF_BASE64 } from './sample-data.js';

const byId = (id) => document.getElementById(id);

const dom = {
  topbar: document.querySelector('.topbar'),
  undoBtn: byId('undoBtn'),
  redoBtn: byId('redoBtn'),
  addBtn: byId('addBtn'),
  exportBtn: byId('exportBtn'),
  exportName: byId('exportName'),
  ticketCount: byId('ticketCount'),
  ticketCountLabel: byId('ticketCountLabel'),
  sourceList: byId('sourceList'),
  sourceCount: byId('sourceCount'),
  sourcesEmpty: byId('sourcesEmpty'),
  addBtnSide: byId('addBtnSide'),
  clearBtn: byId('clearBtn'),
  keysBtn: byId('keysBtn'),
  bench: byId('bench'),
  benchHead: byId('benchHead'),
  benchMeta: byId('benchMeta'),
  orderRule: byId('orderRule'),
  pageGrid: byId('pageGrid'),
  emptyState: byId('emptyState'),
  emptyAddBtn: byId('emptyAddBtn'),
  sampleBtn: byId('sampleBtn'),
  fileInput: byId('fileInput'),
  selectionBar: byId('selectionBar'),
  selectionCount: byId('selectionCount'),
  rotateLeftBtn: byId('rotateLeftBtn'),
  rotateRightBtn: byId('rotateRightBtn'),
  moveEarlierBtn: byId('moveEarlierBtn'),
  moveLaterBtn: byId('moveLaterBtn'),
  saveSelectedBtn: byId('saveSelectedBtn'),
  deleteSelectedBtn: byId('deleteSelectedBtn'),
  clearSelectionBtn: byId('clearSelectionBtn'),
  selectAllBtn: byId('selectAllBtn'),
  dropOverlay: byId('dropOverlay'),
  toastRegion: byId('toastRegion'),
  busyPill: byId('busyPill'),
  busyText: byId('busyText'),
  srStatus: byId('srStatus'),
  previewDialog: byId('previewDialog'),
  previewTitle: byId('previewTitle'),
  previewSub: byId('previewSub'),
  previewMeta: byId('previewMeta'),
  previewCloseBtn: byId('previewCloseBtn'),
  previewLoader: byId('previewLoader'),
  previewImg: byId('previewImg'),
  previewPrevBtn: byId('previewPrevBtn'),
  previewNextBtn: byId('previewNextBtn'),
  previewRotateLeftBtn: byId('previewRotateLeftBtn'),
  previewRotateRightBtn: byId('previewRotateRightBtn'),
  keysDialog: byId('keysDialog'),
  keysCloseBtn: byId('keysCloseBtn'),
};

const state = {
  items: [],
  selected: new Set(),
  sources: new Map(),
  exportName: '',
  nameTouched: false,
  busy: false,
};

const history = [];
const future = [];
let anchorId = null;
let idSeq = 0;

const cardNodes = new Map();
const thumbCache = new Map();
const thumbRequested = new Set();
const thumbFailed = new Set();
const thumbQueue = [];
let activeThumbs = 0;
let thumbScanRaf = 0;
let previewErrorToastShown = false;
const MAX_THUMB_RENDERS = 2;

let dragState = null;
let fileDragDepth = 0;

let previewId = null;
let previewToken = 0;
let previewUrl = null;

/* ——— Small helpers ——— */

function uid(prefix) {
  idSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${idSeq.toString(36)}`;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function pagesLabel(count) {
  return `${count} page${count === 1 ? '' : 's'}`;
}

function filesLabel(count) {
  return `${count} file${count === 1 ? '' : 's'}`;
}

function normalizeRotation(value) {
  return ((value % 360) + 360) % 360;
}

function totalRotation(item) {
  return normalizeRotation(item.origRotation + item.rotation);
}

function thumbKey(item) {
  return `${item.id}:${totalRotation(item)}`;
}

function shortName(name, max = 42) {
  if (!name) return 'Untitled';
  if (name.length <= max) return name;
  return `${name.slice(0, Math.max(1, max - 1))}…`;
}

function iconMarkup(name, className = 'icon') {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const PAPER_SIZES = [
  ['A3', 297, 420],
  ['A4', 210, 297],
  ['A5', 148, 210],
  ['B4', 250, 353],
  ['B5', 176, 250],
  ['Letter', 215.9, 279.4],
  ['Legal', 215.9, 355.6],
  ['Tabloid', 279.4, 431.8],
  ['Executive', 184.2, 266.7],
];

function describePage(item) {
  let width = item.width;
  let height = item.height;
  if (normalizeRotation(item.rotation) % 180 === 90) {
    [width, height] = [height, width];
  }
  const widthMm = (width * 25.4) / 72;
  const heightMm = (height * 25.4) / 72;
  const short = Math.min(widthMm, heightMm);
  const long = Math.max(widthMm, heightMm);
  const named = PAPER_SIZES.find(([, w, h]) => Math.abs(short - w) <= 3 && Math.abs(long - h) <= 3);
  const orientation = widthMm > heightMm ? 'landscape' : 'portrait';
  let label = `${named ? `${named[0]} · ` : ''}${Math.round(widthMm)} × ${Math.round(heightMm)} mm · ${orientation}`;
  const turned = totalRotation(item);
  if (turned !== 0) label += ` · turned ${turned}°`;
  return label;
}

/* ——— Toasts + announcements ——— */

function showToast(message, options = {}) {
  const { tone = 'info', action = null, duration = tone === 'error' ? 8500 : 6000 } = options;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.dataset.tone = tone;
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;
  toast.append(text);

  let timer = 0;
  function dismiss() {
    window.clearTimeout(timer);
    toast.remove();
  }

  if (action) {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action';
    actionBtn.textContent = action.label;
    actionBtn.addEventListener('click', () => {
      dismiss();
      action.run();
    });
    toast.append(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-dismiss';
  closeBtn.setAttribute('aria-label', 'Dismiss message');
  closeBtn.innerHTML = iconMarkup('close');
  closeBtn.addEventListener('click', dismiss);
  toast.append(closeBtn);

  while (dom.toastRegion.children.length >= 3) {
    dom.toastRegion.firstElementChild.remove();
  }
  dom.toastRegion.append(toast);

  timer = window.setTimeout(dismiss, duration);
  toast.addEventListener('mouseenter', () => window.clearTimeout(timer));
  toast.addEventListener('mouseleave', () => {
    timer = window.setTimeout(dismiss, 2500);
  });
}

function announce(message) {
  dom.srStatus.textContent = message;
}

/* ——— Busy state ——— */

function setBusy(message) {
  state.busy = message || false;
  dom.busyPill.hidden = !state.busy;
  if (state.busy) dom.busyText.textContent = message;
  dom.bench.setAttribute('aria-busy', state.busy ? 'true' : 'false');
  updateControls();
  syncSelection();
}

function updateControls() {
  const busy = Boolean(state.busy);
  const hasPages = state.items.length > 0;

  dom.undoBtn.disabled = busy || history.length === 0;
  dom.redoBtn.disabled = busy || future.length === 0;
  dom.addBtn.disabled = busy;
  dom.addBtnSide.disabled = busy;
  dom.emptyAddBtn.disabled = busy;
  dom.sampleBtn.disabled = busy;
  dom.exportBtn.disabled = busy || !hasPages;
  dom.exportBtn.title = hasPages ? `Export all ${pagesLabel(state.items.length)} as one PDF` : '';
  dom.clearBtn.disabled = busy || !hasPages;
  dom.selectAllBtn.disabled = busy || !hasPages;
  dom.fileInput.disabled = busy;
}

/* ——— History ——— */

function snapshotState() {
  return {
    items: state.items.map((item) => ({ ...item })),
    selected: new Set(state.selected),
  };
}

function remember() {
  const snapshot = snapshotState();
  history.push(snapshot);
  if (history.length > 60) history.shift();
  future.length = 0;
  return snapshot;
}

function restore(snapshot) {
  state.items = snapshot.items.map((item) => ({ ...item }));
  const existing = new Set(state.items.map((item) => item.id));
  state.selected = new Set([...snapshot.selected].filter((id) => existing.has(id)));
  anchorId = null;
}

function undo() {
  if (!history.length || state.busy) return;
  future.push(snapshotState());
  const previous = history.pop();
  restore(previous);
  renderAll();
  announce('Undone.');
}

function redo() {
  if (!future.length || state.busy) return;
  history.push(snapshotState());
  const next = future.pop();
  restore(next);
  renderAll();
  announce('Redone.');
}

function undoActionFor(marker) {
  return {
    label: 'Undo',
    run() {
      if (history[history.length - 1] !== marker) {
        showToast('That change is no longer the latest one. Undo the newer step first.', { tone: 'error' });
        return;
      }
      undo();
    },
  };
}

/* ——— Rendering: grid ——— */

function createPageCard(item) {
  const li = document.createElement('li');
  li.className = 'page-card';
  li.dataset.id = item.id;
  li.draggable = true;
  li.innerHTML = `
    <div class="card-top">
      <span class="tile-index"></span>
      <span class="tile-rot" hidden></span>
      <span class="grip" aria-hidden="true" title="Drag to reorder">${iconMarkup('grip')}</span>
      <button class="tile-view" type="button" tabindex="0">${iconMarkup('view')}</button>
    </div>
    <button class="tile-select" type="button" aria-pressed="false">
      <span class="tile-preview">
        <span class="tile-shimmer" aria-hidden="true"></span>
        <img class="tile-img" alt="" draggable="false">
        <span class="tile-fallback">Preview unavailable. The page can still be exported.</span>
      </span>
    </button>
    <div class="tile-foot">
      <span class="tile-file"></span>
      <span class="tile-src"></span>
    </div>
  `;
  return li;
}

function applyThumbState(node, item, key) {
  const img = node.querySelector('.tile-img');
  const preview = node.querySelector('.tile-preview');
  if (!img || !preview) return;

  if (thumbCache.has(key)) {
    const url = thumbCache.get(key);
    if (img.getAttribute('src') !== url) img.src = url;
    img.dataset.thumbKey = key;
    img.hidden = false;
    preview.classList.add('is-loaded');
    preview.classList.remove('is-error');
    return;
  }

  if (thumbFailed.has(key)) {
    img.dataset.thumbKey = '';
    img.removeAttribute('src');
    preview.classList.remove('is-loaded');
    preview.classList.add('is-error');
    return;
  }

  if (img.dataset.thumbKey !== key) {
    img.dataset.thumbKey = key;
    img.removeAttribute('src');
  }
  preview.classList.remove('is-loaded', 'is-error');
}

function updatePageCard(node, item, index, total) {
  const source = state.sources.get(item.sourceId);
  const selected = state.selected.has(item.id);
  const turned = totalRotation(item);
  const indexEl = node.querySelector('.tile-index');
  const rotEl = node.querySelector('.tile-rot');
  const selectBtn = node.querySelector('.tile-select');
  const viewBtn = node.querySelector('.tile-view');
  const fileEl = node.querySelector('.tile-file');
  const srcEl = node.querySelector('.tile-src');

  indexEl.textContent = pad2(index + 1);
  if (turned === 0) {
    rotEl.hidden = true;
    rotEl.textContent = '';
    rotEl.removeAttribute('title');
  } else {
    rotEl.hidden = false;
    rotEl.textContent = `${turned}°`;
    rotEl.title = `This page is turned ${turned}° in the export.`;
  }

  node.classList.toggle('is-selected', selected);
  selectBtn.setAttribute('aria-pressed', String(selected));
  selectBtn.setAttribute(
    'aria-label',
    `${selected ? 'Deselect' : 'Select'} page ${index + 1} of ${total}${turned ? `, turned ${turned} degrees` : ''}, from ${source ? source.name : 'this PDF'}`,
  );
  viewBtn.setAttribute('aria-label', `View page ${index + 1} larger`);
  viewBtn.title = 'View this page larger';

  fileEl.textContent = source ? source.name : 'Untitled PDF';
  fileEl.title = source ? source.name : '';
  srcEl.textContent = `p. ${item.sourcePage}`;
  srcEl.title = source ? `Original page ${item.sourcePage} of ${source.name}` : '';

  applyThumbState(node, item, thumbKey(item));
}

function renderGrid() {
  if (!state.items.length) {
    dom.pageGrid.replaceChildren();
    cardNodes.clear();
    return;
  }

  const wanted = new Set(state.items.map((item) => item.id));
  for (const [id, node] of [...cardNodes]) {
    if (!wanted.has(id)) {
      node.remove();
      cardNodes.delete(id);
    }
  }

  const total = state.items.length;
  state.items.forEach((item, index) => {
    let node = cardNodes.get(item.id);
    if (!node) {
      node = createPageCard(item);
      cardNodes.set(item.id, node);
    }
    dom.pageGrid.appendChild(node);
    updatePageCard(node, item, index, total);
  });
}

function clearGrid() {
  dom.pageGrid.replaceChildren();
  cardNodes.clear();
}

/* ——— Rendering: ticket + selection ——— */

function renderTicket() {
  const count = state.items.length;
  dom.ticketCount.textContent = pad2(count);
  dom.ticketCount.setAttribute('aria-label', `${pagesLabel(count)} on the bench`);
  dom.ticketCountLabel.textContent = `${count === 1 ? 'page' : 'pages'} on the bench`;

  if (document.activeElement !== dom.exportName) {
    dom.exportName.value = state.exportName;
  }

  const counts = new Map();
  for (const item of state.items) {
    counts.set(item.sourceId, (counts.get(item.sourceId) || 0) + 1);
  }
  const activeSources = [...state.sources.values()].filter((source) => (counts.get(source.id) || 0) > 0);

  dom.sourceList.replaceChildren();
  for (const source of activeSources) {
    const kept = counts.get(source.id) || 0;
    const total = source.pages.length;
    const li = document.createElement('li');
    li.className = 'source-item';
    li.title = `${source.name} — ${formatBytes(source.bytes.length)}`;

    const mark = document.createElement('span');
    mark.className = 'source-mark';
    mark.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'source-name';
    name.textContent = source.name;

    const meta = document.createElement('span');
    meta.className = 'source-meta';
    meta.textContent = kept === total ? pagesLabel(total) : `${kept} of ${total} kept`;

    li.append(mark, name, meta);
    dom.sourceList.append(li);
  }

  dom.sourceCount.textContent = activeSources.length ? filesLabel(activeSources.length) : '';
  dom.sourcesEmpty.hidden = activeSources.length > 0;
  dom.sourceList.hidden = activeSources.length === 0;
  dom.benchMeta.textContent = `${pagesLabel(count)} · ${filesLabel(activeSources.length)}`;
}

function canMoveSelection(delta) {
  const selected = state.selected;
  const items = state.items;
  if (!selected.size) return false;
  if (delta < 0) {
    for (let i = 1; i < items.length; i += 1) {
      if (selected.has(items[i].id) && !selected.has(items[i - 1].id)) return true;
    }
  } else {
    for (let i = items.length - 2; i >= 0; i -= 1) {
      if (selected.has(items[i].id) && !selected.has(items[i + 1].id)) return true;
    }
  }
  return false;
}

function syncSelection() {
  const count = state.selected.size;
  const busy = Boolean(state.busy);
  const allSelected = state.items.length > 0 && count === state.items.length;

  dom.selectionBar.hidden = count === 0;
  dom.selectionCount.textContent = `${count} selected`;
  dom.selectAllBtn.textContent = allSelected ? 'Deselect all' : 'Select all';
  dom.selectAllBtn.setAttribute('aria-pressed', String(allSelected));

  state.items.forEach((item, index) => {
    const node = cardNodes.get(item.id);
    if (!node) return;
    const selected = state.selected.has(item.id);
    const source = state.sources.get(item.sourceId);
    const turned = totalRotation(item);
    node.classList.toggle('is-selected', selected);
    const selectBtn = node.querySelector('.tile-select');
    selectBtn.setAttribute('aria-pressed', String(selected));
    selectBtn.setAttribute(
      'aria-label',
      `${selected ? 'Deselect' : 'Select'} page ${index + 1} of ${state.items.length}${turned ? `, turned ${turned} degrees` : ''}, from ${source ? source.name : 'this PDF'}`,
    );
  });

  if (count > 0) {
    dom.rotateLeftBtn.disabled = busy;
    dom.rotateRightBtn.disabled = busy;
    dom.moveEarlierBtn.disabled = busy || !canMoveSelection(-1);
    dom.moveLaterBtn.disabled = busy || !canMoveSelection(1);
    dom.saveSelectedBtn.disabled = busy;
    dom.deleteSelectedBtn.disabled = busy;
  }
}

function renderAll() {
  const hasPages = state.items.length > 0;
  dom.emptyState.hidden = hasPages;
  dom.benchHead.hidden = !hasPages;
  dom.orderRule.hidden = !hasPages;

  if (hasPages) {
    renderGrid();
  } else {
    clearGrid();
  }

  renderTicket();
  syncSelection();
  updateControls();
  scheduleThumbScan();

  if (dom.previewDialog.open) refreshPreview();
}

/* ——— Thumbnail queue ——— */

function scanForThumbs() {
  if (!state.items.length) return;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const margin = 600;

  for (const item of state.items) {
    const key = thumbKey(item);
    if (thumbCache.has(key) || thumbRequested.has(key) || thumbFailed.has(key)) continue;
    const node = cardNodes.get(item.id);
    if (!node) continue;
    const rect = node.getBoundingClientRect();
    if (rect.bottom < -margin || rect.top > viewportHeight + margin) continue;
    const source = state.sources.get(item.sourceId);
    if (!source) continue;
    thumbRequested.add(key);
    thumbQueue.push({
      key,
      doc: source.doc,
      pageNumber: item.sourcePage,
      rotation: totalRotation(item),
    });
  }
  pumpThumbs();
}

function scheduleThumbScan() {
  if (thumbScanRaf) return;
  thumbScanRaf = window.requestAnimationFrame(() => {
    thumbScanRaf = 0;
    scanForThumbs();
  });
}

function updateThumbForKey(key) {
  for (const item of state.items) {
    if (thumbKey(item) !== key) continue;
    const node = cardNodes.get(item.id);
    if (node) applyThumbState(node, item, key);
  }
}

function pumpThumbs() {
  while (activeThumbs < MAX_THUMB_RENDERS && thumbQueue.length) {
    const job = thumbQueue.shift();
    const stillNeeded = state.items.some((item) => thumbKey(item) === job.key);
    if (!stillNeeded) {
      thumbRequested.delete(job.key);
      continue;
    }

    activeThumbs += 1;
    renderPageImage(job.doc, job.pageNumber, job.rotation, 620)
      .then((result) => {
        thumbCache.set(job.key, result.url);
        updateThumbForKey(job.key);
      })
      .catch((error) => {
        console.warn('Pagework: could not draw a page preview', error);
        thumbFailed.add(job.key);
        updateThumbForKey(job.key);
        if (!previewErrorToastShown) {
          previewErrorToastShown = true;
          showToast('Couldn’t draw one page preview. The page can still be exported.', { tone: 'error' });
        }
      })
      .finally(() => {
        activeThumbs -= 1;
        pumpThumbs();
      });
  }
}

/* ——— Selection ——— */

function toggleSelection(id, extendRange) {
  if (state.busy) return;
  const index = state.items.findIndex((item) => item.id === id);
  if (index < 0) return;

  if (extendRange && anchorId) {
    const anchorIndex = state.items.findIndex((item) => item.id === anchorId);
    if (anchorIndex >= 0) {
      const low = Math.min(anchorIndex, index);
      const high = Math.max(anchorIndex, index);
      const range = new Set();
      for (let i = low; i <= high; i += 1) range.add(state.items[i].id);
      state.selected = range;
      syncSelection();
      return;
    }
  }

  if (state.selected.has(id)) state.selected.delete(id);
  else state.selected.add(id);
  anchorId = id;
  if (!state.selected.size) anchorId = null;
  syncSelection();
}

function clearSelection() {
  if (!state.selected.size) return;
  state.selected.clear();
  anchorId = null;
  syncSelection();
  announce('Selection cleared.');
}

function toggleSelectAll() {
  if (state.busy || !state.items.length) return;
  const allSelected = state.selected.size === state.items.length;
  if (allSelected) {
    state.selected.clear();
    anchorId = null;
    syncSelection();
    announce('Selection cleared.');
  } else {
    state.selected = new Set(state.items.map((item) => item.id));
    anchorId = state.items[0].id;
    syncSelection();
    announce(`Selected all ${pagesLabel(state.items.length)}.`);
  }
}

/* ——— Page mutations ——— */

function rotateItems(ids, delta) {
  const wanted = new Set(ids);
  const existing = state.items.filter((item) => wanted.has(item.id));
  if (!existing.length || state.busy) return;

  remember();
  for (const item of existing) {
    item.rotation = normalizeRotation(item.rotation + delta);
  }
  renderAll();
  announce(`Rotated ${pagesLabel(existing.length)} ${delta > 0 ? 'clockwise' : 'counterclockwise'}.`);
}

function rotateSelection(delta) {
  if (!state.selected.size) return;
  rotateItems([...state.selected], delta);
}

function deleteSelected() {
  if (!state.selected.size || state.busy) return;
  const count = state.selected.size;
  const marker = remember();
  state.items = state.items.filter((item) => !state.selected.has(item.id));
  state.selected.clear();
  anchorId = null;
  renderAll();
  showToast(count === 1 ? 'Removed 1 page.' : `Removed ${count} pages.`, { action: undoActionFor(marker) });
  announce(count === 1 ? 'Removed 1 page.' : `Removed ${count} pages.`);
}

function clearBench() {
  if (!state.items.length || state.busy) return;
  const count = state.items.length;
  const marker = remember();
  state.items = [];
  state.selected.clear();
  anchorId = null;
  renderAll();
  showToast(count === 1 ? 'Cleared 1 page.' : `Cleared ${count} pages.`, { action: undoActionFor(marker) });
  announce('Bench cleared.');
}

function moveSelected(delta) {
  if (!state.selected.size || state.busy || !canMoveSelection(delta)) return;
  const count = state.selected.size;
  remember();
  const items = state.items.slice();
  if (delta < 0) {
    for (let i = 1; i < items.length; i += 1) {
      if (state.selected.has(items[i].id) && !state.selected.has(items[i - 1].id)) {
        [items[i - 1], items[i]] = [items[i], items[i - 1]];
      }
    }
  } else {
    for (let i = items.length - 2; i >= 0; i -= 1) {
      if (state.selected.has(items[i].id) && !state.selected.has(items[i + 1].id)) {
        [items[i], items[i + 1]] = [items[i + 1], items[i]];
      }
    }
  }
  state.items = items;
  renderAll();
  announce(`Moved ${pagesLabel(count)} ${delta < 0 ? 'earlier' : 'later'}.`);
}

/* ——— Drag to reorder ——— */

function clearDropMarks() {
  for (const node of dom.pageGrid.querySelectorAll('.drop-before, .drop-after')) {
    node.classList.remove('drop-before', 'drop-after');
  }
}

function cleanupDrag() {
  clearDropMarks();
  for (const node of dom.pageGrid.querySelectorAll('.is-dragging')) {
    node.classList.remove('is-dragging');
  }
  dom.pageGrid.classList.remove('is-reordering');
  dragState = null;
}

function locateDrop(clientX, clientY) {
  const cards = [...dom.pageGrid.querySelectorAll('.page-card')];
  if (!cards.length) return null;

  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < cards.length; i += 1) {
    const rect = cards[i].getBoundingClientRect();
    const distance = (clientX - (rect.left + rect.width / 2)) ** 2 + (clientY - (rect.top + rect.height / 2)) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }

  const rect = cards[best].getBoundingClientRect();
  let before;
  if (clientY < rect.top) before = true;
  else if (clientY > rect.bottom) before = false;
  else before = clientX < rect.left + rect.width / 2;

  return { target: cards[best], before, insertIndex: best + (before ? 0 : 1) };
}

/* ——— File import ——— */

function looksLikePdf(bytes) {
  const length = Math.min(bytes.length, 1024);
  let head = '';
  for (let i = 0; i < length; i += 1) head += String.fromCharCode(bytes[i]);
  return head.includes('%PDF-');
}

function defaultExportName(filename) {
  const stem = (filename || 'pagework').replace(/\.[^.]+$/, '').trim() || 'pagework';
  return `${stem}-edited`;
}

function errorMessageFor(kind, name) {
  if (kind === 'password') return `“${name}” is password-protected. Unlock it first, then add it again.`;
  if (kind === 'invalid' || kind === 'notpdf') return `“${name}” isn’t a PDF Pagework can read. It may be damaged.`;
  return `Couldn’t open “${name}”. Try again or use another PDF.`;
}

async function addPdfFiles(fileList, options = {}) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  if (state.busy) {
    showToast('Still finishing the last job — try that again in a moment.', { tone: 'error' });
    return;
  }

  const wasEmpty = state.items.length === 0;
  const before = snapshotState();
  const addedSources = [];
  const errors = [];
  let addedPages = 0;

  setBusy('Reading PDF…');
  try {
    for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
      const file = files[fileIndex];
      const name = file.name || 'Untitled PDF';
      const many = files.length > 1;
      setBusy(many ? `Reading file ${fileIndex + 1} of ${files.length}…` : `Reading ${shortName(name, 34)}…`);

      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!bytes.length || !looksLikePdf(bytes)) {
          throw Object.assign(new Error('Not a PDF'), { pageworkKind: 'notpdf' });
        }
        const doc = await openPdf(bytes);
        const pageInfo = await readPages(doc);
        if (!pageInfo.length) {
          throw Object.assign(new Error('No pages'), { pageworkKind: 'invalid' });
        }

        const source = {
          id: uid('src'),
          name,
          bytes,
          doc,
          pages: pageInfo,
        };
        state.sources.set(source.id, source);

        const newItems = pageInfo.map((page) => ({
          id: uid('pg'),
          sourceId: source.id,
          sourcePage: page.pageNumber,
          rotation: 0,
          origRotation: page.origRotation,
          width: page.width,
          height: page.height,
        }));
        state.items.push(...newItems);
        addedSources.push(source);
        addedPages += newItems.length;
      } catch (error) {
        console.warn('Pagework: could not add a file', name, error);
        errors.push({ name, kind: error && error.pageworkKind ? error.pageworkKind : 'open' });
      }
    }

    if (addedSources.length) {
      history.push(before);
      if (history.length > 60) history.shift();
      future.length = 0;

      if (wasEmpty && !state.nameTouched) {
        state.exportName = defaultExportName(addedSources[0].name);
      }
      if (wasEmpty) anchorId = null;

      renderAll();
      if (options.successMessage) {
        showToast(options.successMessage, { duration: 9000 });
      } else if (addedSources.length === 1) {
        showToast(`Added ${pagesLabel(addedPages)} from ${shortName(addedSources[0].name, 40)}.`);
      } else {
        showToast(`Added ${pagesLabel(addedPages)} from ${addedSources.length} files.`);
      }
      announce(`Added ${pagesLabel(addedPages)}.`);
    }

    for (const error of errors.slice(0, 3)) {
      showToast(errorMessageFor(error.kind, shortName(error.name, 46)), { tone: 'error' });
    }
    if (errors.length > 3) {
      showToast(`And ${errors.length - 3} more file${errors.length - 3 === 1 ? '' : 's'} couldn’t be added.`, { tone: 'error' });
    }
  } finally {
    setBusy(false);
  }
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function loadSample() {
  if (state.busy) return;
  try {
    if (!SAMPLE_PDF_BASE64) throw new Error('No specimen is bundled.');
    const bytes = base64ToBytes(SAMPLE_PDF_BASE64);
    const file = new File([bytes], 'pagework-specimen.pdf', { type: 'application/pdf' });
    await addPdfFiles([file], {
      successMessage: 'Specimen loaded. It’s a little out of sorts on purpose — try the sideways page, move one, and trim the draft.',
    });
  } catch (error) {
    console.warn('Pagework: specimen failed to load', error);
    showToast('The specimen couldn’t be loaded. Add your own PDF instead.', { tone: 'error' });
  }
}

/* ——— Export ——— */

function getExportBaseName() {
  let base = String(state.exportName || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim();
  if (!base) base = 'pagework';
  if (base.length > 96) base = base.slice(0, 96).trim();
  return base;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function exportPages(items, options = {}) {
  const snapshot = items.map((item) => ({ ...item }));
  if (!snapshot.length || state.busy) return;

  const selectedOnly = Boolean(options.selectedOnly);
  const base = getExportBaseName();
  const filename = `${base}.pdf`;
  const count = snapshot.length;

  setBusy(selectedOnly ? `Building a PDF from ${pagesLabel(count)}…` : 'Building your PDF…');
  try {
    const blob = await buildPdf({ items: snapshot, sources: state.sources, title: base });
    downloadBlob(blob, filename);
    showToast(
      selectedOnly
        ? `Saved ${pagesLabel(count)} as “${shortName(filename, 46)}”.`
        : `Exported “${shortName(filename, 46)}” — ${pagesLabel(count)}.`,
      { tone: 'success', duration: 6000 },
    );
    announce(`Exported ${filename}.`);
  } catch (error) {
    console.warn('Pagework: export failed', error);
    showToast('Couldn’t build the PDF. Your pages are still here — try again.', { tone: 'error' });
  } finally {
    setBusy(false);
  }
}

function exportAll() {
  if (!state.items.length || state.busy) return;
  return exportPages(state.items);
}

function exportSelected() {
  if (!state.selected.size || state.busy) return;
  const wanted = new Set(state.selected);
  return exportPages(
    state.items.filter((item) => wanted.has(item.id)),
    { selectedOnly: true },
  );
}

/* ——— Preview dialog ——— */

function openPreview(id) {
  if (state.busy) return;
  const item = state.items.find((entry) => entry.id === id);
  if (!item) return;
  previewId = id;
  if (!dom.previewDialog.open) dom.previewDialog.showModal();
  refreshPreview();
}

function refreshPreview() {
  const index = state.items.findIndex((item) => item.id === previewId);
  if (index < 0) {
    if (dom.previewDialog.open) dom.previewDialog.close();
    return;
  }

  const item = state.items[index];
  const source = state.sources.get(item.sourceId);
  if (!source) return;
  const total = state.items.length;
  const token = ++previewToken;

  dom.previewTitle.textContent = `Page ${pad2(index + 1)} of ${pad2(total)}`;
  dom.previewSub.textContent = `${source.name} · original page ${item.sourcePage}`;
  dom.previewMeta.textContent = describePage(item);
  dom.previewPrevBtn.disabled = index === 0;
  dom.previewNextBtn.disabled = index === total - 1;

  dom.previewLoader.textContent = 'Rendering page…';
  dom.previewLoader.hidden = false;
  dom.previewImg.hidden = true;
  dom.previewImg.removeAttribute('src');
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  const maxSide = Math.min(1700, Math.max(900, Math.round(Math.max(window.innerWidth, window.innerHeight) * 1.25)));
  renderPageImage(source.doc, item.sourcePage, totalRotation(item), maxSide)
    .then((result) => {
      if (token !== previewToken) {
        URL.revokeObjectURL(result.url);
        return;
      }
      previewUrl = result.url;
      dom.previewImg.src = result.url;
      dom.previewImg.alt = `${source.name}, page ${item.sourcePage}`;
      dom.previewImg.hidden = false;
      dom.previewLoader.hidden = true;
    })
    .catch((error) => {
      if (token !== previewToken) return;
      console.warn('Pagework: preview failed', error);
      dom.previewLoader.textContent = 'Preview unavailable. The page can still be exported.';
      dom.previewLoader.hidden = false;
    });
}

function cleanupPreview() {
  previewToken += 1;
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }
  previewId = null;
  dom.previewImg.hidden = true;
  dom.previewImg.removeAttribute('src');
  dom.previewLoader.hidden = false;
  dom.previewLoader.textContent = 'Rendering page…';
}

function previewStep(delta) {
  if (!dom.previewDialog.open) return;
  const index = state.items.findIndex((item) => item.id === previewId);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= state.items.length) return;
  previewId = state.items[next].id;
  refreshPreview();
}

function rotatePreview(delta) {
  if (!previewId) return;
  rotateItems([previewId], delta);
}

/* ——— Dialogs ——— */

function openKeys() {
  if (!dom.keysDialog.open) dom.keysDialog.showModal();
}

/* ——— Wiring ——— */

function wireEvents() {
  const pickFiles = () => {
    if (state.busy) return;
    dom.fileInput.click();
  };
  dom.addBtn.addEventListener('click', pickFiles);
  dom.addBtnSide.addEventListener('click', pickFiles);
  dom.emptyAddBtn.addEventListener('click', pickFiles);
  dom.fileInput.addEventListener('change', async () => {
    const files = [...(dom.fileInput.files || [])];
    dom.fileInput.value = '';
    if (files.length) await addPdfFiles(files);
  });
  dom.sampleBtn.addEventListener('click', loadSample);

  dom.exportBtn.addEventListener('click', exportAll);
  dom.clearBtn.addEventListener('click', clearBench);
  dom.undoBtn.addEventListener('click', undo);
  dom.redoBtn.addEventListener('click', redo);
  dom.selectAllBtn.addEventListener('click', toggleSelectAll);
  dom.clearSelectionBtn.addEventListener('click', clearSelection);

  dom.rotateLeftBtn.addEventListener('click', () => rotateSelection(-90));
  dom.rotateRightBtn.addEventListener('click', () => rotateSelection(90));
  dom.moveEarlierBtn.addEventListener('click', () => moveSelected(-1));
  dom.moveLaterBtn.addEventListener('click', () => moveSelected(1));
  dom.deleteSelectedBtn.addEventListener('click', deleteSelected);
  dom.saveSelectedBtn.addEventListener('click', exportSelected);

  dom.exportName.addEventListener('input', () => {
    state.exportName = dom.exportName.value;
    state.nameTouched = true;
  });
  dom.exportName.addEventListener('blur', () => {
    const normalized = dom.exportName.value.replace(/\.pdf\s*$/i, '');
    if (normalized !== dom.exportName.value) {
      dom.exportName.value = normalized;
      state.exportName = normalized;
    }
  });

  dom.pageGrid.addEventListener('click', (event) => {
    const card = event.target.closest('.page-card');
    if (!card) return;
    const id = card.dataset.id;
    if (event.target.closest('.tile-view')) {
      openPreview(id);
      return;
    }
    toggleSelection(id, event.shiftKey);
  });

  dom.pageGrid.addEventListener('dragstart', (event) => {
    if (state.busy) {
      event.preventDefault();
      return;
    }
    const card = event.target.closest('.page-card');
    if (!card) return;
    dragState = {
      id: card.dataset.id,
      fromIndex: state.items.findIndex((item) => item.id === card.dataset.id),
      insertIndex: null,
    };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', card.dataset.id);
    window.requestAnimationFrame(() => card.classList.add('is-dragging'));
    dom.pageGrid.classList.add('is-reordering');
  });

  dom.pageGrid.addEventListener('dragover', (event) => {
    if (!dragState) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const position = locateDrop(event.clientX, event.clientY);
    if (!position) return;
    dragState.insertIndex = position.insertIndex;
    clearDropMarks();
    position.target.classList.add(position.before ? 'drop-before' : 'drop-after');
  });

  dom.pageGrid.addEventListener('drop', (event) => {
    if (!dragState) return;
    event.preventDefault();
    const { id, fromIndex, insertIndex } = dragState;
    cleanupDrag();
    if (insertIndex == null || fromIndex < 0) return;
    const from = state.items.findIndex((item) => item.id === id);
    if (from < 0) return;
    let to = insertIndex;
    if (from < to) to -= 1;
    if (to === from) return;
    remember();
    const [moved] = state.items.splice(from, 1);
    state.items.splice(to, 0, moved);
    anchorId = moved.id;
    renderAll();
    announce(`Moved page ${from + 1} to position ${to + 1}.`);
  });

  window.addEventListener('dragend', cleanupDrag);

  dom.keysBtn.addEventListener('click', openKeys);
  dom.keysCloseBtn.addEventListener('click', () => dom.keysDialog.close());
  dom.keysDialog.addEventListener('click', (event) => {
    if (event.target === dom.keysDialog) dom.keysDialog.close();
  });

  dom.previewCloseBtn.addEventListener('click', () => dom.previewDialog.close());
  dom.previewPrevBtn.addEventListener('click', () => previewStep(-1));
  dom.previewNextBtn.addEventListener('click', () => previewStep(1));
  dom.previewRotateLeftBtn.addEventListener('click', () => rotatePreview(-90));
  dom.previewRotateRightBtn.addEventListener('click', () => rotatePreview(90));
  dom.previewDialog.addEventListener('close', cleanupPreview);
  dom.previewDialog.addEventListener('click', (event) => {
    if (event.target === dom.previewDialog) dom.previewDialog.close();
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const editable = target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    const mod = event.metaKey || event.ctrlKey;

    if (dom.previewDialog.open) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previewStep(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        previewStep(1);
      }
      return;
    }

    if (dom.keysDialog.open) return;
    if (editable) return;

    const key = event.key.toLowerCase();
    if (mod && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && key === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    if (mod && key === 'a') {
      event.preventDefault();
      toggleSelectAll();
      return;
    }
    if (!mod && !event.altKey && key === 'r') {
      if (state.selected.size) {
        event.preventDefault();
        if (!event.repeat) rotateSelection(event.shiftKey ? -90 : 90);
      }
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (state.selected.size) {
        event.preventDefault();
        deleteSelected();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (state.selected.size) {
        event.preventDefault();
        clearSelection();
      }
    }
  });

  window.addEventListener('scroll', scheduleThumbScan, { passive: true });
  window.addEventListener('resize', scheduleThumbScan);
  window.addEventListener('resize', syncTopbarHeight);

  window.addEventListener('beforeunload', (event) => {
    if (state.items.length > 0) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  wireFileDrop();

  document.fonts?.ready?.then(scheduleThumbScan);
}

function isFileDrag(event) {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

function wireFileDrop() {
  window.addEventListener('dragenter', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    fileDragDepth += 1;
    dom.dropOverlay.hidden = false;
  });

  window.addEventListener('dragover', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });

  window.addEventListener('dragleave', (event) => {
    if (!isFileDrag(event) && fileDragDepth === 0) return;
    if (fileDragDepth === 0) return;
    fileDragDepth = Math.max(0, fileDragDepth - 1);
    if (fileDragDepth === 0) dom.dropOverlay.hidden = true;
  });

  window.addEventListener('drop', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    fileDragDepth = 0;
    dom.dropOverlay.hidden = true;
    const files = [...(event.dataTransfer?.files || [])];
    if (files.length) addPdfFiles(files);
  });
}

function syncTopbarHeight() {
  if (!dom.topbar) return;
  document.documentElement.style.setProperty('--topbar-h', `${dom.topbar.offsetHeight}px`);
}

function init() {
  syncTopbarHeight();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(syncTopbarHeight);
    observer.observe(dom.topbar);
  }

  wireEvents();
  renderAll();
}

init();
