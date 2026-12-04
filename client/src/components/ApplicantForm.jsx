import { FIELD_SCHEMA } from '../privacy/classifier.js';
import { Card, TIER_STYLE, BTN, GHOST } from './ui.jsx';

const WIDE = new Set(['fullName', 'address', 'purpose']);
const FIELDS = [
  ['fullName', 'text'], ['dob', 'date'], ['aadhaar', 'text'], ['pan', 'text'], ['phone', 'tel'],
  ['email', 'email'], ['address', 'text'], ['pincode', 'text'], ['employment', 'select'],
  ['employer', 'text'], ['otherEmi', 'number'], ['loanAmount', 'number'], ['tenure', 'number'],
  ['purpose', 'textarea'],
];

function AiBadge({ status }) {
  const text = {
    idle: 'AI detector idle',
    loading: `loading AI model ${status.pct ?? 0}%`,
    ready: 'AI detector on-device',
    error: 'AI detector unavailable',
  }[status.state];
  const tone = status.state === 'ready' ? 'text-emerald-300' : status.state === 'error' ? 'text-rose-300' : 'text-zinc-400';
  return (
    <span className={`mono whitespace-nowrap text-[11px] ${GHOST} ${tone}`} title={status.error ?? 'bert-small-pii-detection, 29 MB, runs in a Web Worker'}>
      {text}
    </span>
  );
}

export default function ApplicantForm({ form, setForm, classes, aiStatus, onSample }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const inputClass = (c) =>
    `w-full border bg-zinc-950 px-2.5 py-1.5 pr-24 text-sm text-zinc-100 outline-none ${
      c?.escalated ? 'border-rose-500/70' : 'border-zinc-800'
    }`;
  // The field's sensitivity, shown as faded "ghost" text inside the input itself.
  const ghost = (c, pos = 'right-2.5 top-1/2 -translate-y-1/2') =>
    c && (
      <span className={`pointer-events-none absolute ${pos} text-[11px] ${GHOST} ${TIER_STYLE[c.tier]}`}>
        {c.tier.toLowerCase()}
      </span>
    );

  return (
    <Card
      id="profile"
      title="1 · Applicant profile"
      right={
        <div className="flex flex-col items-end gap-1.5">
          <button onClick={onSample} className={BTN}>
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
              <span className="mb-1 block text-xs text-zinc-400">{FIELD_SCHEMA[key].label}</span>
              <span className="relative block">
                {type === 'select' ? (
                  <select value={form[key]} onChange={set(key)} className={inputClass(c)}>
                    <option value="salaried">Salaried</option>
                    <option value="self-employed">Self-employed</option>
                    <option value="other">Other</option>
                  </select>
                ) : type === 'textarea' ? (
                  <textarea rows={2} value={form[key]} onChange={set(key)} placeholder="Why do you need the loan?" className={inputClass(c)} />
                ) : (
                  <input type={type} value={form[key]} onChange={set(key)} className={inputClass(c)} />
                )}
                {ghost(c, type === 'textarea' ? 'right-2.5 top-1.5' : type === 'select' ? 'right-9 top-1/2 -translate-y-1/2' : undefined)}
              </span>
              {(aiHits.length > 0 || health || (c?.escalated && ruleHits.length > 0)) && (
                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px]">
                  {aiHits.map((d, i) => (
                    <span key={i} className={`${GHOST} ${TIER_STYLE[d.tier]}`} title={`Found by the on-device AI model, ${(d.score * 100).toFixed(0)}% confidence`}>
                      {d.label} “{d.text}”
                    </span>
                  ))}
                  {health && <span className={`${GHOST} ${TIER_STYLE.SENSITIVE}`}>health information</span>}
                  {c?.escalated &&
                    ruleHits.map((d, i) => (
                      <span key={`r${i}`} className={`${GHOST} ${TIER_STYLE[d.tier]}`}>
                        {d.type.replace('_', ' ')}
                      </span>
                    ))}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </Card>
  );
}
