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
