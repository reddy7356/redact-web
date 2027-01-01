import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// Synthetic document only. Every value below is fake.
export const SECRETS = {
  name: "Jane Testpatient",
  ssn: "123-45-6789",
  phone: "(555) 010-4477",
  email: "jane.testpatient@example.com",
  dob: "03/14/1980",
  mrn: "MRN: ZX99887766",
};
export const KEEP = "Diagnosis summary follows";

export async function makeFixturePdf() {
  const doc = await PDFDocument.create();
  doc.setTitle(`Record for ${SECRETS.name}`);
  doc.setAuthor(SECRETS.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 0; n < 2; n++) {
    const page = doc.addPage([612, 792]);
    const lines = [
      `Patient: ${SECRETS.name}`,
      `SSN ${SECRETS.ssn}   DOB ${SECRETS.dob}`,
      `Phone ${SECRETS.phone}`,
      `Email ${SECRETS.email}`,
      SECRETS.mrn,
      KEEP,
    ];
    lines.forEach((t, i) => page.drawText(t, { x: 60, y: 720 - i * 28, size: 13, font, color: rgb(0, 0, 0) }));
  }
  return Buffer.from(await doc.save());
}

// Draws fake text into a picture of a Letter page (in the browser), slightly
// crooked and speckled like a real scan. `turn` is how the paper lay on the scanner.
export async function makeScanPng(page, lines, { turn = 0 } = {}) {
  const dataUrl = await page.evaluate(({ lines, turn }) => {
    const [w, h] = [1700, 2200]; // 200 dpi
    const sideways = turn % 180 !== 0;
    const canvas = document.createElement("canvas");
    canvas.width = sideways ? h : w;
    canvas.height = sideways ? w : h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f4f2ec";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((turn * Math.PI) / 180 + 0.008);
    ctx.translate(-w / 2, -h / 2);
    ctx.fillStyle = "#222";
    ctx.font = "36px serif";
    lines.forEach((t, i) => ctx.fillText(t, 170, 220 + i * 80));
    let seed = 7;
    for (let i = 0; i < 400; i++) {
      seed = (seed * 16807) % 2147483647;
      ctx.fillRect(seed % w, (seed >> 8) % h, 2, 2);
    }
    return canvas.toDataURL("image/png");
  }, { lines, turn });
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

export const SCAN_LINES = [
  `Patient: ${SECRETS.name}`,
  `SSN ${SECRETS.ssn}`,
  `Date of birth ${SECRETS.dob}`,
  `Phone ${SECRETS.phone}`,
  SECRETS.mrn,
  KEEP,
  "The patient was seen today and is doing well after the visit.",
];

/** Each entry is {png, header?}; a header is real text on top of the scan, like a fax line. */
export async function makeScannedPdf(pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const { png, header } of pages) {
    const img = await doc.embedPng(png);
    const size = img.width > img.height ? [792, 612] : [612, 792];
    const page = doc.addPage(size);
    page.drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] });
    if (header) page.drawText(header, { x: 40, y: size[1] - 20, size: 9, font });
  }
  return Buffer.from(await doc.save());
}
