import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeFixturePdf, SECRETS } from "./fixture.js";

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
