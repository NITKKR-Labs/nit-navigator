import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";

export type DocumentTemplate = "bonafide" | "noc" | "character" | "generic" | "event_certificate";

export type DocumentInput = {
  template: DocumentTemplate;
  title: string;
  refNo: string;
  issuedAt: Date;
  issuerLabel: string;
  verifyUrl: string;
  holder: {
    name: string;
    rollNo: string | null;
    program: string | null;
    department: string | null;
    batch: string | null;
  };
  /** Request form answers or event details, shown as labelled rows. */
  fields: { label: string; value: string }[];
  /** Free text body override for generic documents. */
  body?: string;
};

const INK = rgb(0.043, 0.078, 0.188);
const MUTED = rgb(0.357, 0.392, 0.471);
const BRAND = rgb(0.184, 0.294, 0.878);

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

function bodyText(input: DocumentInput): string {
  const h = input.holder;
  const who = `${h.name}${h.rollNo ? ` (Roll No. ${h.rollNo})` : ""}`;
  const study = [h.program, h.department].filter(Boolean).join(", ");
  const purpose = input.fields.find((f) => /purpose/i.test(f.label))?.value;
  switch (input.template) {
    case "bonafide":
      return `This is to certify that ${who} is a bonafide student of the National Institute of Technology, Kurukshetra${study ? `, enrolled in ${study}` : ""}${h.batch ? ` (batch ${h.batch})` : ""}.${purpose ? ` This certificate is issued on request for the purpose of ${purpose}.` : ""}`;
    case "noc":
      return `The Institute has no objection to ${who}${study ? `, a student of ${study},` : ""} undertaking the activity described below, subject to the rules of the Institute and without affecting academic attendance requirements.`;
    case "character":
      return `This is to certify that ${who}${study ? `, a student of ${study},` : ""} bears a good moral character. To the best of our knowledge, nothing adverse has come to the notice of the Institute.`;
    case "event_certificate":
      return `This certificate is presented to ${who} for participating in the event detailed below.`;
    default:
      return input.body ?? `Issued to ${who}.`;
  }
}

/** Render an A4 document with a verification QR. Pure function of its input. */
export async function renderDocument(input: DocumentInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(input.title);
  pdf.setAuthor(input.issuerLabel);
  pdf.setCreator("NIT Navigator");
  pdf.setCreationDate(input.issuedAt);
  const page: PDFPage = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const margin = 56;
  let y = height - margin;

  // Header band
  page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: BRAND });
  page.drawText("NATIONAL INSTITUTE OF TECHNOLOGY KURUKSHETRA", { x: margin, y: (y -= 10), size: 13, font: bold, color: INK });
  page.drawText(input.issuerLabel, { x: margin, y: (y -= 18), size: 10, font: regular, color: MUTED });
  page.drawLine({ start: { x: margin, y: (y -= 14) }, end: { x: width - margin, y }, thickness: 0.6, color: MUTED });

  page.drawText(`Ref: ${input.refNo}`, { x: margin, y: (y -= 22), size: 9.5, font: regular, color: MUTED });
  const dateStr = input.issuedAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  page.drawText(`Date: ${dateStr}`, { x: width - margin - regular.widthOfTextAtSize(`Date: ${dateStr}`, 9.5), y, size: 9.5, font: regular, color: MUTED });

  // Title
  y -= 46;
  const titleW = bold.widthOfTextAtSize(input.title.toUpperCase(), 16);
  page.drawText(input.title.toUpperCase(), { x: (width - titleW) / 2, y, size: 16, font: bold, color: INK });

  // Body
  y -= 34;
  for (const line of wrap(bodyText(input), regular, 11.5, width - margin * 2)) {
    page.drawText(line, { x: margin, y, size: 11.5, font: regular, color: INK, lineHeight: 17 });
    y -= 17;
  }

  // Fields
  if (input.fields.length) {
    y -= 12;
    for (const f of input.fields) {
      page.drawText(`${f.label}:`, { x: margin, y, size: 10.5, font: bold, color: INK });
      const valueLines = wrap(f.value, regular, 10.5, width - margin * 2 - 150);
      for (const [i, line] of valueLines.entries()) {
        page.drawText(line, { x: margin + 150, y: y - i * 15, size: 10.5, font: regular, color: INK });
      }
      y -= Math.max(1, valueLines.length) * 15 + 4;
    }
  }

  // Verification block
  const qr = await QRCode.toBuffer(input.verifyUrl, { margin: 1, width: 240, errorCorrectionLevel: "M" });
  const qrImg = await pdf.embedPng(qr);
  const qrSize = 92;
  const boxY = margin + 10;
  page.drawImage(qrImg, { x: margin, y: boxY, width: qrSize, height: qrSize });
  page.drawText("Digitally signed and verifiable", { x: margin + qrSize + 14, y: boxY + qrSize - 14, size: 10.5, font: bold, color: INK });
  const verifyLines = [
    "Scan the code or open the link to confirm this document",
    "was issued by the Institute and has not been altered.",
    input.verifyUrl,
  ];
  verifyLines.forEach((l, i) =>
    page.drawText(l, { x: margin + qrSize + 14, y: boxY + qrSize - 32 - i * 13, size: i === 2 ? 8 : 9.5, font: regular, color: i === 2 ? BRAND : MUTED }),
  );

  page.drawText("Authorised signatory", { x: width - margin - 130, y: boxY + 20, size: 10, font: bold, color: INK });
  page.drawText(input.issuerLabel, { x: width - margin - 130, y: boxY + 6, size: 8.5, font: regular, color: MUTED });

  return Buffer.from(await pdf.save());
}
