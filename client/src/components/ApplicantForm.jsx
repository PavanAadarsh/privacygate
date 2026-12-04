import { FIELD_SCHEMA } from '../privacy/classifier.js';
import { Card, TierBadge, TIER_STYLE } from './ui.jsx';

const FIELDS = [
  ['fullName', 'text'], ['dob', 'date'], ['aadhaar', 'text'], ['pan', 'text'], ['phone', 'tel'],
  ['email', 'email'], ['address', 'text'], ['pincode', 'text'], ['employment', 'select'],
  ['employer', 'text'], ['otherEmi', 'number'], ['loanAmount', 'number'], ['tenure', 'number'],
  ['purpose', 'textarea'],
];
const WIDE = new Set(['fullName', 'address', 'purpose']);

function AiBadge({ status }) {
  const text = {
    idle: 'AI detector idle',
    loading: `loading AI model ${status.pct ?? 0}%`,
    ready: 'AI detector on-device',
    error: 'AI detector unavailable',
  }[status.state];
  const tone = status.state === 'ready' ? 'text-emerald-300' : status.state === 'error' ? 'text-rose-300' : 'text-zinc-400';
  return (
    <span className={`mono whitespace-nowrap text-[10px] ${tone}`} title={status.error ?? 'bert-small-pii-detection, 29 MB, runs in a Web Worker'}>
      [ai] {text}
    </span>
  );
}

export default function ApplicantForm({ form, setForm, classes, aiStatus, onSample }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const inputClass = (c) =>
    `w-full rounded-md border bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-zinc-500 ${
      c?.escalated ? 'border-rose-500/70' : 'border-zinc-700'
    }`;

  return (
    <Card
      title="1 · Applicant profile"
      subtitle="Classified live in your browser by rules + an on-device AI model. Nothing here is sent as-is."
      right={
        <div className="flex flex-col items-end gap-1.5">
          <button onClick={onSample} className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700">
            Load sample
          </button>
          <AiBadge status={aiStatus} />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {FIELDS.map(([key, type]) => {
          const c = classes[key];
          const aiHits = c?.detections.filter((d) => d.type.startsWith('AI:')) ?? [];
          const ruleHits = c?.detections.filter((d) => !d.type.startsWith('AI:') && d.type !== 'HEALTH_INFO') ?? [];
          const health = c?.detections.some((d) => d.type === 'HEALTH_INFO');
          return (
            <label key={key} className={`block ${WIDE.has(key) ? 'sm:col-span-2' : ''}`}>
              <span className="mb-1 flex items-center justify-between gap-2 text-xs text-zinc-400">
                {FIELD_SCHEMA[key].label}
                {c && <TierBadge tier={c.tier} />}
              </span>
              {type === 'select' ? (
                <select value={form[key]} onChange={set(key)} className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100">
                  <option value="salaried">Salaried</option>
                  <option value="self-employed">Self-employed</option>
                  <option value="other">Other</option>
                </select>
              ) : type === 'textarea' ? (
                <textarea rows={2} value={form[key]} onChange={set(key)} placeholder="Describe why you need the loan" className={inputClass(c)} />
              ) : (
                <input type={type} value={form[key]} onChange={set(key)} className={inputClass(c)} />
              )}
              {(aiHits.length > 0 || health || (c?.escalated && ruleHits.length > 0)) && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {aiHits.map((d, i) => (
                    <span key={i} className={`mono rounded px-1.5 py-0.5 text-[10px] ring-1 ${TIER_STYLE[d.tier]}`} title={`AI confidence ${(d.score * 100).toFixed(0)}%`}>
                      [ai] {d.label} “{d.text}” {(d.score * 100).toFixed(0)}%
                    </span>
                  ))}
                  {health && <span className={`mono rounded px-1.5 py-0.5 text-[10px] ring-1 ${TIER_STYLE.SENSITIVE}`}>[!] health information</span>}
                  {c?.escalated &&
                    ruleHits.map((d, i) => (
                      <span key={`r${i}`} className={`mono rounded px-1.5 py-0.5 text-[10px] ring-1 ${TIER_STYLE[d.tier]}`}>
                        [!] {d.type.replace('_', ' ')}
                      </span>
                    ))}
                </span>
              )}
              {key === 'purpose' && form.purpose && (
                <span className="mt-1 block text-[11px] text-zinc-500">Only a category leaves this device, never this text.</span>
              )}
            </label>
          );
        })}
      </div>
    </Card>
  );
}
