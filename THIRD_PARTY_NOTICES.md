# Third-party notices

Redact's own code is MIT-licensed (see `LICENSE`). The built website bundles
the following third-party software. All licenses are permissive. No AGPL or
GPL code (for example MuPDF/PyMuPDF) is used.

| Component | Version | License | Used for |
|---|---|---|---|
| [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | 6.5.438 | Apache-2.0 | Rendering PDFs and reading their text |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | 1.17.1 | MIT | Writing the redacted PDF |
| @pdf-lib/standard-fonts | 1.0.0 | MIT | pdf-lib dependency |
| @pdf-lib/upng | 1.0.1 | MIT | pdf-lib dependency (PNG embedding) |
| pako | 1.0.11 | MIT AND Zlib | pdf-lib dependency (compression) |
| tslib | 1.14.1 | 0BSD | pdf-lib dependency |

Assets shipped with pdf.js and served from `pdfjs/` (each folder contains its
license file, which is deployed alongside the assets; pdf.js's own license is
deployed as `pdfjs/LICENSE`):

| Asset | License |
|---|---|
| `pdfjs/wasm/openjpeg*` (JPEG 2000 decoder) | BSD-2-Clause |
| `pdfjs/wasm/jbig2*` (JBIG2 decoder, from PDFium) | BSD-3-Clause / Apache-2.0 |
| `pdfjs/wasm/qcms*` (color management) | MIT |
| `pdfjs/wasm/quickjs*` | MIT |
| `pdfjs/standard_fonts/Foxit*` | BSD-3-Clause (PDFium) |
| `pdfjs/standard_fonts/Liberation*` | SIL Open Font License 1.1 |
| `pdfjs/iccs/` | CC0 1.0 |
| `pdfjs/cmaps/` | BSD-3-Clause (Adobe) |

Full license texts are in `node_modules/<package>/LICENSE` after `npm install`
and in the deployed `pdfjs/` folders.
