import path from 'node:path';
import { env } from '../../config/env';

export interface CertificatePdfFacts {
  code: string;
  studentName: string;
  courseTitle: string;
  instructorName: string;
  issuedAt: Date;
}

// tsc does not copy the fonts, so `npm run build` runs scripts/copy-assets.mjs
// and the same relative path resolves from src/ in development and dist/ in a
// build: the compiled file sits at the same depth as the source file.
const FONT_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
const FONTS = {
  regular: path.join(FONT_DIR, 'Caladea-Regular.ttf'),
  bold: path.join(FONT_DIR, 'Caladea-Bold.ttf'),
  italic: path.join(FONT_DIR, 'Caladea-Italic.ttf'),
};

// One accent, everything else is ink on white.
const ACCENT = '#1f6f5c';
const INK = '#15211d';
const MUTED = '#6b7280';
const HAIRLINE = '#dfe5e1';

const PLATFORM = 'NORTHLIGHT';
const TAGLINE = 'LEARN BY DOING';

function formatDate(date: Date): string {
  // UTC keeps the printed day the same wherever the server happens to run.
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function verifyLine(code: string): string {
  const base = env.certificateVerifyUrl.replace(/\/+$/, '');
  return base
    ? `Verify this certificate at ${base}/${code}`
    : 'This certificate can be verified with the code above.';
}

function draw(doc: PDFKit.PDFDocument, facts: CertificatePdfFacts): void {
  const width = doc.page.width;
  const height = doc.page.height;
  const center = width / 2;

  // A hairline frame, so the page has an edge without decoration.
  doc
    .lineWidth(1)
    .strokeColor(HAIRLINE)
    .rect(24, 24, width - 48, height - 48)
    .stroke();

  doc.font(FONTS.bold).fontSize(12.5).fillColor(ACCENT);
  doc.text(PLATFORM, 0, 54, {
    width,
    align: 'center',
    characterSpacing: 3.6,
  });

  doc.font(FONTS.regular).fontSize(7.5).fillColor(MUTED);
  doc.text(TAGLINE, 0, 74, {
    width,
    align: 'center',
    characterSpacing: 2.4,
  });

  doc
    .lineWidth(2)
    .strokeColor(ACCENT)
    .moveTo(center - 32, 94)
    .lineTo(center + 32, 94)
    .stroke();

  doc.font(FONTS.regular).fontSize(30).fillColor(INK);
  doc.text('Certificate of completion', 0, 132, { width, align: 'center' });

  doc.font(FONTS.regular).fontSize(10).fillColor(MUTED);
  doc.text('This is to certify that', 0, 192, {
    width,
    align: 'center',
    characterSpacing: 1.2,
  });

  // The name is the one element allowed to shrink, so a long one still fits.
  let nameSize = 42;
  doc.font(FONTS.bold);
  while (nameSize > 24 && doc.fontSize(nameSize).widthOfString(facts.studentName) > 600) {
    nameSize -= 1;
  }
  doc.fontSize(nameSize).fillColor(INK);
  doc.text(facts.studentName, 0, 216, { width, align: 'center' });

  doc.font(FONTS.regular).fontSize(10.5).fillColor(MUTED);
  doc.text('has successfully completed the course', 0, 286, {
    width,
    align: 'center',
    characterSpacing: 0.6,
  });

  let titleSize = 20;
  doc.font(FONTS.italic);
  while (titleSize > 13 && doc.fontSize(titleSize).widthOfString(facts.courseTitle) > 600) {
    titleSize -= 1;
  }
  doc.fontSize(titleSize).fillColor(INK);
  doc.text(facts.courseTitle, 0, 310, { width, align: 'center' });

  doc
    .lineWidth(1)
    .strokeColor(HAIRLINE)
    .moveTo(120, 372)
    .lineTo(width - 120, 372)
    .stroke();

  const columns = [
    { label: 'ISSUED', value: formatDate(facts.issuedAt), cx: center - 150 },
    { label: 'INSTRUCTOR', value: facts.instructorName, cx: center + 150 },
  ];

  for (const column of columns) {
    doc.font(FONTS.regular).fontSize(7.5).fillColor(MUTED);
    doc.text(column.label, column.cx - 130, 396, {
      width: 260,
      align: 'center',
      characterSpacing: 1.6,
    });

    let valueSize = 12.5;
    doc.font(FONTS.bold);
    while (valueSize > 9 && doc.fontSize(valueSize).widthOfString(column.value) > 240) {
      valueSize -= 1;
    }
    doc.fontSize(valueSize).fillColor(INK);
    doc.text(column.value, column.cx - 130, 412, { width: 260, align: 'center' });
  }

  doc.font(FONTS.regular).fontSize(7.5).fillColor(MUTED);
  doc.text('CERTIFICATE CODE', 0, 480, {
    width,
    align: 'center',
    characterSpacing: 1.6,
  });

  doc.font(FONTS.bold).fontSize(12).fillColor(ACCENT);
  doc.text(facts.code, 0, 494, {
    width,
    align: 'center',
    characterSpacing: 2.2,
  });

  doc.font(FONTS.regular).fontSize(8.5).fillColor(MUTED);
  doc.text(verifyLine(facts.code), 0, 518, { width, align: 'center' });
}

/** One A4 landscape page as a Buffer, ready to stream or attach to a response. */
export async function renderCertificatePdf(facts: CertificatePdfFacts): Promise<Buffer> {
  // pdfkit pulls in fontkit, which ships as ESM only. Loading it here instead of
  // at module scope keeps a Node runtime that cannot require it from taking the
  // whole API down: only the PDF route fails, not every request.
  const { default: PDFDocument } = await import('pdfkit');
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      info: {
        Title: `Certificate of completion: ${facts.courseTitle}`,
        Author: 'Northlight',
        Subject: `Certificate ${facts.code} for ${facts.studentName}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      draw(doc, facts);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
