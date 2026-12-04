// End-to-end offline test in real Chrome (needs a production server running).
// Usage: npm run build && npm start   (then, in another terminal)   npm run test:e2e
// Env: APP_URL (default http://localhost:4000), BROWSER=chrome|msedge.
import { chromium } from 'playwright-core';

const URL = process.env.APP_URL ?? 'http://localhost:4000';
const results = [];
const log = (ok, msg) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const browser = await chromium.launch({ channel: process.env.BROWSER ?? 'chrome', headless: true });
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
// Only present once real results are shown (the menu also says "Your offers", so match the results line).
const OFFERS = /eligible · ranked on this device/;
const has = (text, timeout = 8000) => page.getByText(text).first().waitFor({ timeout }).then(() => true, () => false);

await fetch(`${URL}/api/server-view`, { method: 'DELETE' });
await page.goto(URL);
const swActive = await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.active?.state));
log(swActive === 'activated' || swActive === 'activating', `service worker registered (${swActive})`);
await page.reload(); // let the SW take control of the page

// 1. Normal flow with "remember" on
await page.getByRole('checkbox', { name: /Remember on this device/ }).check();
await page.getByRole('button', { name: 'Load sample' }).click();
await page.getByRole('button', { name: 'Sample PDF' }).click();
log(await has('AVG MONTHLY SALARY'), 'PDF analysed');
await page.getByRole('button', { name: /Check eligibility privately/ }).click();
log(await has(OFFERS), 'online eligibility check returned offers');
await page.waitForTimeout(1200); // debounce for vault save

// 2. Vault holds ciphertext only
const vault = await page.evaluate(
  () =>
    new Promise((res) => {
      const r = indexedDB.open('privacygate');
      r.onsuccess = () => {
        const tx = r.result.transaction('vault').objectStore('vault').get('draft');
        tx.onsuccess = () => {
          const row = tx.result;
          const asText = new TextDecoder('latin1').decode(row.cipher);
          res({ bytes: row.cipher.byteLength, leaksName: asText.includes('Ananya'), leaksPan: asText.includes('ABCPR1234K') });
        };
      };
    })
);
log(vault.bytes > 0 && !vault.leaksName && !vault.leaksPan, `vault on disk is ciphertext (${vault.bytes} B, no plaintext name/PAN)`);

// 3. Reload restores from vault
await page.reload();
log(await has('Restored your session'), 'session restored from encrypted vault after reload');

// 4. Go fully offline and reload: app must still load from the service worker
await ctx.setOffline(true);
await page.reload();
log(await has('PrivacyGate'), 'app loads with NO network (served by service worker)');
log(await has('● offline'), 'app detects offline');
log(await has('AVG MONTHLY SALARY'), 'restored data available offline');

// 5. PDF parsing works offline (pdf.js is precached)
await page.getByRole('button', { name: 'Sample PDF' }).click();
log(await has('73 txns'), 'PDF parsing works offline');

// 6. Queue while offline, survive a reload
await page.getByRole('button', { name: /Queue eligibility check/ }).click();
log(await has('1 queued'), 'request queued offline (minimized)');
await page.reload();
log(await has('1 queued'), 'queue survives reload (IndexedDB)');

// 7. Back online: auto-flush
await ctx.setOffline(false);
await page.evaluate(() => window.dispatchEvent(new Event('online')));
log(await has(OFFERS, 12000), 'queue flushed automatically on reconnect');
await page.waitForTimeout(500);
log(!(await page.getByText(/\d queued/).count()), 'queue empty after flush');

// 8. Network failure while "online" (server unreachable) → queued, then retried
await page.route('**/api/eligibility', (r) => r.abort('connectionrefused'));
await page.getByRole('button', { name: /Check eligibility privately/ }).click();
log(await has('Network unavailable: request queued'), 'network failure while online → queued, not lost');
await page.unroute('**/api/eligibility');
const retried = await page.getByText(/\d queued/).first().waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false);
log(retried, 'automatic retry delivered the queued request');

const sv = await (await fetch(`${URL}/api/server-view`)).json();
log(sv.stats.total === 3, `server received exactly 3 minimized records (got ${sv.stats.total})`);
const dump = JSON.stringify(sv.rows);
log(!/Ananya|ABCPR1234K|9876543210|491872305618/.test(dump), 'server data contains no raw identifiers');

const real = errors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/.test(e));
log(real.length === 0, `no unexpected console errors${real.length ? ': ' + real.join(' | ') : ''}`);
const failed = results.filter((r) => !r).length;
console.log(`
${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
