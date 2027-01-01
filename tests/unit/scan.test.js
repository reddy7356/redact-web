import { test } from "node:test";
import assert from "node:assert/strict";
import { findMatchesInScan } from "../../src/detect.js";
import { imageShare, wordsToBoxes } from "../../src/geometry.js";
import { readingScale, summarize, unturn } from "../../src/ocr.js";

const ALL = ["ssn", "phone", "email", "date", "ids", "address"];
const found = (text, terms = []) =>
  findMatchesInScan(text, { categories: ALL, terms }).map((m) => text.slice(m.start, m.end));

const word = (text, x, y, w = 50, h = 10) => ({ text, x, y, w, h });

test("covers the whole words of a match, in page units", () => {
  const lines = [[word("SSN", 0, 100), word("123-45-6789", 200, 104, 300, 40)]];
  const boxes = wordsToBoxes(lines, 2, (t) => [{ start: t.indexOf("45"), end: t.indexOf("45") + 2, category: "ssn" }]);
  assert.deepEqual(boxes, [{ x: 93.5, y: 50.5, w: 163, h: 23, auto: true, category: "ssn" }]);
});

test("a match that wraps gets one box per line", () => {
  const lines = [[word("for", 0, 0), word("Jane", 60, 0)], [word("Doe", 0, 20), word("only", 60, 20)]];
  const boxes = wordsToBoxes(lines, 1, (t) => [{ start: t.indexOf("Jane"), end: t.indexOf("Doe") + 3, category: "term" }]);
  assert.deepEqual(boxes.map((b) => [b.x, b.y]), [[56, -1.5], [-4, 18.5]]);
});

test("finds numbers whose digits were misread as letters", () => {
  assert.deepEqual(found("SSN l23-4S-6789"), ["l23-4S-6789"]);
  assert.deepEqual(found("Born O3/14/198O in spring"), ["O3/14/198O"]);
  assert.deepEqual(found("SSN 123\u201345\u20146789"), ["123\u201345\u20146789"]);
});

test("does not turn ordinary words into numbers", () => {
  assert.deepEqual(found("Solid soil is IO SSB 12 oz B12 5S rooms"), []);
});

test("finds names whose letters or spaces were misread", () => {
  const names = ["Testpatient", "Jane Testpatient"];
  assert.deepEqual(found("by Testpatlient, who", names), ["Testpatlient"]);
  assert.deepEqual(found("I, JANETESTPAT1ENT, sign", names), ["JANETESTPAT1ENT"]);
  assert.deepEqual(found("I, Test patient, sign", names), ["Test patient"]);
  assert.deepEqual(found("by Jane\nTestpatlent of", names), ["Jane\nTestpatlent"]);
  assert.deepEqual(found("Testpatient and Testpatlent", ["Testpatient"]), ["Testpatient", "Testpatlent"]);
});

test("misread names do not match ordinary words", () => {
  assert.deepEqual(found("She was ready when there sat a patient to test", ["Reddy", "Theresa", "Testpatient"]), []);
});

test("maps boxes on a turned page back to the original", () => {
  // A 100x200 page with a 10x20 box at (5, 30).
  const want = { x: 5, y: 30, w: 10, h: 20 };
  assert.deepEqual(unturn({ x0: 5, y0: 30, x1: 15, y1: 50 }, 0, 100, 200), want);
  assert.deepEqual(unturn({ x0: 150, y0: 5, x1: 170, y1: 15 }, 90, 100, 200), want);
  assert.deepEqual(unturn({ x0: 85, y0: 150, x1: 95, y1: 170 }, 180, 100, 200), want);
  assert.deepEqual(unturn({ x0: 30, y0: 85, x1: 50, y1: 95 }, 270, 100, 200), want);
});

test("scores a page by how many letters were read with confidence", () => {
  const w = (text, confidence) => ({ text, confidence, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } });
  const blocks = [{ paragraphs: [{ lines: [{ words: [w("abc", 90), w("~", 90), w("d", 10), w(" ", 90)] }] }] }];
  const result = summarize(blocks, 0, 10, 10);
  assert.equal(result.score, 0.75);
  assert.equal(result.lines[0].length, 3);
  assert.equal(summarize([], 0, 10, 10).score, 0);
});

test("reading scale is 300 dpi for PDFs, capped for huge pages, and enlarges small photos", () => {
  assert.equal(readingScale({ width: 612, height: 792 }, "pdf"), 300 / 72);
  assert.equal(readingScale({ width: 3000, height: 9000 }, "pdf"), 0.5);
  assert.equal(readingScale({ width: 1500, height: 1000 }, "image"), 2);
  assert.equal(readingScale({ width: 3500, height: 1000 }, "image"), 1);
  assert.equal(readingScale({ width: 9000, height: 1000 }, "image"), 0.5);
});

test("works out how much of a page is pictures", () => {
  const OPS = { save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5, paintImageXObject: 6, paintImageMaskXObjectGroup: 7 };
  const mul = (a, b) => [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const share = (...steps) => imageShare({ fnArray: steps.map((s) => OPS[s[0]]), argsArray: steps.map((s) => s[1]) }, OPS, mul, 100);
  assert.equal(share(["save"], ["transform", [5, 0, 0, 2, 0, 0]], ["restore"]), 0);
  assert.equal(share(["save"], ["transform", [5, 0, 0, 2, 0, 0]], ["paintImageXObject"], ["restore"]), 0.1);
  assert.equal(share(["paintFormXObjectBegin", [[2, 0, 0, 2, 0, 0]]], ["transform", [0, 5, 2, 0, 0, 0]], ["paintImageXObject"], ["paintFormXObjectEnd"], ["paintImageXObject"]), 0.41);
  assert.equal(share(["paintImageMaskXObjectGroup"]), 1);
});
