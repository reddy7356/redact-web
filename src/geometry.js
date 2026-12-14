// Turns text matches into page-space rectangles using pdf.js text items.
// Page space = the scale-1 viewport (PDF points, origin top-left, y down).

const PAD = 1.5; // points of padding around each match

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
