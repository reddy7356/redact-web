# Redact

Black out sensitive information in PDFs and images, entirely in your browser.
Your files are never uploaded anywhere.

## How it works

1. **Open** a PDF, PNG or JPEG (up to 25 MB, 300 pages). The file is read into
   browser memory on your device only.
2. **Mark** areas by dragging boxes, or use **Find & mark** to suggest common
   identifiers: Social Security numbers, phone numbers, emails, dates, record or
   account IDs, street addresses, PO boxes, a city with its state, and any words
   or names you type. Scanned pages and photos are read with text recognition
   (English only) that also runs in your browser. This takes a few seconds per page.
3. **Review & download.** Every page is rendered to an image, the boxes are
   painted solid black, and a brand-new PDF is built from those images. The
   output has no text layer, no hidden objects, no form data, no comments or
   attachments and no metadata, so nothing under a box can be recovered. You
   must tick a confirmation that you have reviewed every page before the
   download button is enabled.

Images are re-encoded as PNG, which also strips EXIF data such as GPS location.

### Why flatten to images?

Drawing a black rectangle on top of PDF text only hides it visually; the text
can still be copied or extracted. Flattening guarantees removal. The tradeoff is
that the output's text is no longer selectable or searchable.

## Limitations (please read)

- Find & mark uses text patterns. It **will miss** names you did not type,
  free-text details and handwriting. Draw those by hand.
- Scanned text can be misread or skipped, most often near signatures, stamps and
  folds, on faint copies, and in languages other than English. The app names the
  pages it read as scans and the ones it could not read well.
- On scans, words you type also match when a letter or two was misread, so a
  similar word may be marked.
- Some marks will be wrong. "John Smith, MD" reads like a city and state, for
  example. Remove any box you do not want.
- Text that runs across separate text fragments in the PDF may not be matched.
- This tool does not certify HIPAA de-identification or compliance with any law.

## Privacy and security design

- Static site with no backend, no cookies, no analytics, no third-party scripts
  or fonts. The pdf.js and Tesseract assets are self-hosted.
- The production build ships a strict Content Security Policy
  (`default-src 'none'`, same-origin only) so the page cannot contact other
  servers.
- Text recognition runs in a worker that inherits that policy. Its engine and
  language data (about 7 MB) load from this site the first time a scan is searched.
- No `localStorage`, `IndexedDB` or other persistence of documents or boxes.
- The original file name is never reused for the download (names often contain
  patient names).
- The end-to-end test checks that exported PDFs contain no extractable text or
  metadata, and that the app makes no requests outside its own origin.

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests for detection patterns
npm run build      # production build in dist/
npm run test:e2e   # Playwright end-to-end test against the production build
```

Test documents are generated synthetically at test time. **Never commit real
documents** to this repository. `*.pdf` and image files are git-ignored.

## License

MIT. See `LICENSE` and `THIRD_PARTY_NOTICES.md`. Use of the hosted website is
also subject to the Terms of Use and Privacy Policy in `terms.html` and
`privacy.html`.
