// Pattern-based detection of common identifiers in extracted PDF text.
// These are SUGGESTIONS only. They will miss things (names, addresses,
// scanned text, unusual formats) and the user must review every page.

const MONTHS =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

export const CATEGORIES = [
  {
    id: "ssn",
    label: "Social Security numbers",
    patterns: [/\b\d{3}[- ]\d{2}[- ]\d{4}\b/g, /\b(?:SSN|SS#|Social Security(?: No\.?| Number)?)\s*[:#]?\s*\d{9}\b/gi],
  },
  {
    id: "phone",
    label: "Phone and fax numbers",
    patterns: [/(?<![\d-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}(?![\d-])/g],
  },
  {
    id: "email",
    label: "Email addresses",
    patterns: [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g],
  },
  {
    id: "date",
    label: "Dates (including birth dates)",
    patterns: [
      /\b\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2})\b/g,
      /\b\d{4}-\d{2}-\d{2}\b/g,
      new RegExp(`\\b${MONTHS}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi"),
      new RegExp(`\\b\\d{1,2}\\s+${MONTHS}\\.?\\s+\\d{4}\\b`, "gi"),
    ],
  },
  {
    id: "ids",
    label: "Record, account and member IDs",
    patterns: [
      // The ID must contain a digit, so "Account  Account No. 123" matches the number, not the repeated word
      /\b(?:MRN|Medical Record(?: No\.?| Number)?|Patient ID|(?:Acct\.?|Account)(?: No\.?| Number| #)?|Member ID|Policy(?: No\.?| Number)?|Employee ID|Claim(?: No\.?| Number)?)\s*[:#]?\s*(?=[A-Z-]*\d)[A-Z0-9][A-Z0-9-]{3,}\b/gi,
      // Long digit runs such as bank, card or account numbers (9+ digits, may contain spaces/dashes)
      /(?<![\d-])\d(?:[ -]?\d){8,}(?![\d-])/g,
    ],
  },
  {
    id: "address",
    label: "Street addresses and ZIP codes",
    patterns: [
      /\b\d{1,6}\s+(?:[A-Z][a-z]+\s){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Pkwy|Parkway|Cir|Circle|Ter|Terrace|Hwy|Highway)\b\.?/g,
      /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g,
    ],
  },
];

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Find sensitive spans in a string.
 * @param {string} text
 * @param {{categories: string[], terms?: string[]}} options
 * @returns {{start:number,end:number,category:string}[]} merged, sorted spans
 */
export function findMatches(text, { categories, terms = [] }) {
  const spans = [];
  for (const cat of CATEGORIES) {
    if (!categories.includes(cat.id)) continue;
    for (const re of cat.patterns) {
      const rx = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
      for (const m of text.matchAll(rx)) {
        if (m[0].trim().length === 0) continue;
        spans.push({ start: m.index, end: m.index + m[0].length, category: cat.id });
      }
    }
  }
  for (const raw of terms) {
    const term = raw.trim();
    if (term.length < 2) continue;
    const rx = new RegExp(escapeRegExp(term).replace(/\s+/g, "\\s+"), "gi");
    for (const m of text.matchAll(rx)) {
      spans.push({ start: m.index, end: m.index + m[0].length, category: "term" });
    }
  }
  return mergeSpans(spans);
}

export function mergeSpans(spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) {
      last.end = Math.max(last.end, s.end);
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

export function parseTerms(input) {
  return input
    .split(/[\n,;]/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}
