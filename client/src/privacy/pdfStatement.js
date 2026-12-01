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
// Group positioned text items into visual rows (same y within a tolerance), keeping each fragment's x.
function itemsToRows(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5];
    const x = it.transform[4];
    const w = it.width ?? 0;
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) rows.push((row = { y, parts: [] }));
    row.parts.push({ x, cx: x + w / 2, str: it.str.trim() });
  }
  for (const r of rows) {
    r.parts.sort((a, b) => a.x - b.x);
    r.text = r.parts.map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim();
  }
  return rows.sort((a, b) => b.y - a.y);
}

// ---------- layout-aware parser (statements with Withdrawal / Deposit / Balance columns) ----------
// Handles serial-number columns, multi-line narrations above/below the amount row, and takes each
// amount's direction from the column it sits in rather than guessing.

const LEAD_SERIAL = /^\d{1,6}\s+(?=\d{1,2}[/\-. ](?:\d{1,2}|[A-Za-z]{3})[/\-. ]\d{2,4})/;
const MONEY_PART = /^\d[\d,]*\.\d{2}(?:\s?(?:Cr|Dr|CR|DR))?$/;
const HEADER_WORDS = /withdrawal|deposit|debit|credit|balance|narration|particulars|transaction details|value date|\(inr\)|s\.?\s?no\b/gi;

function findColumns(pages) {
  for (const rows of pages) {
    for (const r of rows) {
      const find = (re) => r.parts.find((p) => re.test(p.str));
      const debit = find(/withdrawal|debit|\bdr\b/i);
      const credit = find(/deposit|credit|\bcr\b/i);
      const balance = find(/balance/i);
      if (debit && credit && balance && new Set([debit, credit, balance]).size === 3) {
        return { debit: debit.cx, credit: credit.cx, balance: balance.cx };
      }
    }
  }
  return null;
}

function anchorOf(row) {
  const text = row.text.replace(LEAD_SERIAL, '');
  const m = DATE_RE.exec(text);
  const iso = m && toIso(m);
  if (!iso) return null;
  const money = row.parts.filter((p) => MONEY_PART.test(p.str));
  if (!money.length) return null;
  let rest = text.slice(m[0].length).trim();
  const valueDate = DATE_RE.exec(rest);
  if (valueDate && toIso(valueDate)) rest = rest.slice(valueDate[0].length).trim();
  for (const p of money) rest = rest.replace(p.str, ' ');
  rest = rest.replace(/\s+/g, ' ').trim();
  return { y: row.y, date: iso, money, desc: rest ? [{ y: row.y, text: rest }] : [] };
}

export function layoutToTransactions(pages, cols) {
  const rows = [];
  const other = [];
  const nearestCol = (cx) => ['debit', 'credit', 'balance'].reduce((best, k) => (Math.abs(cx - cols[k]) < Math.abs(cx - cols[best]) ? k : best), 'debit');

  for (const pageRows of pages) {
    const anchors = [];
    const loose = [];
    for (const r of pageRows) {
      const a = anchorOf(r);
      if (a) anchors.push(a);
      else loose.push(r);
    }
    // Typical line spacing on this page, so a narration line may sit a little above its amount row.
    const gaps = loose.slice(1).map((r, i) => loose[i].y - r.y).filter((g) => g > 1).sort((a, b) => a - b);
    const lineGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 10;
    const tol = 0.6 * lineGap;

    for (const r of loose) {
      const headerish = (r.text.match(HEADER_WORDS) ?? []).length >= 2 || /^page\s*\d|^\d+$|^\d+\s*of\s*\d+$/i.test(r.text);
      // A narration starts at its amount row and flows downward: the owner is the nearest anchor at or above.
      const owner = anchors.filter((a) => a.y >= r.y - tol).sort((a, b) => a.y - b.y)[0];
      // Narration lines are contiguous; a bigger jump (page footer, disclaimer) ends the narration.
      const contiguous = owner && (owner.lastY ?? owner.y) - r.y <= 1.6 * lineGap;
      if (contiguous && !headerish && !/\d[\d,]*\.\d{2}/.test(r.text)) {
        owner.desc.push({ y: r.y, text: r.text });
        owner.lastY = Math.min(owner.lastY ?? owner.y, r.y);
      } else other.push(r.text);
    }

    for (const a of anchors) {
      let debit = 0;
      let credit = 0;
      let balance = null;
      for (const p of a.money) {
        const v = parseAmount(p.str);
        const col = nearestCol(p.cx);
        if (col === 'debit') debit += v;
        else if (col === 'credit') credit += v;
        else balance = v;
      }
      if (!debit && !credit) continue;
      const desc = a.desc.sort((x, y) => y.y - x.y).map((d) => d.text).join(' ');
      rows.push({ date: a.date, desc, debit, credit, balance });
    }
  }
  return { rows, otherText: other.join('\n') };
}

// Self-check: how many rows agree with the printed running balance (either chronological order).
export function reconcile(rows) {
  const withBal = rows.filter((r) => r.balance != null);
  if (withBal.length < 2) return null;
  let fwd = 0;
  let rev = 0;
  for (let i = 1; i < withBal.length; i++) {
    const [p, c] = [withBal[i - 1], withBal[i]];
    if (Math.abs(c.balance - p.balance - (c.credit - c.debit)) < 0.011) fwd++;
    if (Math.abs(p.balance - c.balance - (p.credit - p.debit)) < 0.011) rev++;
  }
  return { matched: Math.max(fwd, rev) + 1, total: withBal.length };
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

  const pageRows = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    pageRows.push(itemsToRows(content.items));
  }
  const pages = doc.numPages;
  await doc.destroy();
  return parsePageRows(pageRows, pages);
}

// Prefer the layout-aware parser when the statement has Withdrawal/Deposit/Balance columns;
// otherwise read it line by line.
export function parsePageRows(pageRows, pages) {
  if (!pageRows.some((r) => r.length)) throw new Error('No text found. This looks like a scanned PDF; OCR support is coming.');
  const cols = findColumns(pageRows);
  let parsed = cols ? layoutToTransactions(pageRows, cols) : null;
  let method = 'columns';
  if (!parsed?.rows.length) {
    parsed = linesToTransactions(pageRows.flat().map((r) => r.text));
    method = 'lines';
  }
  if (!parsed.rows.length) throw new Error('No transactions recognised in this PDF.');
  return { ...parsed, pages, method, reconciled: reconcile(parsed.rows) };
}

export { itemsToRows };
