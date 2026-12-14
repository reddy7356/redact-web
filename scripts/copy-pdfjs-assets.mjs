// Copies pdf.js runtime assets (fonts, cmaps, wasm decoders, ICC profiles)
// into public/pdfjs so the app is fully self-hosted and makes no third-party requests.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = dirname(require.resolve("pdfjs-dist/package.json"));
const dest = new URL("../public/pdfjs/", import.meta.url).pathname;
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(join(root, dir), join(dest, dir), { recursive: true });
}
console.log("Copied pdf.js assets to public/pdfjs/");
