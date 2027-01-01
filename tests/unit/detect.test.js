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
    "Springfield, IL 62704",
  ]);
});

// Each row is [text, expected marks] for one category.
const table = (name, category, rows) =>
  test(name, () => {
    for (const [text, want] of rows) assert.deepEqual(hits(text, { categories: [category] }), want, text);
  });
const whole = (...texts) => texts.map((t) => [t, [t]]);

table("finds street addresses in capitals", "address", whole("123 MAIN STREET", "123 MAIN ST.", "9 O'NEIL RD", "123 Main street"));

table("finds numbered, directional and long street names", "address", whole(
  "123 5th Ave", "123 5TH AVE", "456 N Main St", "456 N. Main St", "12 West 42nd Street",
  "789 Martin Luther King Jr Blvd", "789 Dr. Martin Luther King Jr. Blvd", "100 Main St NW", "12 St. Mary's Rd",
));

table("still finds a street name that wraps onto the next line", "address", whole("742 Evergreen\nTerrace"));

table("includes the unit in an address", "address", whole(
  "123 Main St Apt 4B", "123 Main St, Apt. 4B", "123 MAIN ST APT B", "123 Main St Suite 200", "123 Main St, Ste 200-A",
  "123 Main St Unit 7", "123 Main St #12", "123 Main St # 12", "123 Main St\nApt 4B", "123 Main St, Bldg 3, Apt 4B",
));

table("finds PO boxes", "address", whole("PO Box 123", "P.O. Box 123", "P. O. Box 123", "PO BOX 123", "Post Office Box 123"));

table("finds a city and state without a ZIP code", "address", [
  ["Lives in Springfield, IL with family", ["Springfield, IL"]],
  ["SPRINGFIELD, IL", ["SPRINGFIELD, IL"]],
  ["St. Louis, MO", ["St. Louis, MO"]],
  ["Winston-Salem, NC", ["Winston-Salem, NC"]],
  ["PORTLAND, OR", ["PORTLAND, OR"]],
  ["PORTLAND, OR 97201", ["PORTLAND, OR 97201"]],
]);

table("finds a state and ZIP code without a comma", "address", [
  ["Springfield IL 62704-1234", ["IL 62704-1234"]],
  ["Boise ID 83702", ["ID 83702"]],
  ["Baltimore MD 21201", ["MD 21201"]],
]);

table("two capitals and five digits are not always a state and ZIP code", "address", [
  ["ID 12345", []], ["NO 12345", []], ["CT 12345", []], ["OR 12345", []],
]);

table("clinical text is not an address", "address", [
  ["12 LEAD ECG ST ELEVATION", []],
  ["HR 80 SINUS RHYTHM ST DEPRESSION", []],
  ["SEEN 3 TIMES BY DR SMITH", []],
  ["64 SLICE CT", []],
  ["Page 3 CHEST CT", []],
  ["TAKE 2 TABLETS PO DAILY", []],
  ["FEVER, CHILLS, OR SWEATS", []],
]);

table("finds month and year dates", "date", whole("Mar 1980", "March 1980", "Mar. 1980", "MARCH, 1980", "03/1980", "3/1980"));

table("finds a birth date with no year", "date", [
  ["DOB: 03/14", ["03/14"]],
  ["DOB: 14 Mar", ["14 Mar"]],
  ["DOB Mar 14", ["Mar 14"]],
  ["D.O.B. 3-14", ["3-14"]],
  ["Date of Birth: March 14th", ["March 14th"]],
  ["DOB: 03/14/1980", ["03/14/1980"]],
  ["DOB: 14 Mar 1980", ["14 Mar 1980"]],
]);

table("a fraction or a month word without a birth label is not a date", "date", [
  ["Strength 4/5, pain 03/10, BP 120/80", []],
  ["You may 2 times daily", []],
  ["Ratio 15/2000", []],
]);

table("finds SSNs written with dots", "ssn", [["SSN 123.45.6789.", ["123.45.6789"]], ["build 10.123.45.6789", []]]);

table("includes the phone extension", "phone", whole(
  "(555) 010-4477 x123", "(555) 010-4477x123", "555-010-4477 ext. 123", "555-010-4477, Ext 9", "555.010.4477 extension 1234",
));

table("finds international phone numbers", "phone", whole(
  "+44 20 7946 0958", "+44 (0)20 7946 0958", "+91 98765 43210", "+33 1 23 45 67 89", "+442079460958",
  "011 44 20 7946 0958", "0044 20 7946 0958", "+44 20 7946 0958 ext 12",
));

table("a plus sign before a short number is not a phone number", "phone", [["Edema +2, reflexes +3 4", []]]);

table("finds more kinds of labelled ID", "ids", whole(
  "Chart # 4432", "Chart #4432", "Encounter ID 88213", "Visit ID: V-2201", "Subscriber ID XQZ12345", "Insurance ID: 99-1234",
  "Case No. 20-1182", "Case No. 1:20-cv-01234", "DL# D1234567", "DL No. D1234567", "Driver's License: D123-4567",
  "Passport No. X1234567", "Passport Number: 123456789", "Member ID #: 55123", "Patient ID Number 55123",
));

table("finds IDs shorter than four characters", "ids", whole(
  "MRN 12", "MRN: 123", "MRN# 7", "MRN:\n123", "Chart #45", "Patient ID: A7", "Case No. 9",
));

table("ordinary uses of ID label words are not IDs", "ids", [
  ["Glucose 140 mg/dL 180 then 200 mg/dL 1400", []],
  ["Case 3 of 5", []],
  ["Claim 2 was denied", []],
  ["Visit 3 notes, visit #3", []],
  ["Chart reviewed. Case notes 2024. Passport expired.", []],
  ["Account 12 months old", []],
  ["Patient ID verified 3 times", []],
]);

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

test("long repetitive text does not stall the search", () => {
  const start = Date.now();
  for (const unit of [" ", "Aa-", "DOB ", "Case ID ", "12 Aa ", "A1-", "+2 (", "St. "]) findMatches(unit.repeat(20000), all);
  assert.ok(Date.now() - start < 3000, `took ${Date.now() - start} ms`);
});
