// Copies runtime assets and their licenses into public/ so the app is fully
// self-hosted and makes no third-party requests:
// - pdf.js fonts, cmaps, wasm decoders and ICC profiles into public/pdfjs
// - the Tesseract text recognition engine and its English data into public/tesseract
// - THIRD_PARTY_NOTICES.md into public/licenses, so visitors can read it
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PDFJS_ENTRIES = ["LICENSE", "cmaps", "standard_fonts", "wasm", "iccs"];

// The destination is deleted and replaced, so it must be strictly inside the
// project's own public/ folder, and public/ must not be a link to elsewhere.
function assertSafeDest(projectRoot, dest) {
  const publicDir = join(resolve(projectRoot), "public");
  const rel = relative(publicDir, resolve(dest));
  const inside = rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
  const linkedAway = existsSync(publicDir) && realpathSync(publicDir) !== join(realpathSync(projectRoot), "public");
  if (!inside || linkedAway) {
    throw new Error(`Unsafe destination, refusing to replace: ${dest} (must be a real folder inside ${publicDir})`);
  }
}

export function copyAssets({ source, projectRoot, dest, name = "pdf.js", entries = PDFJS_ENTRIES, log = console.log }) {
  assertSafeDest(projectRoot, dest);
  const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));

  // Build the full copy next to public/ (same disk, so it can be renamed into
  // place, but never published if a killed run leaves it behind).
  const temp = mkdtempSync(join(projectRoot, ".assets-tmp-"));
  try {
    const next = join(temp, "next");
    const previous = join(temp, "previous");
    mkdirSync(next);
    for (const entry of entries) {
      cpSync(join(source, entry), join(next, basename(entry)), { recursive: true });
    }

    mkdirSync(dirname(dest), { recursive: true });
    const hadPrevious = existsSync(dest);
    if (hadPrevious) renameSync(dest, previous);
    try {
      renameSync(next, dest);
    } catch (err) {
      if (hadPrevious) renameSync(previous, dest);
      throw err;
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  log(`Copied ${name} ${version} assets to ${relative(projectRoot, dest)}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  const require = createRequire(import.meta.url);
  const packageDir = (name, from = require) => dirname(from.resolve(`${name}/package.json`));
  const publicDir = (...parts) => join(projectRoot, "public", ...parts);

  copyAssets({ source: packageDir("pdfjs-dist"), projectRoot, dest: publicDir("pdfjs") });

  // The core must be the exact version tesseract.js depends on, so resolve it from there.
  const tesseract = packageDir("tesseract.js");
  const fromTesseract = createRequire(join(tesseract, "package.json"));
  copyAssets({
    name: "tesseract.js",
    source: tesseract,
    entries: ["LICENSE.md", "dist/worker.min.js", "dist/worker.min.js.LICENSE.txt"],
    projectRoot,
    dest: publicDir("tesseract", "worker"),
  });
  copyAssets({
    name: "tesseract.js-core",
    source: packageDir("tesseract.js-core", fromTesseract),
    // The browser loads one of these, depending on what its processor supports.
    entries: [
      "LICENSE",
      "tesseract-core-lstm.wasm.js",
      "tesseract-core-simd-lstm.wasm.js",
      "tesseract-core-relaxedsimd-lstm.wasm.js",
    ],
    projectRoot,
    dest: publicDir("tesseract", "core"),
  });
  copyAssets({
    name: "Tesseract English data",
    source: packageDir("@tesseract.js-data/eng"),
    entries: ["4.0.0_best_int/eng.traineddata.gz"],
    projectRoot,
    dest: publicDir("tesseract", "lang"),
  });

  // Served as .txt so browsers show it instead of downloading it.
  copyFileSync(join(projectRoot, "THIRD_PARTY_NOTICES.md"), publicDir("licenses", "THIRD_PARTY_NOTICES.txt"));
}
