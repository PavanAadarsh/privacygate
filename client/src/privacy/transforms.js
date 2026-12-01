// Transformation pipeline: turns exact, sensitive values into the minimum representation the server needs.
// Methods: derive, generalize, tokenize, noise, redact.
import { getOrCreateKey } from './db.js';
import { purposeCategory } from './aiDetector.js';

export const INCOME_BANDS = [
  { label: '<25k', lo: 0, hi: 25000 },
  { label: '25k-50k', lo: 25000, hi: 50000 },
  { label: '50k-1L', lo: 50000, hi: 100000 },
  { label: '1L-2L', lo: 100000, hi: 200000 },
  { label: '2L+', lo: 200000, hi: Infinity },
];
export const FOIR_BANDS = [
  { label: '<0.2', lo: 0, hi: 0.2 },
  { label: '0.2-0.35', lo: 0.2, hi: 0.35 },
  { label: '0.35-0.5', lo: 0.35, hi: 0.5 },
  { label: '0.5+', lo: 0.5, hi: Infinity },
];
export const AGE_BANDS = [
  { label: '18-25', lo: 18, hi: 26 },
  { label: '26-35', lo: 26, hi: 36 },
  { label: '36-45', lo: 36, hi: 46 },
  { label: '46-60', lo: 46, hi: 61 },
  { label: '60+', lo: 61, hi: Infinity },
];
export const LOAN_BANDS = [
  { label: '<2L', lo: 0, hi: 200000 },
  { label: '2L-5L', lo: 200000, hi: 500000 },
  { label: '5L-10L', lo: 500000, hi: 1000000 },
  { label: '10L-25L', lo: 1000000, hi: 2500000 },
  { label: '25L+', lo: 2500000, hi: Infinity },
];

export const bandOf = (value, bands) => bands.find((b) => value >= b.lo && value < b.hi)?.label ?? bands.at(-1).label;

// Indian pincodes: the first digit identifies a postal zone. Only the zone leaves the device.
const PIN_ZONES = {
  1: 'North-1', 2: 'North-2', 3: 'West-1', 4: 'West-2', 5: 'South-1', 6: 'South-2', 7: 'East-1', 8: 'East-2',
};
export const regionFromPincode = (pin) => PIN_ZONES[String(pin).trim()[0]] ?? 'Unknown';

export function ageFromDob(dob, now = new Date()) {
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

// ---------- tokenize: keyed hash with a secret that never leaves this device ----------
// The HMAC key is generated non-extractable and kept in IndexedDB: page code can use it but
// cannot read its bytes, so the pseudonym cannot be reversed even with the database dump.
const hmacKey = () =>
  getOrCreateKey('hmac', () => crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']));

export async function hmacToken(value) {
  const key = await hmacKey();
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(value).trim().toUpperCase()));
  return [...new Uint8Array(sig)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- noise: Laplace mechanism (differential privacy) ----------
export function laplaceNoise(sensitivity, epsilon) {
  const u = Math.random() - 0.5;
  return -(sensitivity / epsilon) * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
}
export const SAVINGS_EPSILON = 1.0;
export const SAVINGS_SENSITIVITY = 0.05;

// Build the minimized payload plus a human-readable trail of every transformation.
export async function buildMinimalPayload({ form, features, age, foir }) {
  const trail = [];
  const add = (field, from, to, method, note) => trail.push({ field, from, to, method, note });

  const pid = await hmacToken(form.pan || form.phone || 'anon');
  add('pan', form.pan, pid, 'tokenize', 'HMAC-SHA256 with a device-only key');

  const incomeBand = bandOf(features.monthlyIncome, INCOME_BANDS);
  add('monthlyIncome', features.monthlyIncome, incomeBand, 'generalize', 'exact income → range');

  const foirBand = bandOf(foir, FOIR_BANDS);
  add('foir', foir.toFixed(3), foirBand, 'derive + generalize', 'EMIs ÷ income, then banded');

  const ageBand = bandOf(age, AGE_BANDS);
  add('dob', form.dob, ageBand, 'derive + generalize', 'date of birth → age band');

  const loanBand = bandOf(Number(form.loanAmount), LOAN_BANDS);
  add('loanAmount', form.loanAmount, loanBand, 'generalize', 'exact amount → range');

  const region = regionFromPincode(form.pincode);
  add('pincode', form.pincode, region, 'generalize', 'pincode → postal zone');

  const purpose = purposeCategory(form.purpose);
  if (form.purpose) add('purpose', form.purpose, purpose, 'derive', 'free text → category, classified on-device');

  // Noise is fixed per statement (drawn once at analysis time), so repeated requests can't be averaged.
  const noise = features.savingsNoise ?? laplaceNoise(SAVINGS_SENSITIVITY, SAVINGS_EPSILON);
  const savingsRate = Math.round(Math.min(1, Math.max(0, features.savingsRate + noise)) * 20) / 20;
  add('savingsRate', features.savingsRate, savingsRate, 'noise + round', `Laplace noise, ε=${SAVINGS_EPSILON}, fixed per statement`);

  for (const f of ['fullName', 'aadhaar', 'phone', 'email', 'address', 'employer']) {
    if (form[f]) add(f, form[f], null, 'redact', 'never transmitted');
  }
  add('statement', `${features.rowsParsed} transactions`, null, 'redact', 'parsed on-device, never uploaded');

  const payload = {
    pid,
    incomeBand,
    foirBand,
    stability: features.stability,
    ageBand,
    loanBand,
    region,
    employment: form.employment,
    purposeCategory: purpose,
    savingsRate,
  };
  return { payload, trail };
}
