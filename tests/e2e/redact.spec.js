import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KEEP, makeFixturePdf, makeScannedPdf, makeScanPng, SCAN_LINES, SECRETS } from "./fixture.js";

test("redacts a PDF so no hidden text or metadata survives, without any network uploads", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "redact-e2e-"));
  const input = join(dir, "Jane Testpatient record.pdf");
  writeFileSync(input, await makeFixturePdf());

  const requests = [];
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method() }));
  page.on("response", (r) => r.status() >= 400 && consoleErrors.push(`HTTP ${r.status()} ${r.url()}`));
  const consoleErrors = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(String(e)));

  await page.goto("/");
  await page.setInputFiles("#file-input", input);
  await expect(page.locator(".page")).toHaveCount(2);

  await page.fill("#terms", SECRETS.name);
  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Marked");
  const autoCount = await page.locator(".box.auto").count();
  expect(autoCount).toBeGreaterThanOrEqual(12); // 6 identifiers x 2 pages

  // Draw one manual box on page 1 too.
  const ov = page.locator(".overlay").first();
  const bb = await ov.boundingBox();
  await page.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width * 0.8, bb.y + bb.height * 0.65, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".box:not(.auto)")).toHaveCount(1);

  await page.screenshot({ path: join(dir, "editor.png"), fullPage: false });

  await page.click("#export-btn");
  await expect(page.locator("#review-progress")).toContainText("Ready", { timeout: 60_000 });
  await expect(page.locator("#review-download")).toBeDisabled();
  await page.check("#confirm-reviewed");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#review-download")]);
  expect(download.suggestedFilename()).toBe("redacted-document.pdf");
  const out = join(dir, "out.pdf");
  await download.saveAs(out);

  // 1. No extractable text at all.
  const text = execFileSync("pdftotext", [out, "-"]).toString();
  expect(text.trim()).toBe("");
  // 2. None of the secrets anywhere in the raw bytes (metadata, streams).
  const raw = readFileSync(out).toString("latin1");
  for (const s of Object.values(SECRETS)) expect(raw).not.toContain(s);
  expect(raw).not.toContain("Testpatient");
  // 3. Same page count.
  const info = execFileSync("pdfinfo", [out]).toString();
  expect(info).toMatch(/Pages:\s+2/);
  expect(info).not.toMatch(/Title:\s+\S/);
  expect(info).not.toMatch(/Author:\s+\S/);

  // 4. Every request stayed on our own origin, and nothing was POSTed.
  const origin = new URL(page.url()).origin;
  for (const r of requests) {
    expect(r.url.startsWith(origin) || r.url.startsWith("blob:") || r.url.startsWith("data:"), r.url).toBe(true);
    expect(r.method).toBe("GET");
  }
  expect(consoleErrors).toEqual([]);
  console.log("artifacts in", dir);
});

test("rejects files over 25 MB", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("#file-input", {
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(26 * 1024 * 1024),
  });
  await expect(page.locator("#start-error")).toContainText("limit is 25 MB");
});

// Collects every request (including from workers), error and CSP violation.
function watch(page) {
  const seen = { requests: [], errors: [] };
  page.context().on("request", (r) => seen.requests.push(r));
  page.on("console", (m) => m.type() === "error" && seen.errors.push(m.text()));
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  return seen;
}

function expectStayedLocal(page, seen) {
  const origin = new URL(page.url()).origin;
  for (const r of seen.requests) {
    expect(r.url().startsWith(origin) || /^(blob|data):/.test(r.url()), r.url()).toBe(true);
    expect(r.method()).toBe("GET");
  }
  expect(seen.errors).toEqual([]);
}

// Where line `i` of a makeScanPng page sits, as a fraction of an upright page.
const lineAt = (i) => (220 + i * 80 - 12) / 2200;

async function boxesOn(page, n) {
  return page.locator(".page").nth(n).locator(".box.auto").evaluateAll((els) =>
    els.map((el) => {
      const [x, y, w, h] = ["left", "top", "width", "height"].map((k) => parseFloat(el.style[k]) / 100);
      return { x, y, w, h };
    })
  );
}

test("finds and covers details on scanned pages, without any third-party requests", async ({ page }) => {
  test.slow();
  const seen = watch(page);
  await page.goto("/");
  const upright = await makeScanPng(page, SCAN_LINES);
  const sideways = await makeScanPng(page, SCAN_LINES, { turn: 90 });
  const flipped = await makeScanPng(page, SCAN_LINES, { turn: 180 });
  const pdf = await makeScannedPdf([
    { png: upright },
    { png: sideways },
    { png: upright, header: "FAX page 3" },
    { png: flipped },
  ]);
  await page.setInputFiles("#file-input", { name: "scan.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.locator(".page")).toHaveCount(4);

  await page.fill("#terms", SECRETS.name);
  await page.click("#detect-btn");
  await expect(page.locator("#export-btn")).toBeDisabled();
  await expect(page.locator("#detect-status")).toContainText("Read pages 1, 2, 3, 4 as a scan", { timeout: 120_000 });

  for (const n of [0, 2]) {
    const boxes = await boxesOn(page, n);
    for (let i = 0; i < 5; i++) {
      expect(boxes.some((b) => b.y < lineAt(i) && b.y + b.h > lineAt(i)), `page ${n + 1} line ${i}`).toBe(true);
    }
    expect(boxes.some((b) => b.y < lineAt(5) && b.y + b.h > lineAt(5)), KEEP).toBe(false);
  }
  // The sideways page: lines run down the page, the first one at the right.
  const side = await boxesOn(page, 1);
  for (let i = 0; i < 5; i++) {
    const at = 1 - lineAt(i);
    expect(side.some((b) => b.x < at && b.x + b.w > at && b.h > b.w), `sideways line ${i}`).toBe(true);
  }
  const upsideDown = await boxesOn(page, 3);
  for (let i = 0; i < 5; i++) {
    const at = 1 - lineAt(i);
    expect(upsideDown.some((b) => b.y < at && b.y + b.h > at), `upside-down line ${i}`).toBe(true);
  }

  // Searching again adds nothing and does not read the pages again.
  const count = await page.locator(".box.auto").count();
  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Marked 0 new items", { timeout: 5_000 });
  await expect(page.locator(".box.auto")).toHaveCount(count);

  expectStayedLocal(page, seen);
  expect(seen.requests.some((r) => r.url().includes("/tesseract/lang/"))).toBe(true);
  // Nothing was left behind in browser storage.
  expect(await page.evaluate(async () => (await indexedDB.databases()).length + localStorage.length)).toBe(0);
});

test("finds details in a photo, and says so when a page cannot be read", async ({ page }) => {
  test.slow();
  const seen = watch(page);
  await page.goto("/");
  const photo = await makeScanPng(page, SCAN_LINES);
  await page.setInputFiles("#file-input", { name: "photo.png", mimeType: "image/png", buffer: photo });
  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Read page 1 as a scan", { timeout: 60_000 });
  const boxes = await boxesOn(page, 0);
  expect(boxes.some((b) => b.y < lineAt(1) && b.y + b.h > lineAt(1))).toBe(true);

  await page.click("#close-doc");
  const blank = await makeScanPng(page, []);
  await page.setInputFiles("#file-input", { name: "blank.png", mimeType: "image/png", buffer: blank });
  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Could not read much on page 1", { timeout: 60_000 });
  expectStayedLocal(page, seen);
});

test("a search can be stopped, and closing the document ends it", async ({ page }) => {
  test.slow();
  const seen = watch(page);
  await page.goto("/");
  const png = await makeScanPng(page, SCAN_LINES);
  const pdf = await makeScannedPdf([{ png }, { png }, { png }, { png }]);
  const open = () => page.setInputFiles("#file-input", { name: "scan.pdf", mimeType: "application/pdf", buffer: pdf });
  await open();
  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Reading scanned page 2 of 4", { timeout: 60_000 });
  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Stopped early", { timeout: 5_000 });
  await expect(page.locator("#detect-status")).toContainText("2, 3, 4 was not searched");
  await expect(page.locator("#export-btn")).toBeEnabled();
  expect(await page.locator(".box.auto").count()).toBeGreaterThan(0);

  await page.click("#detect-btn");
  await expect(page.locator("#detect-status")).toContainText("Reading scanned page 2 of 4");
  await page.click("#close-doc");
  await expect(page.locator("#editor")).toBeHidden();
  await expect(page.locator(".page")).toHaveCount(0);
  await open();
  await expect(page.locator("#detect-btn")).toHaveText("Find & mark");
  await expect(page.locator(".box")).toHaveCount(0);
  await expect(page.locator("#detect-status")).toHaveText("");
  expectStayedLocal(page, seen);
});

test("visitors can open the full third-party license texts", async ({ page }) => {
  const notices = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");
  for (const path of ["/", "/terms.html"]) {
    await page.goto(path);
    const href = await page.getByRole("link", { name: "open-source licenses" }).getAttribute("href");
    const response = await page.request.get(new URL(href, page.url()).href);
    expect(response.headers()["content-type"]).toContain("text/plain");
    expect(await response.text()).toBe(notices);
  }
});
