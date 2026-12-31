import { test } from "node:test";
import assert from "node:assert/strict";
import { findMatches, mergeSpans, parseTerms, CATEGORIES } from "../../src/detect.js";

const all = { categories: CATEGORIES.map((c) => c.id) };
const hits = (text, opts = all) => findMatches(text, opts).map((m) => text.slice(m.start, m.end));

test("finds SSNs", () => {
  assert.deepEqual(hits("SSN 123-45-6789 ok", { categories: ["ssn"] }), ["123-45-6789"]);
  assert.deepEqual(hits("SSN: 123456789", { categories: ["ssn"] }), ["SSN: 123456789"]);
});

test("finds phone numbers in common formats", () => {
  for (const p of ["(555) 123-4567", "555-123-4567", "555.123.4567", "+1 555 123 4567"]) {
    assert.deepEqual(hits(`call ${p} now`, { categories: ["phone"] }), [p], p);
  }
});

test("finds emails", () => {
  assert.deepEqual(hits("mail jane.doe+x@example.org.", { categories: ["email"] }), ["jane.doe+x@example.org"]);
});

test("finds dates", () => {
  const t = "DOB 03/14/1980, seen 2024-01-05 and March 3, 2023 and 4 Jan 2022";
  assert.deepEqual(hits(t, { categories: ["date"] }), ["03/14/1980", "2024-01-05", "March 3, 2023", "4 Jan 2022"]);
});

test("finds labelled IDs and long numbers", () => {
  assert.deepEqual(hits("MRN: A1234567", { categories: ["ids"] }), ["MRN: A1234567"]);
  assert.deepEqual(hits("Account 0001234567890", { categories: ["ids"] }), ["Account 0001234567890"]);
  assert.deepEqual(hits("card 4111 1111 1111 1111", { categories: ["ids"] }), ["4111 1111 1111 1111"]);
});

test("a repeated label does not hide the ID that follows it", () => {
  for (const [text, id] of [
    ["Account Account No. 77420018", "Account No. 77420018"],
    ["Account   Account #77420018", "Account #77420018"],
    ["Policy Policy Number AB12345", "Policy Number AB12345"],
    ["Claim Claim No. 5567-01", "Claim No. 5567-01"],
  ]) {
    assert.deepEqual(hits(text, { categories: ["ids"] }), [id], text);
  }
});

test("a label followed by an ordinary word is not an ID", () => {
  assert.deepEqual(hits("Claim denied. Account holder signed. Policy renewal.", { categories: ["ids"] }), []);
});

test("finds addresses", () => {
  assert.deepEqual(hits("Lives at 742 Evergreen Terrace, Springfield, IL 62704", { categories: ["address"] }), [
    "742 Evergreen Terrace",
    "IL 62704",
  ]);
});

test("custom terms are case-insensitive and whitespace tolerant", () => {
  assert.deepEqual(hits("Patient: JANE   doe", { categories: [], terms: ["Jane Doe"] }), ["JANE   doe"]);
  assert.deepEqual(hits("a.b", { categories: [], terms: ["a.b"] }), ["a.b"]);
});

test("ignores ordinary numbers and amounts", () => {
  assert.deepEqual(hits("Gross pay $1,234.56 for 80 hours", all), []);
});

test("overlapping spans are merged", () => {
  assert.deepEqual(mergeSpans([{ start: 0, end: 5 }, { start: 3, end: 9 }, { start: 12, end: 14 }]).map((s) => [s.start, s.end]), [
    [0, 9],
    [12, 14],
  ]);
});

test("parseTerms splits on commas, semicolons and new lines", () => {
  assert.deepEqual(parseTerms("Jane Doe, Acme;\nX, Bob"), ["Jane Doe", "Acme", "Bob"]);
});
