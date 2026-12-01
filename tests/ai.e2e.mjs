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
log(await has('Your offers'), 'eligibility check still works');

const sv = await (await fetch(`${URL}/api/server-view`)).json();
const row = sv.rows[0]?.payload ?? {};
log(row.purposeCategory === 'medical', `server got only the purpose category ("${row.purposeCategory}")`);
const dump = JSON.stringify(sv.rows).toLowerCase();
log(!/ramesh|apollo|surgery|hyderabad|ananya/.test(dump), 'free text (names, hospital, city) never reached the server');

log(thirdParty.length === 0, `no request to any third-party origin${thirdParty.length ? ': ' + thirdParty.join(', ') : ''}`);
const real = errors.filter((e) => !/Failed to load resource/.test(e));
log(real.length === 0, `no console/CSP errors${real.length ? ': ' + real.join(' | ') : ''}`);

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
