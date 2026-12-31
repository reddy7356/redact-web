// Copies pdf.js runtime assets (fonts, cmaps, wasm decoders, ICC profiles) and
// the pdf.js license into public/pdfjs so the app is fully self-hosted and
// makes no third-party requests.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ENTRIES = ["LICENSE", "cmaps", "standard_fonts", "wasm", "iccs"];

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

export function copyAssets({ source, projectRoot, dest, log = console.log }) {
  assertSafeDest(projectRoot, dest);
  const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));

  // Build the full copy next to public/ (same disk, so it can be renamed into
  // place, but never published if a killed run leaves it behind).
  const temp = mkdtempSync(join(projectRoot, ".pdfjs-tmp-"));
  try {
    const next = join(temp, "next");
    const previous = join(temp, "previous");
    mkdirSync(next);
    for (const entry of ENTRIES) {
      cpSync(join(source, entry), join(next, entry), { recursive: true });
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
  log(`Copied pdf.js ${version} assets and license to ${relative(projectRoot, dest)}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const projectRoot = fileURLToPath(new URL("..", import.meta.url));
  copyAssets({
    source: dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")),
    projectRoot,
    dest: join(projectRoot, "public", "pdfjs"),
  });
}
