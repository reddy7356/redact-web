// Reads the words on scanned pages and photos with Tesseract, inside this browser.
// The engine and its language data are served with the app, so nothing is
// requested from anywhere else and no page image leaves the device.

const PDF_SCALE = 300 / 72; // Tesseract reads best at about 300 dpi
const MAX_SIDE = 4500; // pixels; keeps memory use reasonable on large pages
const PHOTO_SIDE = 3000; // small photos are enlarged towards this size

const SURE_WORD = 60; // word confidence (0-100) that counts as really read
const MIN_GOOD_SCORE = 0.6;

export async function createReader() {
  const base = new URL("./tesseract/", document.baseURI).href;
  const { createWorker, OEM } = await import("tesseract.js");
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: base + "worker/worker.min.js",
    corePath: base + "core",
    langPath: base + "lang",
    // Started from a blob so the worker inherits this page's Content Security Policy.
    workerBlobURL: true,
    // Without this the library saves the language data in IndexedDB.
    cacheMethod: "none",
    // Failures also reject the call that caused them, which is where they are handled.
    errorHandler: () => {},
  });
  await worker.setParameters({
    // Resolution is unknown to the engine because it gets bare pixels.
    user_defined_dpi: "300",
  });
  return {
    read: (canvas) => readPage(worker, canvas),
    stop: () => worker.terminate(),
  };
}

/** Scale at which to draw a page for reading. */
export function readingScale(page, kind) {
  const side = Math.max(page.width, page.height);
  const wanted = kind === "pdf" ? PDF_SCALE : Math.min(Math.max(PHOTO_SIDE / side, 1), 2);
  return Math.min(wanted, MAX_SIDE / side);
}

/**
 * @returns {Promise<{lines: {text:string,x:number,y:number,w:number,h:number}[][], unsure: boolean}>}
 *   words per line in canvas pixels; unsure is true when little or nothing could be read
 */
async function readPage(worker, canvas) {
  let best = await readTurned(worker, canvas, 0);
  // A page scanned sideways or upside down reads as gibberish, so try the other ways up.
  for (const turn of [90, 270, 180]) {
    if (best.score >= MIN_GOOD_SCORE) break;
    const other = await readTurned(worker, canvas, turn);
    if (other.sureLetters > best.sureLetters) best = other;
  }
  return { lines: best.lines, unsure: best.score < MIN_GOOD_SCORE };
}

async function readTurned(worker, canvas, turn) {
  const source = turn ? turnCanvas(canvas, turn) : canvas;
  const { data } = await worker.recognize(source, {}, { text: false, blocks: true });
  if (source !== canvas) source.width = source.height = 0;
  return summarize(data.blocks ?? [], turn, canvas.width, canvas.height);
}

function turnCanvas(canvas, turn) {
  const out = document.createElement("canvas");
  const sideways = turn !== 180;
  out.width = sideways ? canvas.height : canvas.width;
  out.height = sideways ? canvas.width : canvas.height;
  const ctx = out.getContext("2d");
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

/** Flatten Tesseract's blocks into lines of words, in the unturned page's pixels. */
export function summarize(blocks, turn, width, height) {
  const lines = [];
  let letters = 0;
  let sureLetters = 0;
  for (const block of blocks) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const words = [];
        for (const word of line.words) {
          if (!word.text.trim()) continue;
          const count = (word.text.match(/[\p{L}\p{N}]/gu) ?? []).length;
          letters += count;
          if (word.confidence >= SURE_WORD) sureLetters += count;
          words.push({ text: word.text, ...unturn(word.bbox, turn, width, height) });
        }
        if (words.length) lines.push(words);
      }
    }
  }
  return { lines, sureLetters, score: letters ? sureLetters / letters : 0 };
}

/** Map a box found on a page turned clockwise by `turn` degrees back to the original page. */
export function unturn({ x0, y0, x1, y1 }, turn, width, height) {
  const w = x1 - x0;
  const h = y1 - y0;
  if (turn === 90) return { x: y0, y: height - x1, w: h, h: w };
  if (turn === 180) return { x: width - x1, y: height - y1, w, h };
  if (turn === 270) return { x: width - y1, y: x0, w: h, h: w };
  return { x: x0, y: y0, w, h };
}
