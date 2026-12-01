// Unit tests for the PDF statement parser and PII patterns. No browser needed: `npm test`.
// The layouts are synthetic reproductions of real bank formats (no real data).
import { parsePageRows } from '../client/src/privacy/pdfStatement.js';
import { scanText } from '../client/src/privacy/classifier.js';

const results = [];
const check = (ok, msg) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };

// Build a row the way itemsToRows does: parts with x and centre, joined text.
const row = (y, ...parts) => {
  const ps = parts.map(([x, str, w = str.length * 4]) => ({ x, cx: x + w / 2, str }));
  return { y, parts: ps, text: ps.map((p) => p.str).join(' ') };
};
const header = (y) => row(y, [60, 'Transaction'], [399, 'Withdrawal', 48], [474, 'Deposit', 30], [532, 'Balance', 32]);

// Layout A: serial number + DD.MM.YYYY, narration wrapped over several lines that start half a line
// ABOVE the amount row and continue below it, separate Withdrawal/Deposit/Balance columns, page footer.
const pageA = [
  row(752, ...header(752).parts.map((p) => [p.x, p.str, (p.cx - p.x) * 2])),
  row(742, [74, 'Date'], [396, 'Amount (INR)'], [462, 'Amount (INR)'], [538, '(INR)']),
  row(727, [192, 'ACME STORES']),
  row(722, [30, '1'], [61, '02.06.2026'], [427, '250.00', 26], [540, '9750.00', 30]),
  row(717, [192, 'UPI/ACME STORES/acme.pay@okaxis/UPI']),
  row(707, [192, 'DR/612345678901/REF9X']),
  row(687, [192, 'EMPLOYER']),
  row(682, [30, '2'], [61, '05.06.2026'], [485, '50000.00', 34], [540, '59750.00', 30]),
  row(677, [192, 'NEFT/SALARY JUNE/ACME TECH']),
  row(667, [192, 'PVT LTD']),
  row(600, [192, 'www.examplebank.in Toll free 1800-123-4567']), // footer, far below: not narration
  row(590, [192, 'This is a computer generated statement']),
];
const a = parsePageRows([pageA], 1);
check(a.method === 'columns', 'layout A uses the column-aware parser');
check(a.rows.length === 2, `layout A: 2 transactions (got ${a.rows.length})`);
check(a.rows[0]?.debit === 250 && a.rows[0]?.credit === 0, 'serial-number row: debit taken from the Withdrawal column');
check(a.rows[1]?.credit === 50000 && a.rows[1]?.debit === 0, 'credit taken from the Deposit column');
check(a.rows[0]?.desc.startsWith('ACME STORES UPI/'), 'narration line above the amount row is joined first');
check(/SALARY JUNE\/ACME TECH PVT LTD/.test(a.rows[1]?.desc ?? ''), 'multi-line narration joined in order');
check(!/Toll free|computer generated/.test(a.rows.map((r) => r.desc).join(' ')), 'page footer is not glued onto the last narration');
check(a.reconciled?.matched === 2, 'both rows reconcile with the running balance');

// Layout B: classic single-line rows (date first, narration on the same line), opening balance.
const pageB = [
  header(800),
  row(780, [110, 'Opening Balance'], [540, '1,000.00', 30]),
  row(760, [40, '01/07/2026'], [110, 'SALARY NEFT ACME'], [470, '40,000.00', 40], [540, '41,000.00', 40]),
  row(746, [40, '03/07/2026'], [110, 'LOAN EMI KAVERI BANK'], [400, '9,800.00', 35], [540, '31,200.00', 40]),
];
const b = parsePageRows([pageB], 1);
check(b.rows.length === 2 && b.rows[0].credit === 40000 && b.rows[1].debit === 9800, 'layout B: single-line rows with Indian number formatting');

// PII patterns
const types = (s) => scanText(s).map((d) => d.type);
check(types('4918 7230 5618').includes('AADHAAR'), 'grouped Aadhaar is detected');
check(types('Aadhaar 491872305618').includes('AADHAAR'), 'ungrouped Aadhaar with context is detected');
check(!types('UPI/491872305618/x').includes('AADHAAR'), 'a 12-digit UPI reference is NOT mistaken for Aadhaar');
check(types('UPI/491872305618/x').includes('TXN_REF'), 'a 12-digit UPI reference is labelled TXN_REF');
check(types('pay to ravi.k@okhdfcbank').includes('UPI_ID'), 'UPI IDs are detected');

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
