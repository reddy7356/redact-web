import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { CATEGORIES, findMatches, findMatchesInScan, parseTerms } from "./detect.js";
import { imageShare, textItemsToBoxes, wordsToBoxes } from "./geometry.js";
import { buildRedactedPdf, renderPage, renderRedactedPage } from "./export.js";
import { createReader, readingScale } from "./ocr.js";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_PAGES = 300;
// Pages with pictures on at least this share of their area are also read as scans.
const MIN_IMAGE_SHARE = 0.03;
const ASSET_BASE = new URL("./pdfjs/", document.baseURI).href;

const $ = (id) => document.getElementById(id);
const els = {
  start: $("start"),
  editor: $("editor"),
  fileInput: $("file-input"),
  dropzone: $("dropzone"),
  workspace: $("workspace"),
  fileLabel: $("file-label"),
  closeDoc: $("close-doc"),
  categoryList: $("category-list"),
  terms: $("terms"),
  detectBtn: $("detect-btn"),
  detectStatus: $("detect-status"),
  drawToggle: $("draw-toggle"),
  undoBtn: $("undo-btn"),
  removeAutoBtn: $("remove-auto-btn"),
  clearBtn: $("clear-btn"),
  previewBlack: $("preview-black"),
  boxCount: $("box-count"),
  quality: $("quality"),
  exportBtn: $("export-btn"),
  dialog: $("review-dialog"),
  reviewProgress: $("review-progress"),
  reviewPages: $("review-pages"),
  confirm: $("confirm-reviewed"),
  reviewCancel: $("review-cancel"),
  reviewDownload: $("review-download"),
};

/** @type {null | {kind:'pdf'|'image', pdf?:any, bitmap?:ImageBitmap, pages:{width:number,height:number,boxes:any[],wrap?:HTMLElement,overlay?:HTMLElement,hasText?:boolean}[]}} */
let doc = null;
let history = [];
let drawMode = !matchMedia("(pointer: coarse)").matches;
let exportResult = null;
let loadToken = 0;
/** @type {null | {stopped:boolean, reader:any}} the search in progress */
let search = null;

// ---------- Setup ----------
for (const cat of CATEGORIES) {
  const label = document.createElement("label");
  label.className = "check";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = cat.id;
  input.checked = true;
  label.append(input, " ", cat.label);
  els.categoryList.append(label);
}
updateDrawToggle();

els.fileInput.addEventListener("change", () => {
  const f = els.fileInput.files?.[0];
  if (f) openFile(f);
  els.fileInput.value = "";
});
for (const ev of ["dragenter", "dragover"]) {
  els.dropzone.addEventListener(ev, (e) => {
    e.preventDefault();
    els.dropzone.classList.add("over");
  });
}
for (const ev of ["dragleave", "drop"]) {
  els.dropzone.addEventListener(ev, () => els.dropzone.classList.remove("over"));
}
els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (f) openFile(f);
});
// Prevent the browser from navigating to a file dropped outside the zone.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

els.closeDoc.addEventListener("click", closeDocument);
els.detectBtn.addEventListener("click", () => (search ? stopSearch() : runDetection()));
els.drawToggle.addEventListener("click", () => {
  drawMode = !drawMode;
  updateDrawToggle();
});
els.undoBtn.addEventListener("click", undo);
els.removeAutoBtn.addEventListener("click", () => {
  mutate(() => doc.pages.forEach((p) => (p.boxes = p.boxes.filter((b) => !b.auto))));
});
els.clearBtn.addEventListener("click", () => {
  mutate(() => doc.pages.forEach((p) => (p.boxes = [])));
});
els.previewBlack.addEventListener("change", () => {
  els.workspace.classList.toggle("solid", els.previewBlack.checked);
});
els.exportBtn.addEventListener("click", startExport);
els.reviewCancel.addEventListener("click", closeReview);
els.dialog.addEventListener("close", cleanupExport);
els.confirm.addEventListener("change", () => {
  els.reviewDownload.disabled = !(els.confirm.checked && exportResult);
});
els.reviewDownload.addEventListener("click", downloadResult);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && doc && !els.dialog.open) {
    e.preventDefault();
    undo();
  }
});

// ---------- Opening files ----------
async function openFile(file) {
  if (file.size > MAX_BYTES) {
    alertStatus(`That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 25 MB.`);
    return;
  }
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isImage = /^image\/(png|jpeg)$/.test(file.type);
  if (!isPdf && !isImage) {
    alertStatus("Please choose a PDF, PNG or JPEG file.");
    return;
  }
  closeDocument();
  const token = ++loadToken;
  try {
    if (isPdf) {
      const data = new Uint8Array(await file.arrayBuffer());
      const pdf = await pdfjs.getDocument({
        data,
        isEvalSupported: false,
        enableXfa: false,
        cMapUrl: ASSET_BASE + "cmaps/",
        standardFontDataUrl: ASSET_BASE + "standard_fonts/",
        wasmUrl: ASSET_BASE + "wasm/",
        iccUrl: ASSET_BASE + "iccs/",
      }).promise;
      if (token !== loadToken) return pdf.loadingTask.destroy();
      if (pdf.numPages > MAX_PAGES) {
        await pdf.loadingTask.destroy();
        alertStatus(`This PDF has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`);
        return;
      }
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        pages.push({ width: vp.width, height: vp.height, boxes: [] });
      }
      doc = { kind: "pdf", pdf, pages };
    } else {
      const bitmap = await createImageBitmap(file);
      if (token !== loadToken) return bitmap.close();
      doc = { kind: "image", bitmap, pages: [{ width: bitmap.width, height: bitmap.height, boxes: [] }] };
    }
  } catch (err) {
    console.error(err);
    if (err?.name === "PasswordException") {
      alertStatus("This PDF is password-protected. Remove the password in another app first, then open it here.");
    } else {
      alertStatus("Sorry, this file could not be opened. It may be damaged or in an unsupported format.");
    }
    return;
  }
  els.fileLabel.textContent = `${doc.kind === "pdf" ? "PDF" : "Image"} · ${doc.pages.length} page${doc.pages.length > 1 ? "s" : ""}`;
  els.fileLabel.title = file.name;
  els.start.hidden = true;
  els.editor.hidden = false;
  els.detectStatus.textContent = "";
  await renderPages(token);
  updateCounts();
  els.workspace.focus();
}

function alertStatus(msg) {
  let el = document.getElementById("start-error");
  if (!el) {
    el = document.createElement("p");
    el.id = "start-error";
    el.className = "error";
    el.setAttribute("role", "alert");
    els.start.prepend(el);
  }
  el.textContent = msg;
}

function closeDocument() {
  loadToken++;
  stopSearch();
  document.getElementById("start-error")?.remove();
  if (doc?.pdf) doc.pdf.loadingTask.destroy();
  if (doc?.bitmap) doc.bitmap.close();
  doc = null;
  history = [];
  els.workspace.replaceChildren();
  els.terms.value = "";
  els.detectStatus.textContent = "";
  els.editor.hidden = true;
  els.start.hidden = false;
}

// ---------- Rendering ----------
async function renderPages(token) {
  els.workspace.replaceChildren();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          observer.unobserve(e.target);
          renderPageCanvas(Number(e.target.dataset.index), token);
        }
      }
    },
    { root: null, rootMargin: "800px 0px" }
  );
  doc.pages.forEach((p, i) => {
    const wrap = document.createElement("div");
    wrap.className = "page";
    wrap.dataset.index = String(i);
    wrap.style.aspectRatio = `${p.width} / ${p.height}`;
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", `Page ${i + 1} of ${doc.pages.length}`);
    const canvas = document.createElement("canvas");
    canvas.className = "page-canvas";
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    const num = document.createElement("span");
    num.className = "page-num";
    num.textContent = `Page ${i + 1}`;
    wrap.append(canvas, overlay, num);
    els.workspace.append(wrap);
    p.wrap = wrap;
    p.overlay = overlay;
    attachDrawing(overlay, i);
    observer.observe(wrap);
  });
}

async function renderPageCanvas(i, token) {
  if (!doc || token !== loadToken) return;
  const p = doc.pages[i];
  const canvas = p.wrap.querySelector("canvas");
  const cssWidth = Math.min(p.wrap.clientWidth || 900, 1100);
  const scale = (cssWidth / p.width) * Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(p.width * scale);
  canvas.height = Math.round(p.height * scale);
  const ctx = canvas.getContext("2d");
  if (doc.kind === "pdf") {
    const page = await doc.pdf.getPage(i + 1);
    if (token !== loadToken) return;
    await page.render({ canvasContext: ctx, canvas, viewport: page.getViewport({ scale }) }).promise;
  } else {
    ctx.drawImage(doc.bitmap, 0, 0, canvas.width, canvas.height);
  }
  drawBoxes(i);
}

function drawBoxes(i) {
  const p = doc.pages[i];
  const overlay = p.overlay;
  overlay.querySelectorAll(".box").forEach((b) => b.remove());
  p.boxes.forEach((b, bi) => {
    const el = document.createElement("div");
    el.className = "box" + (b.auto ? " auto" : "");
    positionEl(el, b, p);
    el.title = b.auto ? `Suggested (${labelFor(b.category)})` : "Your box";
    const del = document.createElement("button");
    del.type = "button";
    del.className = "del";
    del.textContent = "×";
    del.setAttribute("aria-label", `Remove box ${bi + 1} on page ${i + 1}`);
    del.addEventListener("pointerdown", (e) => e.stopPropagation());
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      mutate(() => p.boxes.splice(bi, 1));
    });
    el.append(del);
    overlay.append(el);
  });
}

function positionEl(el, b, p) {
  el.style.left = `${(b.x / p.width) * 100}%`;
  el.style.top = `${(b.y / p.height) * 100}%`;
  el.style.width = `${(b.w / p.width) * 100}%`;
  el.style.height = `${(b.h / p.height) * 100}%`;
}

function labelFor(cat) {
  if (cat === "term") return "your word list";
  return CATEGORIES.find((c) => c.id === cat)?.label.toLowerCase() ?? "pattern";
}

// ---------- Drawing ----------
function attachDrawing(overlay, i) {
  let start = null;
  let ghost = null;
  const toPage = (e) => {
    const r = overlay.getBoundingClientRect();
    const p = doc.pages[i];
    const fx = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1);
    const fy = Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1);
    return { x: fx * p.width, y: fy * p.height };
  };
  overlay.addEventListener("pointerdown", (e) => {
    if (!drawMode || e.button !== 0) return;
    e.preventDefault();
    overlay.setPointerCapture(e.pointerId);
    start = toPage(e);
    ghost = document.createElement("div");
    ghost.className = "box ghost";
    overlay.append(ghost);
  });
  overlay.addEventListener("pointermove", (e) => {
    if (!start) return;
    const cur = toPage(e);
    positionEl(ghost, rectFrom(start, cur), doc.pages[i]);
  });
  const finish = (e) => {
    if (!start) return;
    const rect = rectFrom(start, toPage(e));
    start = null;
    ghost?.remove();
    ghost = null;
    const p = doc.pages[i];
    const minSize = Math.max(p.width, p.height) * 0.004;
    if (rect.w > minSize && rect.h > minSize) {
      mutate(() => p.boxes.push({ ...rect, auto: false }));
    }
  };
  overlay.addEventListener("pointerup", finish);
  overlay.addEventListener("pointercancel", () => {
    start = null;
    ghost?.remove();
    ghost = null;
  });
}

function rectFrom(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

function updateDrawToggle() {
  els.drawToggle.setAttribute("aria-pressed", String(drawMode));
  els.drawToggle.textContent = drawMode ? "✏️ Draw mode: on" : "✋ Draw mode: off (scroll)";
  document.body.classList.toggle("draw-mode", drawMode);
}

// ---------- State changes ----------
function snapshot() {
  return doc.pages.map((p) => p.boxes.map((b) => ({ ...b })));
}

function mutate(fn) {
  if (!doc) return;
  history.push(snapshot());
  if (history.length > 200) history.shift();
  fn();
  refreshAll();
}

function undo() {
  if (!doc || history.length === 0) return;
  const prev = history.pop();
  doc.pages.forEach((p, i) => (p.boxes = prev[i]));
  refreshAll();
}

function refreshAll() {
  doc.pages.forEach((_, i) => drawBoxes(i));
  updateCounts();
}

function updateCounts() {
  if (!doc) return;
  const total = doc.pages.reduce((n, p) => n + p.boxes.length, 0);
  const auto = doc.pages.reduce((n, p) => n + p.boxes.filter((b) => b.auto).length, 0);
  els.boxCount.textContent = `${total} box${total === 1 ? "" : "es"} (${auto} suggested, ${total - auto} drawn)`;
  els.undoBtn.disabled = history.length === 0;
}

// ---------- Detection ----------
function stopSearch() {
  if (!search) return;
  search.stopped = true;
  search.reader?.stop();
  search.wake?.();
}

/** Wait for a reading step, or return undefined as soon as the search is stopped. */
function unlessStopped(run, promise) {
  const stopped = new Promise((resolve) => (run.wake = resolve));
  promise.catch(() => {}); // a stopped engine may still fail later
  return run.stopped ? undefined : Promise.race([promise, stopped]);
}

async function runDetection() {
  if (!doc || search) return;
  const categories = [...els.categoryList.querySelectorAll("input:checked")].map((i) => i.value);
  const terms = parseTerms(els.terms.value);
  if (categories.length === 0 && terms.length === 0) {
    els.detectStatus.textContent = "Choose at least one category or enter a word to find.";
    return;
  }
  const run = { stopped: false, reader: null };
  const token = loadToken;
  const current = doc;
  search = run;
  els.detectBtn.textContent = "Stop";
  els.exportBtn.disabled = true; // exporting mid-search could miss boxes about to appear
  els.detectStatus.textContent = "Searching…";
  try {
    const result = await searchPages(run, current, { categories, terms });
    if (token !== loadToken) return;
    const added = addBoxes(result.found);
    els.detectStatus.textContent = describeSearch(result, added);
  } catch (err) {
    console.error(err);
    if (token === loadToken) els.detectStatus.textContent = "Search failed on this document. Draw boxes by hand.";
  } finally {
    run.reader?.stop();
    search = null;
    els.detectBtn.textContent = "Find & mark";
    els.exportBtn.disabled = false;
  }
}

async function searchPages(run, current, options) {
  const { pages, pdf, kind } = current;
  const measure = document.createElement("canvas").getContext("2d");
  const found = pages.map(() => []);
  const scans = []; // page indexes to read as images

  // Pages with real text first: that is instant compared with reading scans.
  for (let i = 0; i < pages.length && !run.stopped; i++) {
    if (kind === "image") {
      scans.push(i);
      continue;
    }
    const page = await pdf.getPage(i + 1);
    const content = await page.getTextContent();
    const items = content.items.filter((it) => typeof it.str === "string");
    const hasText = items.some((it) => it.str.trim());
    if (hasText) {
      const vp = page.getViewport({ scale: 1 });
      found[i] = textItemsToBoxes(items, vp, (text) => findMatches(text, options), pdfjs.Util, measure);
    }
    if (!hasText || (await hasPictures(page))) scans.push(i);
  }

  const read = [];
  const unsure = [];
  let engineFailed = false;
  for (const [n, i] of scans.entries()) {
    if (run.stopped) break;
    const p = pages[i];
    if (!p.scan) {
      els.detectStatus.textContent = `Reading scanned page ${n + 1} of ${scans.length}… This can take several seconds per page.`;
      try {
        if (!run.reader) {
          const starting = createReader();
          // If the search is stopped while the engine is still loading, shut it down once it is up.
          starting.then((reader) => run.stopped && reader.stop(), () => {});
          run.reader = (await unlessStopped(run, starting)) ?? null;
        }
        if (run.stopped) break;
        const scale = readingScale(p, kind);
        const canvas = await renderPage(current, i, scale);
        const result = await unlessStopped(run, run.reader.read(canvas));
        canvas.width = canvas.height = 0; // free memory
        if (!result) break;
        p.scan = { ...result, scale }; // kept in memory so searching again is instant
      } catch (err) {
        if (run.stopped) break;
        console.error(err);
        engineFailed = true;
        break;
      }
    }
    read.push(i);
    if (p.scan.unsure) unsure.push(i);
    const boxes = wordsToBoxes(p.scan.lines, p.scan.scale, (text) => findMatchesInScan(text, options));
    found[i].push(...boxes.filter((b) => !found[i].some((o) => covers(o, b))));
  }
  return { found, read, unsure, unread: scans.filter((i) => !read.includes(i)), stopped: run.stopped, engineFailed };
}

async function hasPictures(page) {
  const [x0, y0, x1, y1] = page.view;
  const ops = await page.getOperatorList();
  return imageShare(ops, pdfjs.OPS, pdfjs.Util.transform, (x1 - x0) * (y1 - y0)) >= MIN_IMAGE_SHARE;
}

/** True when box a already hides box b, give or take a point. */
function covers(a, b) {
  return a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;
}

function addBoxes(found) {
  let added = 0;
  mutate(() => {
    doc.pages.forEach((p, i) => {
      for (const b of found[i]) {
        if (p.boxes.some((o) => covers(o, b))) continue;
        p.boxes.push(b);
        added++;
      }
    });
  });
  return added;
}

function pageList(indexes) {
  return `page${indexes.length > 1 ? "s" : ""} ${indexes.map((i) => i + 1).join(", ")}`;
}

function describeSearch({ found, read, unsure, unread, stopped, engineFailed }, added) {
  const pagesWith = found.filter((f) => f.length).length;
  const parts = [];
  if (stopped) parts.push("Stopped early.");
  parts.push(`Marked ${added} new item${added === 1 ? "" : "s"} on ${pagesWith} page${pagesWith === 1 ? "" : "s"}.`);
  if (read.length) parts.push(`Read ${pageList(read)} as a scan; scans can be misread.`);
  if (unsure.length) parts.push(`Could not read much on ${pageList(unsure)}, so draw boxes there by hand.`);
  if (unread.length) {
    parts.push(`${engineFailed ? "Text recognition failed, so scanned" : "Scanned"} text on ${pageList(unread)} was not searched. Draw boxes there by hand.`);
  }
  parts.push("Suggestions can miss names, handwriting and other details, so check every page.");
  return parts.join(" ");
}

// ---------- Export ----------
async function startExport() {
  if (!doc) return;
  const total = doc.pages.reduce((n, p) => n + p.boxes.length, 0);
  els.confirm.checked = false;
  els.reviewDownload.disabled = true;
  els.reviewPages.replaceChildren();
  exportResult = null;
  els.reviewProgress.textContent =
    total === 0 ? "Warning: you have not marked anything. Preparing pages…" : "Preparing pages…";
  els.dialog.showModal();
  const dpi = Number(els.quality.value);
  const token = loadToken;
  try {
    const pngs = [];
    for (let i = 0; i < doc.pages.length; i++) {
      if (!els.dialog.open || token !== loadToken) return;
      els.reviewProgress.textContent = `Flattening page ${i + 1} of ${doc.pages.length}…`;
      const blob = await renderRedactedPage(doc, i, doc.kind === "pdf" ? dpi / 72 : 1);
      pngs.push(blob);
      const img = document.createElement("img");
      const url = URL.createObjectURL(blob);
      img.src = url;
      img.alt = `Redacted page ${i + 1}`;
      img.dataset.url = url;
      const fig = document.createElement("figure");
      const cap = document.createElement("figcaption");
      cap.textContent = `Page ${i + 1}`;
      fig.append(img, cap);
      els.reviewPages.append(fig);
    }
    let out;
    if (doc.kind === "pdf") {
      els.reviewProgress.textContent = "Building PDF…";
      const bytes = await buildRedactedPdf(pngs, doc.pages);
      out = { blob: new Blob([bytes], { type: "application/pdf" }), name: "redacted-document.pdf" };
    } else {
      out = { blob: pngs[0], name: "redacted-image.png" };
    }
    if (!els.dialog.open) return;
    exportResult = out;
    const mb = (out.blob.size / 1048576).toFixed(1);
    els.reviewProgress.textContent = `Ready: ${doc.pages.length} page${doc.pages.length > 1 ? "s" : ""}, ${mb} MB.${total === 0 ? " Nothing is redacted." : ""}`;
    els.reviewDownload.disabled = !els.confirm.checked;
  } catch (err) {
    console.error(err);
    els.reviewProgress.textContent = "Export failed. Try a lower quality setting.";
  }
}

function downloadResult() {
  if (!exportResult || !els.confirm.checked) return;
  const url = URL.createObjectURL(exportResult.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exportResult.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function closeReview() {
  els.dialog.close();
}

function cleanupExport() {
  els.reviewPages.querySelectorAll("img").forEach((img) => URL.revokeObjectURL(img.dataset.url));
  els.reviewPages.replaceChildren();
  exportResult = null;
}
