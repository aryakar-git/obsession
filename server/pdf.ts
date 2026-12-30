import PDFDocument from 'pdfkit';
import type { DailyNote } from './db.js';

function prettyDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/** Strips inline Markdown syntax for clean PDF text. */
function cleanInline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Renders a daily note as a print-friendly, themed PDF (vermilion headings, gold rules).
 * Returns the finished PDF as a Buffer.
 */
export function buildNotePdf(note: DailyNote): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 56, bottom: 64, left: 56, right: 56 },
        bufferPages: true,
        info: { Title: `Daily Vision — ${note.date}`, Author: 'Obsession' },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width;
      const left = 56;
      const contentWidth = pageWidth - 56 * 2;
      const bottomLimit = () => doc.page.height - 72;

      // --- Top banner (first page) ---
      doc.rect(0, 0, pageWidth, 106).fill('#260A06');
      doc.rect(0, 102, pageWidth, 4).fill('#FFD700');
      doc.fillColor('#FFD700').font('Times-Bold').fontSize(24).text('Obsession', left, 30, { width: contentWidth });
      const sourceLabel = note.source === 'ai' ? 'AI note' : note.source === 'template' ? 'Template note' : 'Saved note';
      doc
        .fillColor('#FFE066')
        .font('Helvetica')
        .fontSize(10)
        .text(`Daily note  ·  ${prettyDate(note.date)}  ·  ${sourceLabel}`, left, 68, { width: contentWidth });
      doc.x = left;
      doc.y = 132;

      const newPage = () => {
        doc.addPage();
        // Slim running header on following pages.
        doc.rect(0, 0, pageWidth, 34).fill('#260A06');
        doc.rect(0, 34, pageWidth, 2).fill('#FFD700');
        doc.fillColor('#FFE066').font('Helvetica').fontSize(8.5).text('Obsession  ·  Daily Vision', left, 12, {
          width: contentWidth,
        });
        doc.x = left;
        doc.y = 58;
      };

      const ensureSpace = (needed: number) => {
        if (doc.y + needed > bottomLimit()) newPage();
      };

      const lines = note.content.replace(/\r\n/g, '\n').split('\n');

      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        const trimmed = line.trim();

        if (trimmed === '') {
          doc.moveDown(0.45);
          dockY(doc);
          continue;
        }

        if (trimmed === '---' || trimmed === '***') {
          ensureSpace(14);
          doc.moveTo(left, doc.y + 2).lineTo(left + contentWidth, doc.y + 2).lineWidth(0.8).stroke('#FFD700');
          doc.moveDown(0.7);
          continue;
        }

        const h1 = trimmed.match(/^#\s+(.*)$/);
        if (h1) {
          ensureSpace(34);
          doc.fillColor('#9E1B08').font('Times-Bold').fontSize(20).text(cleanInline(h1[1]), left, doc.y, {
            width: contentWidth,
            lineGap: 1,
          });
          doc.moveDown(0.15);
          doc.moveTo(left, doc.y + 1).lineTo(left + 52, doc.y + 1).lineWidth(2.2).stroke('#FFD700');
          doc.moveDown(0.55);
          continue;
        }

        const h2 = trimmed.match(/^##\s+(.*)$/);
        if (h2) {
          ensureSpace(34);
          doc.moveDown(0.25);
          doc.fillColor('#9E1B08').font('Times-Bold').fontSize(13.5).text(cleanInline(h2[1]), left, doc.y, {
            width: contentWidth,
          });
          doc.moveDown(0.12);
          doc.moveTo(left, doc.y).lineTo(left + contentWidth, doc.y).lineWidth(0.8).stroke('#E8C54A');
          doc.moveDown(0.4);
          continue;
        }

        const h3 = trimmed.match(/^###\s+(.*)$/);
        if (h3) {
          ensureSpace(24);
          doc.fillColor('#260A06').font('Times-Bold').fontSize(11.5).text(cleanInline(h3[1]), left, doc.y, {
            width: contentWidth,
          });
          doc.moveDown(0.2);
          continue;
        }

        const checkbox = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/);
        if (checkbox) {
          const checked = checkbox[1].toLowerCase() === 'x';
          const text = cleanInline(checkbox[2]);
          doc.font('Helvetica').fontSize(10.5);
          const textHeight = doc.heightOfString(text, { width: contentWidth - 20, lineGap: 2 });
          ensureSpace(Math.max(16, textHeight + 6));
          const y = doc.y;
          // Checkbox
          doc.roundedRect(left + 1, y + 1.6, 9, 9, 2).lineWidth(0.9);
          if (checked) {
            doc.fillAndStroke('#C53310', '#C53310');
            doc.moveTo(left + 3, y + 6).lineTo(left + 5, y + 8.3).lineTo(left + 8.4, y + 3.8).lineWidth(1.1).stroke('#FFF3C4');
          } else {
            doc.stroke('#B8860B');
          }
          doc.fillColor(checked ? '#6E5C4C' : '#24130E').font('Helvetica').fontSize(10.5);
          doc.text(text, left + 20, y, { width: contentWidth - 20, lineGap: 2 });
          doc.x = left;
          doc.moveDown(0.28);
          continue;
        }

        const bullet = trimmed.match(/^[-*+]\s+(.*)$/);
        if (bullet) {
          const text = cleanInline(bullet[1]);
          doc.font('Helvetica').fontSize(10.5);
          const textHeight = doc.heightOfString(text, { width: contentWidth - 18, lineGap: 2 });
          ensureSpace(Math.max(15, textHeight + 5));
          const y = doc.y;
          doc.circle(left + 5, y + 6.2, 2).fill('#C53310');
          doc.fillColor('#24130E').font('Helvetica').fontSize(10.5).text(text, left + 18, y, {
            width: contentWidth - 18,
            lineGap: 2,
          });
          doc.x = left;
          doc.moveDown(0.28);
          continue;
        }

        const numbered = trimmed.match(/^(\d+)[.)]\s+(.*)$/);
        if (numbered) {
          const text = cleanInline(numbered[2]);
          doc.font('Helvetica').fontSize(10.5);
          const textHeight = doc.heightOfString(text, { width: contentWidth - 24, lineGap: 2 });
          ensureSpace(Math.max(15, textHeight + 5));
          const y = doc.y;
          doc.fillColor('#9E1B08').font('Times-Bold').fontSize(11).text(`${numbered[1]}.`, left + 1, y - 0.5, {
            width: 18,
          });
          doc.fillColor('#24130E').font('Helvetica').fontSize(10.5).text(text, left + 24, y, {
            width: contentWidth - 24,
            lineGap: 2,
          });
          doc.x = left;
          doc.moveDown(0.3);
          continue;
        }

        const quote = trimmed.match(/^>\s?(.*)$/);
        if (quote) {
          const text = cleanInline(quote[1]);
          doc.font('Helvetica-Oblique').fontSize(11.5);
          const textHeight = doc.heightOfString(text, { width: contentWidth - 22, lineGap: 2 });
          ensureSpace(Math.max(22, textHeight + 10));
          const y = doc.y;
          doc.rect(left, y, 3, textHeight + 2).fill('#FFD700');
          doc.fillColor('#9E1B08').font('Helvetica-Oblique').fontSize(11.5).text(text, left + 14, y, {
            width: contentWidth - 22,
            lineGap: 2,
          });
          doc.x = left;
          doc.moveDown(0.4);
          continue;
        }

        // Regular paragraph
        const text = cleanInline(trimmed);
        doc.font('Helvetica').fontSize(10.5);
        const textHeight = doc.heightOfString(text, { width: contentWidth, lineGap: 2.5 });
        ensureSpace(Math.max(16, textHeight + 4));
        doc.fillColor('#24130E').font('Helvetica').fontSize(10.5).text(text, left, doc.y, {
          width: contentWidth,
          lineGap: 2.5,
        });
        doc.x = left;
        doc.moveDown(0.35);
      }

      // --- Footers with page numbers ---
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i += 1) {
        doc.switchToPage(range.start + i);
        const savedBottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0; // allow text inside the footer margin
        doc
          .fillColor('#9A8162')
          .font('Helvetica')
          .fontSize(8.5)
          .text(`Obsession  ·  ${note.date}`, left, doc.page.height - 38, {
            width: contentWidth / 2,
            align: 'left',
            lineBreak: false,
          });
        doc.text(`Page ${i + 1} of ${range.count}`, left + contentWidth / 2, doc.page.height - 38, {
          width: contentWidth / 2,
          align: 'right',
          lineBreak: false,
        });
        doc.page.margins.bottom = savedBottom;
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

// Keeps doc.x at the left margin and guards against tiny vertical drift after moveDown calls.
function dockY(doc: PDFKit.PDFDocument): void {
  doc.x = 56;
}
