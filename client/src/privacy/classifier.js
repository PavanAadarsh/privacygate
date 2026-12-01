// Sensitive-data classifier. Runs entirely in the browser (and inside Web Workers).
// Two signals: what a field is declared to be (schema) and what its value actually contains (content scan).

export const TIERS = ['PUBLIC', 'PERSONAL', 'SENSITIVE', 'CRITICAL'];
export const tierRank = (t) => TIERS.indexOf(t);
export const maxTier = (tiers) =>
  tiers.reduce((acc, t) => (tierRank(t) > tierRank(acc) ? t : acc), 'PUBLIC');

// Declared sensitivity of every input the app collects.
export const FIELD_SCHEMA = {
  fullName: { label: 'Full name', tier: 'PERSONAL' },
  dob: { label: 'Date of birth', tier: 'SENSITIVE' },
  aadhaar: { label: 'Aadhaar number', tier: 'CRITICAL' },
  pan: { label: 'PAN', tier: 'CRITICAL' },
  phone: { label: 'Mobile number', tier: 'PERSONAL' },
  email: { label: 'Email', tier: 'PERSONAL' },
  address: { label: 'Address', tier: 'PERSONAL' },
  pincode: { label: 'Pincode', tier: 'PERSONAL' },
  employment: { label: 'Employment type', tier: 'PUBLIC' },
  employer: { label: 'Employer', tier: 'PERSONAL' },
  otherEmi: { label: 'Other monthly EMIs (₹)', tier: 'SENSITIVE' },
  loanAmount: { label: 'Loan amount (₹)', tier: 'PERSONAL' },
  tenure: { label: 'Tenure (months)', tier: 'PUBLIC' },
  purpose: { label: 'Purpose of loan (free text)', tier: 'PERSONAL' },
  statement: { label: 'Bank statement', tier: 'CRITICAL' },
};

// Tiers of values derived on-device. Exact figures stay sensitive; bands are coarser.
export const FEATURE_TIERS = {
  monthlyIncome: 'SENSITIVE',
  statementEmi: 'SENSITIVE',
  obligations: 'SENSITIVE',
  foir: 'SENSITIVE',
  savingsRate: 'SENSITIVE',
  stability: 'PERSONAL',
  age: 'PERSONAL',
  pid: 'PUBLIC', // keyed hash, not reversible without the device secret
  incomeBand: 'PUBLIC',
  foirBand: 'PUBLIC',
  ageBand: 'PUBLIC',
  loanBand: 'PUBLIC',
  region: 'PUBLIC',
  purposeCategory: 'PUBLIC',
  aiEntities: 'PERSONAL', // free text analysed by the on-device model
};

export const tierOf = (key) => FEATURE_TIERS[key] ?? FIELD_SCHEMA[key]?.tier ?? 'PUBLIC';

// ---------- checksum validators ----------
const V_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const V_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
// Aadhaar numbers carry a Verhoeff check digit.
export function verhoeffValid(num) {
  let c = 0;
  const digits = num.replace(/\D/g, '').split('').reverse().map(Number);
  digits.forEach((d, i) => { c = V_D[c][V_P[i % 8][d]]; });
  return c === 0;
}
export function luhnValid(num) {
  const digits = num.replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

// ---------- content patterns ----------
// Ordered most-specific first. A bare 12-digit number is NOT assumed to be Aadhaar: UPI reference
// numbers are 12 digits too, and ~1 in 10 random numbers passes the Verhoeff check. So Aadhaar needs
// its usual grouping (XXXX XXXX XXXX) or an "Aadhaar/UID" word nearby.
const PATTERNS = [
  { type: 'AADHAAR', tier: 'CRITICAL', re: /\b[2-9]\d{3}[\s-]\d{4}[\s-]\d{4}\b/g, validate: verhoeffValid },
  { type: 'AADHAAR', tier: 'CRITICAL', re: /\b[2-9]\d{11}\b/g, validate: verhoeffValid, context: /aadh?aa?r|\buid\b/i },
  { type: 'TXN_REF', tier: 'PERSONAL', re: /(?<=\/)\d{12}(?=\/|\b)/g },
  { type: 'CARD', tier: 'CRITICAL', re: /\b(?:\d{4}[\s-]?){3}\d{4}\b/g, validate: luhnValid },
  { type: 'PAN', tier: 'CRITICAL', re: /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/g },
  { type: 'UPI_ID', tier: 'SENSITIVE', re: /\b[\w.-]{2,}@(?:ok[a-z]+|ybl|paytm|upi|ibl|axl|apl)\b/gi },
  { type: 'EMAIL', tier: 'PERSONAL', re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },
  { type: 'IFSC', tier: 'SENSITIVE', re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
  { type: 'PHONE', tier: 'PERSONAL', re: /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g },
  { type: 'ACCOUNT_NO', tier: 'SENSITIVE', re: /\b\d{9,18}\b/g },
];

// Find every sensitive entity in free text. PATTERNS is ordered most-specific first,
// so on overlap the more specific match wins (a phone number is not also an "account number").
export function scanText(text) {
  if (!text) return [];
  const found = [];
  PATTERNS.forEach((p, priority) => {
    for (const m of String(text).matchAll(p.re)) {
      if (p.validate && !p.validate(m[0])) continue;
      if (p.context && !p.context.test(String(text).slice(Math.max(0, m.index - 40), m.index + m[0].length + 40))) continue;
      found.push({ type: p.type, tier: p.tier, match: m[0], start: m.index, end: m.index + m[0].length, priority });
    }
  });
  found.sort((a, b) => a.priority - b.priority || a.start - b.start);
  const accepted = [];
  for (const f of found) {
    if (!accepted.some((a) => f.start < a.end && a.start < f.end)) accepted.push(f);
  }
  return accepted.sort((a, b) => a.start - b.start).map(({ priority, ...rest }) => rest);
}

const HEALTH_RE = /medic|hospital|surgery|treatment|doctor|health|diagnos|therapy|cancer|diabet|pregnan|mental/i;

// Classify one form field: declared tier, raised if the value contains something more sensitive.
// Three signals: the field's schema, deterministic patterns, and (optionally) the on-device AI model.
export function classifyField(field, value, aiDetections = []) {
  const declared = FIELD_SCHEMA[field]?.tier ?? 'PUBLIC';
  const detections = [...scanText(value), ...aiDetections];
  if (field === 'purpose' && HEALTH_RE.test(value ?? '')) {
    detections.push({ type: 'HEALTH_INFO', tier: 'SENSITIVE', match: 'health-related purpose' });
  }
  const tier = maxTier([declared, ...detections.map((d) => d.tier)]);
  const reasons = [`declared ${declared}`];
  for (const d of detections) {
    if (tierRank(d.tier) > tierRank(declared)) reasons.push(`contains ${d.type.replace('_', ' ')} → ${d.tier}`);
  }
  return { field, tier, declared, detections, escalated: tier !== declared, reasons };
}

export function classifyForm(form, ai = {}) {
  const out = {};
  for (const key of Object.keys(FIELD_SCHEMA)) {
    if (key === 'statement') continue;
    out[key] = classifyField(key, form[key] ?? '', ai[key] ?? []);
  }
  return out;
}

export const maskValue = (s) => {
  const str = String(s);
  if (str.length <= 4) return '•'.repeat(str.length);
  return '•'.repeat(str.length - 4) + str.slice(-4);
};
