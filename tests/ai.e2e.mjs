// End-to-end test of on-device AI PII detection in real Chrome (needs a production server running).
// Usage: npm run build && npm start   (then)   npm run test:e2e
import { chromium } from 'playwright-core';

const URL = process.env.APP_URL ?? 'http://localhost:4000';
const results = [];
const log = (ok, msg) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const browser = await chromium.launch({ channel: process.env.BROWSER ?? 'chrome', headless: true });
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
const thirdParty = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('request', (r) => { if (!r.url().startsWith(URL)) thirdParty.push(r.url()); });
// Only present once real results are shown (the menu also says "Your offers", so match the results line).
const OFFERS = /eligible · ranked on this device/;
const has = (text, timeout = 8000) => page.getByText(text).first().waitFor({ timeout }).then(() => true, () => false);

await fetch(`${URL}/api/server-view`, { method: 'DELETE' });
await page.goto(URL);
await page.getByRole('button', { name: 'Load sample' }).click();

const t0 = Date.now();
log(await has('AI detector on-device', 60000), `AI model loaded in the browser (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
log(await has(/PERSON “ananya rao”/), 'detects the applicant name');
log(await has(/PERSON “ramesh rao”/), 'detects a third person named in free text');
log(await has(/(ORGANIZATION|LOCATION) “apollo hospital”/), 'detects the hospital named in free text');
log(await has(/LOCATION “hyderabad”/), 'detects a location in free text');
log(await has('health information'), 'flags health information (special-category data)');

await page.getByRole('button', { name: 'Sample PDF' }).click();
await has('AVG MONTHLY SALARY');
await page.getByRole('button', { name: /Check eligibility privately/ }).click();
log(await has(OFFERS), 'eligibility check still works');
const ledger = await page.locator('section', { hasText: 'Privacy Ledger' }).innerText();
const pick = (label) => ledger.split('\n').map((s) => s.trim()).find((_, i, a) => a[i - 1]?.toUpperCase() === label);
console.log(`      measured: traditional ${pick('TRADITIONAL APP WOULD SEND')} · sent ${pick('PRIVACYGATE SENT')} · reduction ${pick('DATA REDUCTION')} · raw PII ${pick('RAW PII TRANSMITTED')}`);
const firstPayload = (await (await fetch(`${URL}/api/server-view`)).json()).rows[0]?.payload ?? {};
console.log(`      payload fields: ${Object.keys(firstPayload).length} → ${Object.keys(firstPayload).join(', ')}`);

const sv = await (await fetch(`${URL}/api/server-view`)).json();
const row = sv.rows[0]?.payload ?? {};
log(row.purposeCategory === 'medical', `server got only the purpose category ("${row.purposeCategory}")`);
const dump = JSON.stringify(sv.rows).toLowerCase();
log(!/ramesh|apollo|surgery|hyderabad|ananya/.test(dump), 'free text (names, hospital, city) never reached the server');

log(thirdParty.length === 0, `no request to any third-party origin${thirdParty.length ? ': ' + thirdParty.join(', ') : ''}`);
const real = errors.filter((e) => !/Failed to load resource/.test(e));
log(real.length === 0, `no console/CSP errors${real.length ? ': ' + real.join(' | ') : ''}`);

// A statement whose bank never writes "SALARY": income must still be found.
const csv = await (await fetch(`${URL}/samples/statement.csv`)).text();
const unlabelled = csv.replace(/SALARY NEFT ACME TECH PVT LTD/g, 'NEFT CR ACME TECH PVT LTD');
await page.locator('input[type=file]').setInputFiles({ name: 'unlabelled.csv', mimeType: 'text/csv', buffer: Buffer.from(unlabelled) });
log(await has('Income estimated from the largest monthly credit'), 'statement without "SALARY" labels: income still detected');

const serverRows = async () => (await (await fetch(`${URL}/api/server-view`)).json()).rows;
const checkAndWait = async () => {
  const n = (await serverRows()).length;
  await page.getByRole('button', { name: /Check eligibility privately/ }).click();
  for (let i = 0; i < 40; i++) {
    const rows = await serverRows();
    if (rows.length > n) return rows[0].payload;
    await page.waitForTimeout(250);
  }
  return null;
};
const first = await checkAndWait();
log(first?.incomeBand === '50k-1L', `eligibility works for the unlabelled statement (income band ${first?.incomeBand})`);

// Noise is fixed per statement: two requests send the same noisy savings rate.
const second = await checkAndWait();
const before = first?.savingsRate;
const after = second?.savingsRate;
log(before === after, `differential-privacy noise is fixed per statement (${before} = ${after}), so it can't be averaged away`);

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
