// Extracts transactions from a bank-statement PDF entirely in the browser using pdf.js.
// pdf.js runs in its own Web Worker, and the file bytes never leave this device.
// pdf.js is loaded lazily (dynamic import) so it costs nothing until a PDF is actually opened.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// Leading date: 05/06/2026, 05-06-26, 05 Jun 2026, 05-Jun-2026, or 2026-06-05.
const DATE_RE = /^(?:(\d{1,2})[/\-. ](\d{1,2}|[A-Za-z]{3})[/\-. ](\d{2}|\d{4})|(\d{4})-(\d{2})-(\d{2}))\b/;
// Money: 1,23,456.00 or 456.00, optionally followed by Cr/Dr.
const AMT_RE = /\d[\d,]*\.\d{2}(?:\s?(?:Cr|Dr|CR|DR))?\b/g;
const CREDIT_HINT = /\bCR\b|CREDIT|SALARY|INTEREST|REFUND|REVERSAL/i;

const pad = (n) => String(n).padStart(2, '0');

function toIso(m) {
  if (m[4]) return `${m[4]}-${m[5]}-${m[6]}`;
  const day = Number(m[1]);
  const month = /\d/.test(m[2]) ? Number(m[2]) : MONTHS[m[2].toLowerCase()];
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  if (!month || month > 12 || day > 31) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

const parseAmount = (s) => Number(s.replace(/[^\d.]/g, ''));

let pdfjsPromise;
async function loadPdfjs() {
  pdfjsPromise ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  });
  return pdfjsPromise;
}

// Group positioned text items into visual lines (same y within a tolerance), left to right.
function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5];
    const x = it.transform[4];
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) rows.push((row = { y, parts: [] }));
    row.parts.push({ x, str: it.str.trim() });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim());
}

export function linesToTransactions(lines) {
  const rows = [];
  const other = [];
  let prevBalance = null;
  let last = null;

  for (const line of lines) {
    if (/OPENING BALANCE/i.test(line)) {
      const amt = line.match(AMT_RE);
      if (amt) prevBalance = parseAmount(amt.at(-1));
      continue;
    }
    const m = DATE_RE.exec(line);
    const iso = m && toIso(m);
    if (!iso) {
      // Continuation of a wrapped description, or header/footer text (kept for the PII scan only).
      const isHeader = /\b(date|narration|description|particulars)\b.*\bbalance\b/i.test(line);
      if (isHeader) last = null; // a repeated table header means a new page; stop appending
      if (last && line.length < 60 && !/\d[\d,]*\.\d{2}/.test(line) && !/page \d|closing balance|total/i.test(line)) last.desc += ` ${line}`;
      else other.push(line);
      continue;
    }
    let rest = line.slice(m[0].length).trim();
    const valueDate = DATE_RE.exec(rest); // some banks print a second "value date" column
    if (valueDate && toIso(valueDate)) rest = rest.slice(valueDate[0].length).trim();

    const amounts = [...rest.matchAll(AMT_RE)];
    if (!amounts.length) { other.push(line); continue; }
    const desc = rest.slice(0, amounts[0].index).trim();
    const nums = amounts.map((a) => parseAmount(a[0]));
    const balance = nums.length >= 2 ? nums.at(-1) : null;
    const amount = nums.length >= 2 ? nums.at(-2) : nums[0];

    // Direction: from the running balance when we have one, otherwise from markers/keywords.
    let isCredit;
    if (balance != null && prevBalance != null) isCredit = balance > prevBalance;
    else if (/Cr\b/i.test(amounts.at(-2)?.[0] ?? '')) isCredit = true;
    else if (/Dr\b/i.test(amounts.at(-2)?.[0] ?? '')) isCredit = false;
    else isCredit = CREDIT_HINT.test(desc);
    if (balance != null) prevBalance = balance;

    last = { date: iso, desc, debit: isCredit ? 0 : amount, credit: isCredit ? amount : 0 };
    rows.push(last);
  }
  return { rows, otherText: other.join('\n') };
}

export async function extractPdfStatement(buffer, password) {
  const pdfjs = await loadPdfjs();
  let doc;
  try {
    // isEvalSupported:false closes the font-eval code path; the file is untrusted input.
    doc = await pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)), password, isEvalSupported: false }).promise;
  } catch (e) {
    if (e?.name === 'PasswordException') {
      const err = new Error(password ? 'Incorrect password, try again.' : 'This PDF is password-protected.');
      err.needsPassword = true;
      throw err;
    }
    throw new Error(`Could not read PDF: ${e?.message ?? e}`);
  }

  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    lines.push(...itemsToLines(content.items));
  }
  const pages = doc.numPages;
  await doc.destroy();

  if (!lines.length) throw new Error('No text found. This looks like a scanned PDF; OCR support is coming.');
  const { rows, otherText } = linesToTransactions(lines);
  if (!rows.length) throw new Error('No transactions recognised in this PDF.');
  return { rows, otherText, pages };
}
