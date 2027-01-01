// Pattern-based detection of common identifiers in extracted PDF text.
// These are SUGGESTIONS only. They will miss things (names, addresses,
// scanned text, unusual formats) and the user must review every page.

const MONTHS =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

// Case-insensitive source for plain words, for use inside case-sensitive patterns.
// Street and city names must start with a capital, so those patterns cannot use the i flag.
const ci = (src) => src.replace(/[a-z]/gi, (c) => `[${c.toUpperCase()}${c.toLowerCase()}]`);

// Repeats are bounded so that very long runs of spaces or letters cannot make a search slow.

// ---------- Addresses ----------
const GAP = "[ \\t\\u00a0]+"; // stays on one line
const SUFFIX = "St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Pkwy|Parkway|Cir|Circle|Ter|Terrace|Hwy|Highway";
// Words that follow a number in clinical text but not in a street name ("12 LEAD ECG ST", "3 TIMES BY DR")
const NOT_STREET = ci("leads?|views?|phase|slice|days?|weeks?|wks?|months?|years?|yrs?|hours?|hrs?|min|minutes|times|mg|mcg|ml|units?|tablets?|tabs?|capsules?|caps?|by|per|for|with|and|ecg|ekg|sinus|rhythm");
const ABBREVIATED = `(?:${ci("st|ft|mt|dr|jr|sr")}|[A-Z])\\.`; // "St. Mary's", "N. Main", "King Jr."
const STREET_WORD = `(?!(?:${NOT_STREET})\\b)(?:${ABBREVIATED}|[A-Z][A-Za-z'’-]{0,30}|\\d{1,3}(?:${ci("st|nd|rd|th")}))`;
// "CHEST CT" is a scan and "ST ELEVATION" is an ECG finding
const NOT_CLINICAL = `(?<!\\b(?:${ci("chest|head|brain|abdomen|abdominal|pelvis|pelvic|spine|neck|sinus|contrast|noncontrast")})${GAP})`;
const NOT_ST_SEGMENT = `(?!-|\\s+(?:${ci("elev|depr|seg|chang|abnorm|wave")}|T\\b))`;
const UNIT_LABEL = ci("apartment|apt|suite|ste|unit|room|rm|building|bldg|floor|fl|lot");
const UNIT = `(?:,?\\s+(?:(?:${UNIT_LABEL})\\b\\.?\\s*#?|#)\\s*(?:\\d[A-Za-z0-9-]*|[A-Z](?:-?\\d+)?)\\b)`;
const STREET_TAIL = `\\b\\.?(?:,?${GAP}(?:NE|NW|SE|SW|N|S|E|W)\\b\\.?)?${UNIT}{0,3}`;

const STATES =
  "A[AEKLPRSZ]|C[AOT]|D[CE]|F[LM]|G[AU]|HI|I[ADLN]|K[SY]|LA|M[ADEHINOPST]|N[CDEHJMVY]|O[HKR]|P[ARW]|RI|S[CD]|T[NX]|UT|V[AIT]|W[AIVY]";
// Codes that are also words or credentials (ID, OR, MD, CT). Without a city they only count next to a ZIP from that state.
const AMBIGUOUS_STATE_ZIP =
  "ID\\s+83[2-8]\\d\\d|IN\\s+4[67]\\d{3}|OR\\s+97\\d{3}|ME\\s+0[34]\\d{3}|OK\\s+7[34]\\d{3}|HI\\s+96[78]\\d\\d|MD\\s+2[01]\\d{3}|PA\\s+1[5-9]\\d{3}|CT\\s+06\\d{3}|MS\\s+3[89]\\d{3}";
const CITY_WORD = `(?:(?:${ci("st|ft|mt")})\\.|[A-Z][A-Za-z'’-]{1,30})`;
const CITY = `\\b${CITY_WORD}(?:${GAP}${CITY_WORD}){0,3}`;
// "CHILLS, OR SWEATS" in all-capitals text is not a city in Oregon
const NOT_A_SENTENCE = `(?!(?<=[A-Z]{2},\\s*(?:IN|OR|ME|OK|HI))\\s+(?!(?:USA?|DOB|SSN|MRN|PHONE|TEL|FAX)\\b)[A-Z]{2,}\\b)`;

// ---------- Dates ----------
const BIRTH_LABEL = "\\b(?:DOB|D\\.O\\.B\\.?|Date of Birth|Birth\\s?date|Birthday|Born(?: on)?)\\s{0,5}[:#-]?\\s{0,5}";

// ---------- Phone numbers ----------
const EXTENSION = "(?:[\\s,;]*(?:extension|ext\\.?|x\\.?)[ \\t]*[:#]?[ \\t]*\\d{1,6}(?!\\d))?";

// ---------- Labelled IDs ----------
const NUMBER_WORD = "(?:No(?:\\.|\\b)|Number\\b|Num(?:\\.|\\b)|#)";
const QUALIFIER = `(?:ID\\b(?:\\s*${NUMBER_WORD})?|${NUMBER_WORD})`;
const LICENSE = "Driver(?:['’]?s)?\\s+Licen[sc]e";
const ID_NOUN = `(?:Medical Record|Patient|Member|Subscriber|Insurance|Policy|Encounter|Chart|Case|Claim|Employee|Acct\\.?|Account|Passport|${LICENSE})`;
// With an explicit "ID", "No." or "#", even a one-character ID counts.
// "DL" always needs one, because "mg/dL 140" is a lab result.
const STRONG_LABEL = `\\b(?:MRN(?:\\s*${NUMBER_WORD})?|${ID_NOUN}\\s*${QUALIFIER}|Visit\\s*ID\\b|(?<!/)DL\\s*${NUMBER_WORD})`;
// A bare word such as "Claim" or "Case" is ordinary prose, so what follows must be at least four characters.
const WEAK_LABEL = `\\b(?:Medical Record|Policy|Encounter|Chart|Case|Claim|Acct\\.?|Account|Passport|${LICENSE}|Visit\\s*${NUMBER_WORD})`;
// An ID must contain a digit, so "Account  Account No. 123" matches the number, not the repeated word
const HAS_DIGIT = "(?=[A-Z-]*\\d)";
const ID_REST = "(?:[:/._][A-Z0-9-]+)*"; // court style numbers such as 1:20-cv-01234

export const CATEGORIES = [
  {
    id: "ssn",
    label: "Social Security numbers",
    patterns: [
      /(?<!\d\.)\b\d{3}[-. ]\d{2}[-. ]\d{4}\b/g,
      /\b(?:SSN|SS#|Social Security(?: No\.?| Number)?)\s*[:#]?\s*\d{9}\b/gi,
    ],
  },
  {
    id: "phone",
    label: "Phone and fax numbers",
    patterns: [
      new RegExp(`(?<![\\d-])(?:\\+?1[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]\\d{4}(?![\\d-])${EXTENSION}`, "gi"),
      // International: +, 00 or 011, then a country code other than 1
      new RegExp(`(?<![\\w.:+-])(?:\\+|(?:00|011)[ .-]?)[2-9](?:[ \\t\\u00a0().-]{0,3}\\d){6,13}(?!\\d)${EXTENSION}`, "gi"),
    ],
  },
  {
    id: "email",
    label: "Email addresses",
    patterns: [/\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g],
  },
  {
    id: "date",
    label: "Dates (including birth dates)",
    patterns: [
      /\b\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2})\b/g,
      /\b\d{4}-\d{2}-\d{2}\b/g,
      new RegExp(`\\b${MONTHS}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi"),
      new RegExp(`\\b\\d{1,2}\\s+${MONTHS}\\.?\\s+\\d{4}\\b`, "gi"),
      // Month and year only
      new RegExp(`\\b${MONTHS}\\.?,?\\s+(?:19|20)\\d{2}\\b`, "gi"),
      /(?<![\d/.-])(?:0?[1-9]|1[0-2])\/(?:19|20)\d{2}\b(?!\/)/g,
      // Day and month only, when a birth label comes first
      new RegExp(
        `(?<=${BIRTH_LABEL})(?:\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTHS}|${MONTHS}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?)\\b`,
        "gi",
      ),
    ],
  },
  {
    id: "ids",
    label: "Record, account and member IDs",
    patterns: [
      new RegExp(`(?:${STRONG_LABEL}|${WEAK_LABEL})\\s*[:#]{0,2}\\s*${HAS_DIGIT}[A-Z0-9][A-Z0-9-]{3,}${ID_REST}\\b`, "gi"),
      new RegExp(`${STRONG_LABEL}(?:[ \\t]*[:#]{1,2}\\s*|[ \\t]*)${HAS_DIGIT}[A-Z0-9][A-Z0-9-]*${ID_REST}\\b`, "gi"),
      // Long digit runs such as bank, card or account numbers (9+ digits, may contain spaces/dashes)
      /(?<![\d-])\d(?:[ -]?\d){8,}(?![\d-])/g,
    ],
  },
  {
    id: "address",
    label: "Street addresses, PO boxes, cities and ZIP codes",
    patterns: [
      // Title-case names may wrap onto the next line
      new RegExp(`\\b\\d{1,6}\\s+(?:[A-Z][a-z]+\\s){1,4}(?:${SUFFIX})${STREET_TAIL}`, "g"),
      // Any case, numbered and directional names, on one line
      new RegExp(
        `\\b\\d{1,6}(?:-\\d{1,5})?[A-Za-z]?${GAP}(?:${STREET_WORD}${GAP}){1,6}${NOT_CLINICAL}(?:${ci(SUFFIX)})\\b${NOT_ST_SEGMENT}${STREET_TAIL}`,
        "g",
      ),
      /\b(?:P\.?\s*O\.?|Post\s+Office)\s*Box\s*#?\s*[A-Z]?\d[A-Z0-9-]*\b/gi,
      new RegExp(`${CITY},\\s*(?:${STATES})\\b${NOT_A_SENTENCE}(?:\\s+\\d{5}(?:-\\d{4})?\\b)?`, "g"),
      new RegExp(`\\b(?:${AMBIGUOUS_STATE_ZIP}|(?!ID|IN|OR|ME|OK|HI|MD|PA|CT|MS)(?:${STATES})\\s+\\d{5})(?:-\\d{4})?\\b`, "g"),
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
