import { defineConfig } from "vite";
import { resolve } from "node:path";

// Strict Content Security Policy, added only to the production build
// (the dev server needs inline scripts for hot reload).
// - No third-party origins at all: the page can only load its own files.
// - connect-src 'self' lets pdf.js load its own fonts/wasm; documents are
//   never sent anywhere because the app has no code that uploads them.
const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join("; ");

const cspPlugin = {
  name: "inject-csp",
  apply: "build",
  transformIndexHtml(html) {
    return html.replace(
      "<head>",
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}">`
    );
  },
};

export default defineConfig({
  base: "./",
  plugins: [cspPlugin],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        privacy: resolve(import.meta.dirname, "privacy.html"),
        terms: resolve(import.meta.dirname, "terms.html"),
      },
    },
  },
});
