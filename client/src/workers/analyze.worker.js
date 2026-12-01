// Runs off the main thread: parses the bank statement and computes financial features.
// The raw statement only exists inside this worker and the page's memory; it is never sent anywhere.

import { scanText } from '../privacy/classifier.js';

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = lines.shift().split(',').map((h) => h.trim().toLowerCase());
  const idx = (name) => header.indexOf(name);
  const [iDate, iDesc, iDebit, iCredit] = ['date', 'description', 'debit', 'credit'].map(idx);
  if ([iDate, iDesc, iDebit, iCredit].some((i) => i < 0)) {
    throw new Error('Expected columns: date, description, debit, credit');
  }
  return lines.filter(Boolean).map((line) => {
    const cols = line.split(',');
    return {
      date: cols[iDate].trim(),
      desc: cols[iDesc].trim(),
      debit: Number(cols[iDebit]) || 0,
      credit: Number(cols[iCredit]) || 0,
    };
  });
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const stdev = (xs) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)));

// Accepts either raw CSV text or rows already extracted from a PDF.
// `extraText` is non-transaction text (e.g. a PDF header) scanned for PII only.
function analyze({ text, rows: given, extraText }) {
  const t0 = performance.now();
  const rows = given ?? parseCsv(text);
  if (!rows.length) throw new Error('No transactions found');
  const months = {};
  for (const r of rows) {
    const m = r.date.slice(0, 7);
    const day = Number(r.date.slice(8, 10));
    months[m] ??= { salary: 0, emi: 0, credits: 0, debits: 0, maxCredit: 0, firstDay: 31, lastDay: 1 };
    const mo = months[m];
    mo.firstDay = Math.min(mo.firstDay, day);
    mo.lastDay = Math.max(mo.lastDay, day);
    mo.credits += r.credit;
    mo.debits += r.debit;
    mo.maxCredit = Math.max(mo.maxCredit, r.credit);
    if (r.credit && /SALARY|SALARIES|PAYROLL|SAL CR|\bSAL\b|WAGES|STIPEND/i.test(r.desc)) mo.salary += r.credit;
    if (r.debit && /EMI|LOAN/i.test(r.desc)) mo.emi += r.debit; // not NACH: SIPs and insurance use it too
  }
  // A "last 6 months" download usually spans 7 calendar months, with partial first and last months
  // that would drag averages down. Exclude a partial edge month when enough full months remain.
  const keys = Object.keys(months).sort();
  const daysIn = (k) => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0).getDate();
  const trimmed = [];
  if (keys.length >= 3) {
    if (months[keys[0]].firstDay > 5) trimmed.push(keys[0]);
    const last = keys.at(-1);
    if (months[last].lastDay < daysIn(last) - 5) trimmed.push(last);
  }
  const list = keys.filter((k) => !trimmed.includes(k)).map((k) => months[k]);
  let salaries = list.map((m) => m.salary).filter((s) => s > 0);
  let incomeSource = 'salary-labelled credits';
  // Many banks don't write "SALARY" (e.g. "NEFT CR-ACME TECH"). Fall back to each month's
  // largest credit, which for a salaried account is almost always the pay credit.
  if (!salaries.length) {
    salaries = list.map((m) => m.maxCredit).filter((s) => s > 0);
    incomeSource = 'largest monthly credit (no salary label found)';
  }
  if (!salaries.length) throw new Error('No income credits found in this statement.');
  const monthlyIncome = Math.round(mean(salaries));
  const cv = salaries.length > 1 ? stdev(salaries) / mean(salaries) : 1;
  const stability = cv < 0.05 ? 'A' : cv < 0.15 ? 'B' : cv < 0.3 ? 'C' : 'D';
  const statementEmi = Math.round(mean(list.map((m) => m.emi)));
  const totalCredits = list.reduce((a, m) => a + m.credits, 0);
  const totalDebits = list.reduce((a, m) => a + m.debits, 0);
  const savingsRate = totalCredits ? Math.max(0, (totalCredits - totalDebits) / totalCredits) : 0;
  const bounces = rows.filter((r) => /BOUNCE|INSUFF|RETURN/i.test(r.desc)).length;

  // PII hiding inside the statement text: counted here, never transmitted.
  const pii = {};
  for (const r of rows) for (const d of scanText(r.desc)) pii[d.type] = (pii[d.type] ?? 0) + 1;
  for (const d of scanText(extraText)) pii[d.type] = (pii[d.type] ?? 0) + 1;

  return {
    rowsParsed: rows.length,
    monthsCovered: keys.length,
    monthsUsed: list.length,
    monthsTrimmed: trimmed.length,
    monthlyIncome,
    incomeSource,
    incomeCv: Number(cv.toFixed(3)),
    stability,
    statementEmi,
    savingsRate: Number(savingsRate.toFixed(3)),
    bounces,
    pii,
    ms: Math.round(performance.now() - t0),
  };
}

self.onmessage = (e) => {
  try {
    self.postMessage({ ok: true, features: analyze(e.data) });
  } catch (err) {
    self.postMessage({ ok: false, error: err.message });
  }
};
