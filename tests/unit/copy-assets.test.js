import { test } from "node:test";
import assert from "node:assert/strict";
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyAssets } from "../../scripts/copy-pdfjs-assets.mjs";

const DIRS = ["cmaps", "standard_fonts", "wasm", "iccs"];

// A small fake project and pdfjs-dist package. The space in the project path is deliberate.
function setup(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "copy-assets-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const source = join(base, "pdfjs-dist");
  const projectRoot = join(base, "my project");
  mkdirSync(projectRoot);
  for (const dir of DIRS) {
    mkdirSync(join(source, dir), { recursive: true });
    writeFileSync(join(source, dir, "asset.bin"), `new ${dir}`);
  }
  writeFileSync(join(source, "LICENSE"), "Apache License");
  writeFileSync(join(source, "package.json"), JSON.stringify({ version: "9.8.7" }));
  const dest = join(projectRoot, "public", "pdfjs");
  const logs = [];
  const run = (opts = {}) => copyAssets({ source, projectRoot, dest, log: (m) => logs.push(m), ...opts });
  const seedOld = () => {
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(dest, "old.txt"), "old");
  };
  return { base, source, projectRoot, dest, logs, run, seedOld };
}

test("copies every asset folder and the pdf.js license", (t) => {
  const { dest, run } = setup(t);
  run();
  assert.deepEqual(readdirSync(dest).sort(), ["LICENSE", ...DIRS].sort());
  assert.equal(readFileSync(join(dest, "LICENSE"), "utf8"), "Apache License");
  assert.equal(readFileSync(join(dest, "wasm", "asset.bin"), "utf8"), "new wasm");
});

test("logs the pdf.js version that was copied", (t) => {
  const { logs, run } = setup(t);
  run();
  assert.equal(logs.length, 1);
  assert.match(logs[0], /9\.8\.7/);
});

test("replaces old assets and leaves no temporary folder behind", (t) => {
  const { projectRoot, dest, run, seedOld } = setup(t);
  seedOld();
  run();
  assert.equal(existsSync(join(dest, "old.txt")), false);
  assert.deepEqual(readdirSync(projectRoot), ["public"]);
  assert.deepEqual(readdirSync(join(projectRoot, "public")), ["pdfjs"]);
});

for (const missing of ["LICENSE", "iccs"]) {
  test(`keeps the old assets when ${missing} is missing from the package`, (t) => {
    const { source, projectRoot, dest, run, seedOld } = setup(t);
    seedOld();
    rmSync(join(source, missing), { recursive: true });
    assert.throws(() => run(), { code: "ENOENT" });
    assert.deepEqual(readdirSync(dest), ["old.txt"]);
    assert.deepEqual(readdirSync(projectRoot), ["public"]);
  });
}

test("puts the old assets back when the final swap fails", (t) => {
  const { projectRoot, dest, run, seedOld } = setup(t);
  seedOld();
  const rename = fs.renameSync;
  let calls = 0;
  t.mock.method(fs, "renameSync", (from, to) => {
    if (++calls === 2) throw new Error("disk trouble");
    return rename(from, to);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => run(), /disk trouble/);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
  assert.deepEqual(readdirSync(dest), ["old.txt"]);
  assert.deepEqual(readdirSync(projectRoot), ["public"]);
});

test("refuses a destination that is not inside public/", (t) => {
  const { base, projectRoot, run } = setup(t);
  mkdirSync(join(projectRoot, "public"));
  writeFileSync(join(projectRoot, "keep.txt"), "keep");
  const unsafe = [base, projectRoot, join(projectRoot, "public"), join(projectRoot, "public", "..", "src"), join(projectRoot, "public-other")];
  for (const dest of unsafe) assert.throws(() => run({ dest }), /unsafe/i, dest);
  assert.equal(readFileSync(join(projectRoot, "keep.txt"), "utf8"), "keep");
});

test("refuses when public/ is a symlink to somewhere else", (t) => {
  const { base, projectRoot, run } = setup(t);
  const outside = join(base, "outside");
  mkdirSync(join(outside, "pdfjs"), { recursive: true });
  writeFileSync(join(outside, "pdfjs", "keep.txt"), "keep");
  symlinkSync(outside, join(projectRoot, "public"));
  assert.throws(() => run(), /unsafe/i);
  assert.equal(readFileSync(join(outside, "pdfjs", "keep.txt"), "utf8"), "keep");
});
