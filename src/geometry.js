// Turns text matches into page-space rectangles using pdf.js text items.
// Page space = the scale-1 viewport (PDF points, origin top-left, y down).

const PAD = 1.5; // points of padding around each match
const SCAN_SIDE_PAD = 0.25; // extra at each end of a scanned match, as a share of its height

/**
 * @param {Array<{str:string, transform:number[], width:number, hasEOL?:boolean}>} items
 * @param {{transform:number[]}} viewport scale-1 viewport
 * @param {(text:string)=>{start:number,end:number,category:string}[]} matcher
 * @param {{transform:(a:number[],b:number[])=>number[]}} Util pdf.js Util
 * @param {CanvasRenderingContext2D|null} measure optional context for proportional glyph widths
 */
export function textItemsToBoxes(items, viewport, matcher, Util, measure) {
  // Build one string for the page and remember where each item sits in it.
  let text = "";
  const ranges = [];
  items.forEach((it, idx) => {
    const start = text.length;
    text += it.str;
    ranges.push({ idx, start, end: text.length });
    text += it.hasEOL ? "\n" : " ";
  });

  const boxes = [];
  for (const m of matcher(text)) {
    for (const r of ranges) {
      if (r.end <= m.start || r.start >= m.end || r.end === r.start) continue;
      const it = items[r.idx];
      const a = Math.max(m.start, r.start) - r.start;
      const b = Math.min(m.end, r.end) - r.start;
      const rect = itemSubRect(it, a, b, viewport, Util, measure);
      if (rect) boxes.push({ ...rect, auto: true, category: m.category });
    }
  }
  return boxes;
}

function fraction(str, n, measure) {
  if (n <= 0) return 0;
  if (n >= str.length) return 1;
  if (measure) {
    measure.font = "100px sans-serif";
    const full = measure.measureText(str).width;
    if (full > 0) return measure.measureText(str.slice(0, n)).width / full;
  }
  return n / str.length;
}

function itemSubRect(it, a, b, viewport, Util, measure) {
  const tx = Util.transform(viewport.transform, it.transform);
  const ux = tx[0], uy = tx[1]; // baseline direction (scaled by font size)
  const vx = tx[2], vy = tx[3]; // glyph "up" direction (scaled by font size)
  const fontW = Math.hypot(ux, uy);
  const fontH = Math.hypot(vx, vy);
  if (!fontW || !fontH) return null;
  const dir = [ux / fontW, uy / fontW];
  // For upright text tx[2..3] = (0, -fontSize): in viewport space (+y down)
  // that already points up the glyphs.
  const up = [vx / fontH, vy / fontH];
  const len = it.width * Math.hypot(viewport.transform[0], viewport.transform[1]);
  const s = fraction(it.str, a, measure) * len - PAD;
  const e = fraction(it.str, b, measure) * len + PAD;
  const lo = -0.3 * fontH - PAD; // descenders
  const hi = 1.0 * fontH + PAD; // ascenders
  const ox = tx[4], oy = tx[5];
  const pts = [];
  for (const t of [s, e]) {
    for (const h of [lo, hi]) {
      pts.push([ox + dir[0] * t + up[0] * h, oy + dir[1] * t + up[1] * h]);
    }
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Boxes for words read from a page image. Whole words are always covered,
 * because the position of single letters in a scan is not reliable.
 * @param {{text:string,x:number,y:number,w:number,h:number}[][]} lines words per line
 * @param {number} scale units of the word positions per page unit
 * @param {(text:string)=>{start:number,end:number,category:string}[]} matcher
 */
export function wordsToBoxes(lines, scale, matcher) {
  let text = "";
  const ranges = [];
  lines.forEach((words, line) => {
    words.forEach((word, i) => {
      ranges.push({ word, line, start: text.length, end: text.length + word.text.length });
      text += word.text + (i === words.length - 1 ? "\n" : " ");
    });
  });

  const boxes = [];
  for (const m of matcher(text)) {
    const byLine = new Map();
    for (const r of ranges) {
      if (r.end <= m.start || r.start >= m.end) continue;
      if (!byLine.has(r.line)) byLine.set(r.line, []);
      byLine.get(r.line).push(r.word);
    }
    for (const words of byLine.values()) {
      let x = Math.min(...words.map((w) => w.x)) / scale;
      let y = Math.min(...words.map((w) => w.y)) / scale;
      let right = Math.max(...words.map((w) => w.x + w.w)) / scale;
      let bottom = Math.max(...words.map((w) => w.y + w.h)) / scale;
      // Recognition often clips the first or last letter. Text may run down the
      // page on a sideways scan, so pad along whichever way the match is longer.
      const side = SCAN_SIDE_PAD * Math.min(right - x, bottom - y);
      const [padX, padY] = right - x >= bottom - y ? [PAD + side, PAD] : [PAD, PAD + side];
      x -= padX;
      right += padX;
      y -= padY;
      bottom += padY;
      boxes.push({ x, y, w: right - x, h: bottom - y, auto: true, category: m.category });
    }
  }
  return boxes;
}

/**
 * Share of a PDF page covered by pictures (0 to 1), from its drawing commands.
 * @param {{fnArray:number[],argsArray:any[]}} ops pdf.js operator list
 * @param {Record<string,number>} OPS pdf.js OPS
 * @param {(a:number[],b:number[])=>number[]} multiply matrix product, as in pdf.js Util.transform
 * @param {number} pageArea in PDF points squared
 */
export function imageShare(ops, OPS, multiply, pageArea) {
  const single = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject]);
  const repeated = new Set([
    OPS.paintImageXObjectRepeat,
    OPS.paintInlineImageXObjectGroup,
    OPS.paintImageMaskXObjectRepeat,
    OPS.paintImageMaskXObjectGroup,
  ]);
  let matrix = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let area = 0;
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(matrix);
    else if (fn === OPS.restore) matrix = stack.pop() ?? matrix;
    else if (fn === OPS.transform) matrix = multiply(matrix, [...args]);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (args?.[0]) matrix = multiply(matrix, [...args[0]]);
    } else if (fn === OPS.paintFormXObjectEnd) matrix = stack.pop() ?? matrix;
    // An image fills the unit square of the current matrix.
    else if (single.has(fn)) area += Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]);
    // Many copies in one command: their size is not worked out, so count them as a full page.
    else if (repeated.has(fn)) area = pageArea;
  });
  return Math.min(area / pageArea, 1);
}
