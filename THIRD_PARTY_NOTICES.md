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
| [tesseract.js](https://github.com/naptha/tesseract.js) | 7.0.0 | Apache-2.0 | Reading text on scanned pages |
| [tesseract.js-core](https://github.com/naptha/tesseract.js-core) | 7.0.0 | Apache-2.0 | The Tesseract engine, compiled for browsers |
| [@tesseract.js-data/eng](https://github.com/naptha/tessdata) | 1.0.0 | Apache-2.0 (data), MIT (package) | English data, from Tesseract's `tessdata_best` |
| bmp-js, is-url, regenerator-runtime, zlibjs | 0.1.0, 1.2.4, 0.13.11, 0.3.1 | MIT | tesseract.js dependencies |
| idb-keyval, wasm-feature-detect | 6.3.0, 1.10.1 | Apache-2.0 | tesseract.js dependencies |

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

Components compiled into the Tesseract engine and served from `tesseract/core/`.
Their license texts are deployed as `licenses/text-recognition.txt`. This
software is based in part on the work of the Independent JPEG Group.

| Component | License |
|---|---|
| Tesseract OCR | Apache-2.0 |
| Leptonica | BSD-2-Clause |
| libjpeg | IJG |
| giflib, musl | MIT |
| libpng | libpng-2.0 |
| libtiff | libtiff |
| libwebp | BSD-3-Clause |
| zlib | Zlib |
| OpenLibm | MIT, ISC and BSD-2-Clause (its LGPL files are tests, not part of the library) |
| Emscripten | MIT |

Full license texts are in `node_modules/<package>/LICENSE` after `npm install`
and in the deployed `pdfjs/` folders.
