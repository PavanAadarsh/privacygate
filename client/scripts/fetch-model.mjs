// Downloads the PII model and the ONNX Runtime WebAssembly files into public/, so the app serves
// them from its OWN origin. The browser then never contacts a third party (CSP connect-src 'self').
// Runs automatically before `vite build` and `vite`; skips files that already exist.
import { existsSync, mkdirSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const MODEL_ID = 'onnx-community/bert-small-pii-detection-ONNX'; // Apache-2.0
const MODEL_FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json', 'onnx/model_quantized.onnx'];
const modelDir = join(root, 'public', 'models', MODEL_ID);

for (const file of MODEL_FILES) {
  const dest = join(modelDir, file);
  if (existsSync(dest)) continue;
  mkdirSync(dirname(dest), { recursive: true });
  const url = `https://huggingface.co/${MODEL_ID}/resolve/main/${file}`;
  process.stdout.write(`fetching ${file} … `);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
  console.log(`${(buf.length / 1e6).toFixed(1)} MB`);
}

// ONNX Runtime Web binaries (the version bundled with @huggingface/transformers).
const require = createRequire(join(root, 'package.json'));
const ortDist = dirname(require.resolve('onnxruntime-web', { paths: [dirname(require.resolve('@huggingface/transformers'))] }));
const ortDest = join(root, 'public', 'ort');
mkdirSync(ortDest, { recursive: true });
for (const f of readdirSync(ortDist).filter((f) => /^ort-wasm-simd-threaded\.jsep\.(wasm|mjs)$/.test(f))) {
  if (!existsSync(join(ortDest, f))) copyFileSync(join(ortDist, f), join(ortDest, f));
}
console.log('model + ONNX runtime ready in public/');
