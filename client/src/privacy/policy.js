// Computation classifier + execution policy engine.
// Every computation declares its inputs; the engine decides LOCAL / REMOTE / HYBRID and explains why.

import { tierOf, maxTier, tierRank } from './classifier.js';

export const COMPUTATIONS = [
  {
    id: 'statementAnalysis',
    label: 'Bank statement analysis',
    inputs: ['statement'],
    cost: 'high',
    outputs: 'monthly income, EMIs, income stability, savings rate',
  },
  {
    id: 'aiPii',
    label: 'AI PII detection (Transformers.js)',
    inputs: ['fullName', 'address', 'employer', 'purpose'],
    cost: 'high',
    outputs: 'names, places, organisations in free text',
  },
  { id: 'purposeCategory', label: 'Loan purpose category', inputs: ['purpose'], cost: 'low', outputs: 'coarse category' },
  { id: 'age', label: 'Age from date of birth', inputs: ['dob'], cost: 'low', outputs: 'age' },
  {
    id: 'foir',
    label: 'FOIR (fixed obligations ÷ income)',
    inputs: ['monthlyIncome', 'statementEmi', 'otherEmi'],
    cost: 'low',
    outputs: 'FOIR ratio',
  },
  { id: 'pid', label: 'Pseudonymous ID', inputs: ['pan'], cost: 'low', outputs: 'keyed hash' },
  { id: 'region', label: 'Region from pincode', inputs: ['pincode'], cost: 'low', outputs: 'postal zone' },
  {
    id: 'marketRates',
    label: 'Market lending rates',
    inputs: [],
    cost: 'low',
    needsServer: 'live rate feed',
    outputs: 'repo rate, average rates',
  },
  {
    id: 'offerMatching',
    label: 'Lender offer matching',
    inputs: ['incomeBand', 'foirBand', 'ageBand', 'loanBand', 'region', 'stability', 'purposeCategory'],
    cost: 'medium',
    needsServer: 'lender catalogue (server-only)',
    outputs: 'candidate offers for your bucket',
  },
  {
    id: 'offerRanking',
    label: 'Final offer ranking',
    inputs: ['monthlyIncome', 'obligations', 'loanAmount', 'age'],
    cost: 'low',
    outputs: 'exact eligibility + EMI per offer',
  },
];

export function decide(op, ctx = {}) {
  const inputTiers = op.inputs.map(tierOf);
  const top = maxTier(inputTiers);
  const sensitiveInputs = op.inputs.filter((i) => tierRank(tierOf(i)) >= tierRank('SENSITIVE'));
  let mode;
  let reason;

  if (op.needsServer && tierRank(top) <= tierRank('PUBLIC')) {
    mode = 'REMOTE';
    reason = op.inputs.length
      ? `Needs ${op.needsServer}; all inputs are already minimized (PUBLIC)`
      : `Needs ${op.needsServer}; sends no user data`;
  } else if (op.needsServer) {
    mode = 'HYBRID';
    reason = `Needs ${op.needsServer}, but inputs are ${top}: compute locally, send minimized form`;
  } else if (sensitiveInputs.length) {
    mode = 'LOCAL';
    reason = `Inputs include ${top} data (${sensitiveInputs.join(', ')})`;
  } else if (op.cost === 'high' && ctx.lowPowerDevice && top === 'PUBLIC') {
    // Offloading is only ever allowed for public inputs: personal text is never shipped for compute.
    mode = 'REMOTE';
    reason = 'Expensive and inputs are PUBLIC; offloaded for a low-power device';
  } else if (op.cost === 'high') {
    mode = 'LOCAL';
    reason = `Expensive, but inputs are ${top}: runs on-device (Web Worker) rather than sending them`;
  } else {
    mode = 'LOCAL';
    reason = 'Cheap enough to run on-device; no reason to send it';
  }

  const queued = mode !== 'LOCAL' && ctx.online === false;
  return { ...op, mode, reason, inputTier: top, queued };
}

export const planAll = (ctx) => COMPUTATIONS.map((op) => decide(op, ctx));

export function deviceContext(online) {
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = navigator.deviceMemory ?? 4;
  return { online, cores, memory, lowPowerDevice: cores <= 2 || memory <= 2 };
}
