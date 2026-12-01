import { FIELD_SCHEMA } from '../privacy/classifier.js';
import { Card, TierBadge } from './ui.jsx';

const FIELDS = [
  ['fullName', 'text'], ['dob', 'date'], ['aadhaar', 'text'], ['pan', 'text'], ['phone', 'tel'],
  ['email', 'email'], ['address', 'text'], ['pincode', 'text'], ['employment', 'select'],
  ['employer', 'text'], ['otherEmi', 'number'], ['loanAmount', 'number'], ['tenure', 'number'],
];

export default function ApplicantForm({ form, setForm, classes, onSample }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Card
      title="1 · Applicant profile"
      subtitle="Classified live in your browser. Nothing here is sent as-is."
      right={
        <button onClick={onSample} className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700">
          Load sample
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {FIELDS.map(([key, type]) => {
          const c = classes[key];
          const wide = key === 'address' || key === 'fullName';
          return (
            <label key={key} className={`block ${wide ? 'sm:col-span-2' : ''}`}>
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
              ) : (
                <input
                  type={type}
                  value={form[key]}
                  onChange={set(key)}
                  className={`w-full rounded-md border bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 outline-none focus:border-zinc-500 ${
                    c?.escalated ? 'border-rose-500/70' : 'border-zinc-700'
                  }`}
                />
              )}
              {c?.escalated && (
                <span className="mt-1 block text-[11px] text-rose-300">⚠ {c.reasons.slice(1).join('; ')}</span>
              )}
            </label>
          );
        })}
      </div>
    </Card>
  );
}
