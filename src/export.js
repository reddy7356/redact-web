import { PDFDocument } from "pdf-lib";
import { AnnotationMode } from "pdfjs-dist";

const BLEED = 0.75; // extra points of black around every box

/** Render one page, as it looks, to a new canvas. */
export async function renderPage(doc, i, scale) {
  const p = doc.pages[i];
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(p.width * scale));
  canvas.height = Math.max(1, Math.round(p.height * scale));
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (doc.kind === "pdf") {
    const page = await doc.pdf.getPage(i + 1);
    const viewport = page.getViewport({ scale });
    // ENABLE draws visible annotation appearances (e.g. filled form fields)
    // into the image so they are redacted along with everything else.
    await page.render({ canvasContext: ctx, canvas, viewport, annotationMode: AnnotationMode.ENABLE }).promise;
  } else {
    ctx.drawImage(doc.bitmap, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/**
 * Render one page to a canvas with the boxes painted solid black, and return a PNG blob.
 * Because the output is a flat image, no text, vectors, form data, comments,
 * attachments, hidden layers or metadata from the original survive.
 */
export async function renderRedactedPage(doc, i, scale) {
  const p = doc.pages[i];
  const canvas = await renderPage(doc, i, scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  for (const b of p.boxes) {
    const x = Math.floor((b.x - BLEED) * scale);
    const y = Math.floor((b.y - BLEED) * scale);
    const w = Math.ceil((b.w + 2 * BLEED) * scale) + 1;
    const h = Math.ceil((b.h + 2 * BLEED) * scale) + 1;
    ctx.fillRect(x, y, w, h);
  }
  const blob = await new Promise((res, rej) =>
    canvas.toBlob((bl) => (bl ? res(bl) : rej(new Error("Canvas export failed"))), "image/png")
  );
  canvas.width = canvas.height = 0; // free memory
  return blob;
}

/** Build a new PDF containing only the flattened page images, with no metadata. */
export async function buildRedactedPdf(pngBlobs, pages) {
  const out = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < pngBlobs.length; i++) {
    const img = await out.embedPng(new Uint8Array(await pngBlobs[i].arrayBuffer()));
    const { width, height } = pages[i];
    const page = out.addPage([width, height]);
    page.drawImage(img, { x: 0, y: 0, width, height });
  }
  return out.save({ useObjectStreams: true });
}
