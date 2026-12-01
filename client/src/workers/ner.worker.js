// On-device AI PII detector. A 29 MB BERT model (Apache-2.0) runs in this Web Worker via
// Transformers.js + ONNX Runtime WebAssembly. Model and runtime are served from our own origin,
// so no text, and not even a model request, ever goes to a third party.
import { pipeline, env } from '@huggingface/transformers';

export const MODEL_ID = 'onnx-community/bert-small-pii-detection-ONNX';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.backends.onnx.wasm.wasmPaths = '/ort/';
env.backends.onnx.wasm.numThreads = 1; // no cross-origin isolation needed

// Model labels → our sensitivity tiers. NRP = nationality / religious / political group.
const LABEL_TIER = {
  PERSON: 'PERSONAL',
  LOCATION: 'PERSONAL',
  ORGANIZATION: 'PERSONAL',
  NRP: 'SENSITIVE',
  AGE: 'PERSONAL',
  DATE_TIME: 'PUBLIC',
  EMAIL_ADDRESS: 'PERSONAL',
  PHONE_NUMBER: 'PERSONAL',
  CREDIT_CARD: 'CRITICAL',
  FINANCIAL: 'SENSITIVE',
  PASSWORD: 'CRITICAL',
};
// Entity confidence = mean over its word pieces. 0.5 favours recall: a missed name is worse than
// an extra highlight, and detections only ever make the classifier MORE cautious.
const MIN_SCORE = 0.5;

let ner;
async function load() {
  ner ??= pipeline('token-classification', MODEL_ID, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.file?.endsWith('.onnx')) self.postMessage({ type: 'progress', pct: Math.round(p.progress) });
    },
  });
  return ner;
}

// Merge word-piece / B-/I- tokens into entities.
function merge(tokens) {
  const ents = [];
  for (const t of tokens) {
    const label = t.entity.replace(/^[BI]-/, '');
    const piece = t.word.startsWith('##') ? t.word.slice(2) : t.word;
    const last = ents.at(-1);
    const continues = last && last.label === label && (t.entity.startsWith('I-') || t.word.startsWith('##')) && t.index === last.lastIndex + 1;
    if (continues) {
      last.text += t.word.startsWith('##') ? piece : ` ${piece}`;
      last.scores.push(t.score);
      last.lastIndex = t.index;
    } else {
      ents.push({ label, text: piece, scores: [t.score], lastIndex: t.index });
    }
  }
  return ents
    .map((e) => ({ ...e, score: e.scores.reduce((a, b) => a + b, 0) / e.scores.length }))
    .filter((e) => e.score >= MIN_SCORE && e.text.replace(/[^\p{L}\p{N}]/gu, '').length > 1)
    .map(({ label, text, score }) => ({ type: `AI:${label}`, label, text, score, tier: LABEL_TIER[label] ?? 'PERSONAL' }));
}

self.onmessage = async (e) => {
  const { id, texts } = e.data;
  try {
    const model = await load();
    const t0 = performance.now();
    const results = {};
    for (const [field, text] of Object.entries(texts)) {
      results[field] = text?.trim() ? merge(await model(text)) : [];
    }
    self.postMessage({ type: 'result', id, results, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    self.postMessage({ type: 'error', id, error: String(err?.message ?? err) });
  }
};
