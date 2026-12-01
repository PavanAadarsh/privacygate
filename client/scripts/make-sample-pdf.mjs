// Builds a realistic (fictional) bank-statement PDF from public/samples/statement.csv for demos.
// Run: npm run sample:pdf -w client
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const csvPath = new URL('../public/samples/statement.csv', import.meta.url);
const outPath = new URL('../public/samples/statement.pdf', import.meta.url);

const [, ...lines] = readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
const txns = lines.map((l) => {
  const [date, desc, debit, credit, balance] = l.split(',');
  return { date, desc, debit: Number(debit) || 0, credit: Number(credit) || 0, balance: Number(balance) };
});
const opening = txns[0].balance - txns[0].credit + txns[0].debit;

const money = (n) => (n ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const ddmmyyyy = (iso) => iso.split('-').reverse().join('/');

const doc = await PDFDocument.create();
doc.setTitle('Statement of Account');
const font = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const grey = rgb(0.35, 0.35, 0.35);

const COLS = { date: 40, desc: 110, debit: 400, credit: 470, balance: 540 };
const right = (page, text, x, y, f = font) => page.drawText(text, { x: x - f.widthOfTextAtSize(text, 8.5), y, size: 8.5, font: f });

let page;
let y;
let pageNo = 0;
const newPage = () => {
  page = doc.addPage([595, 842]);
  pageNo++;
  y = 800;
  if (pageNo === 1) {
    page.drawText('KAVERI BANK', { x: 40, y, size: 16, font: bold });
    page.drawText('Statement of Account', { x: 40, y: (y -= 18), size: 10, font, color: grey });
    const info = [
      'Account Holder: ANANYA RAO',
      'Address: Flat 302, Lake View Apartments, Madhapur, Hyderabad 500081',
      'Account No: 50100987654321    IFSC: KAVB0001234',
      'Registered Mobile: 9876543210    Email: ananya.rao@example.com',
      'Statement Period: 01/06/2026 to 30/11/2026',
    ];
    y -= 10;
    for (const line of info) page.drawText(line, { x: 40, y: (y -= 13), size: 8.5, font });
    y -= 22;
    page.drawText('Opening Balance', { x: COLS.desc, y, size: 8.5, font: bold });
    right(page, money(opening), COLS.balance, y, bold);
    y -= 18;
  }
  page.drawText('Date', { x: COLS.date, y, size: 8.5, font: bold });
  page.drawText('Narration', { x: COLS.desc, y, size: 8.5, font: bold });
  right(page, 'Withdrawal', COLS.debit, y, bold);
  right(page, 'Deposit', COLS.credit, y, bold);
  right(page, 'Balance', COLS.balance, y, bold);
  page.drawLine({ start: { x: 40, y: y - 4 }, end: { x: 555, y: y - 4 }, thickness: 0.5, color: grey });
  y -= 18;
};

newPage();
for (const t of txns) {
  if (y < 60) newPage();
  page.drawText(ddmmyyyy(t.date), { x: COLS.date, y, size: 8.5, font });
  page.drawText(t.desc, { x: COLS.desc, y, size: 8.5, font });
  right(page, money(t.debit), COLS.debit, y);
  right(page, money(t.credit), COLS.credit, y);
  right(page, money(t.balance), COLS.balance, y);
  y -= 14;
}
y -= 8;
page.drawText('Closing Balance', { x: COLS.desc, y, size: 8.5, font: bold });
right(page, money(txns.at(-1).balance), COLS.balance, y, bold);

doc.getPages().forEach((p, i) =>
  p.drawText(`Page ${i + 1} of ${pageNo}  ·  Fictional statement for demo purposes`, { x: 40, y: 30, size: 7.5, font, color: grey })
);

writeFileSync(outPath, await doc.save());
console.log(`Wrote ${outPath.pathname} (${txns.length} transactions, ${pageNo} pages)`);
