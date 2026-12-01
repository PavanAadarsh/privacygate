import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { classifyForm } from './privacy/classifier.js';
import { planAll, deviceContext } from './privacy/policy.js';
import { ageFromDob, buildMinimalPayload, regionFromPincode } from './privacy/transforms.js';
import { rankOffers } from './privacy/ranking.js';
import { record } from './privacy/ledger.js';
import { enqueue, flush, queueSize } from './privacy/offlineQueue.js';
import ApplicantForm from './components/ApplicantForm.jsx';
import StatementPanel from './components/StatementPanel.jsx';
import ExecutionMap from './components/ExecutionMap.jsx';
import { TransformTrail, Offers } from './components/Offers.jsx';
import LedgerPanel from './components/LedgerPanel.jsx';
import ServerView from './components/ServerView.jsx';
import { inr } from './components/ui.jsx';

// Fictional demo applicant. The Aadhaar passes the Verhoeff checksum but belongs to no one.
const SAMPLE = {
  fullName: 'Ananya Rao',
  dob: '1994-08-17',
  aadhaar: '4918 7230 5618',
  pan: 'ABCPR1234K',
  phone: '9876543210',
  email: 'ananya.rao@example.com',
  address: 'Flat 302, Lake View Apartments, Madhapur, Hyderabad',
  pincode: '500081',
  employment: 'salaried',
  employer: 'Acme Tech Pvt Ltd',
  otherEmi: '0',
  loanAmount: '500000',
  tenure: '36',
};
const EMPTY = Object.fromEntries(Object.keys(SAMPLE).map((k) => [k, k === 'employment' ? 'salaried' : '']));

const byteSize = (s) => new Blob([s]).size;

export default function App() {
  const [tab, setTab] = useState('device');
  const [form, setForm] = useState(EMPTY);
  const [statement, setStatement] = useState(null); // { name, bytes, kind, pages? }
  const [lockedPdf, setLockedPdf] = useState(null); // { name, buffer, message } while awaiting a password
  const [features, setFeatures] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [netOnline, setNetOnline] = useState(navigator.onLine);
  const [simOffline, setSimOffline] = useState(false);
  const [minimal, setMinimal] = useState(null); // { payload, trail }
  const [result, setResult] = useState(null); // { bucket, ranked }
  const [rates, setRates] = useState(null);
  const [queued, setQueued] = useState(queueSize());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const workerRef = useRef(null);

  const online = netOnline && !simOffline;

  useEffect(() => {
    const up = () => setNetOnline(true);
    const down = () => setNetOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  // ---------- local computation ----------
  const classes = useMemo(() => classifyForm(form), [form]);
  const device = useMemo(() => deviceContext(online), [online]);
  const plan = useMemo(() => planAll(device), [device]);
  const age = ageFromDob(form.dob);
  const obligations = features ? features.statementEmi + (Number(form.otherEmi) || 0) : null;
  const foir = features?.monthlyIncome ? obligations / features.monthlyIncome : null;

  const runWorker = useCallback((msg) => {
    setAnalyzing(true);
    setAnalysisError(null);
    workerRef.current?.terminate();
    const worker = new Worker(new URL('./workers/analyze.worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (e) => {
      setAnalyzing(false);
      if (e.data.ok) setFeatures(e.data.features);
      else setAnalysisError(e.data.error);
      worker.terminate();
    };
    worker.postMessage(msg);
  }, []);

  const analyzeCsv = useCallback((name, text) => {
    setLockedPdf(null);
    setStatement({ name, bytes: byteSize(text), kind: 'CSV' });
    runWorker({ text });
  }, [runWorker]);

  // PDF bytes stay in memory; pdf.js extracts text locally, then our worker computes features.
  const analyzePdf = useCallback(async (name, buffer, password) => {
    setStatement({ name, bytes: buffer.byteLength, kind: 'PDF' });
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const { extractPdfStatement } = await import('./privacy/pdfStatement.js');
      const { rows, otherText, pages } = await extractPdfStatement(buffer, password);
      setLockedPdf(null);
      setStatement({ name, bytes: buffer.byteLength, kind: 'PDF', pages });
      runWorker({ rows, extraText: otherText });
    } catch (e) {
      setAnalyzing(false);
      if (e.needsPassword) setLockedPdf({ name, buffer, message: e.message });
      else { setLockedPdf(null); setAnalysisError(e.message); }
    }
  }, [runWorker]);

  const onFile = async (file) => {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) analyzePdf(file.name, await file.arrayBuffer());
    else analyzeCsv(file.name, await file.text());
  };

  // Loading a bundled asset from our own origin is not user data leaving the device.
  const loadSample = async (kind) => {
    const res = await fetch(`/samples/statement.${kind}`, { pgSilent: true });
    if (kind === 'pdf') analyzePdf('sample-statement.pdf', await res.arrayBuffer());
    else analyzeCsv('sample-statement.csv', await res.text());
  };

  // ---------- remote / hybrid computation ----------
  const sendEligibility = useCallback(async ({ payload, baseline }) => {
    const res = await fetch('/api/eligibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      pgBaseline: baseline,
      pgLabel: 'Eligibility (minimized)',
    });
    const data = await res.json().catch(() => ({ errors: [`Server unavailable (HTTP ${res.status})`] }));
    if (!res.ok) throw new Error((data.errors ?? ['Request rejected']).join('; '));
    return data;
  }, []);

  const applyServerResult = useCallback(
    (data) => {
      const ranked = rankOffers(data.candidates, {
        monthlyIncome: features.monthlyIncome,
        obligations,
        loanAmount: form.loanAmount,
        tenure: form.tenure,
        age,
        stability: features.stability,
      });
      setResult({ bucket: data.bucket, ranked });
    },
    [features, obligations, form.loanAmount, form.tenure, age]
  );

  const checkEligibility = async () => {
    setError(null);
    if (!features) return setError('Analyse a bank statement first.');
    if (age == null || !form.pincode || !form.loanAmount) return setError('Fill date of birth, pincode and loan amount.');
    setBusy(true);
    try {
      const m = await buildMinimalPayload({ form, features, age, foir });
      setMinimal(m);
      // What a conventional app would upload: the full profile plus the raw statement file.
      const baseline = byteSize(JSON.stringify(form)) + (statement?.bytes ?? 0);

      if (!online) {
        enqueue({ payload: m.payload, baseline });
        record({ url: '/api/eligibility', method: 'POST', body: JSON.stringify(m.payload), label: 'Queued offline (already minimized)', status: 'queued' });
        setQueued(queueSize());
        return;
      }
      const [data, r] = await Promise.all([
        sendEligibility({ payload: m.payload, baseline }),
        fetch('/api/market-rates', { pgLabel: 'Market rates (no user data)' }).then((x) => x.json()),
      ]);
      setRates(r);
      applyServerResult(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Flush the offline queue when we come back online.
  useEffect(() => {
    if (!online || queueSize() === 0) return;
    flush(sendEligibility).then((results) => {
      setQueued(queueSize());
      if (results.length && features) applyServerResult(results.at(-1));
    });
  }, [online, sendEligibility, applyServerResult, features]);

  const values = {
    statementAnalysis: features && `${inr(features.monthlyIncome)}/mo · stability ${features.stability} · ${features.ms} ms in worker`,
    age: age != null ? `${age} years` : null,
    foir: foir != null ? `${(foir * 100).toFixed(1)}%` : null,
    pid: minimal && minimal.payload.pid,
    region: form.pincode ? regionFromPincode(form.pincode) : null,
    marketRates: rates && `repo ${rates.repoRate}% · avg PL ${rates.avgPersonalLoanRate}%`,
    offerMatching: result && `${result.ranked.length} candidates for bucket`,
    offerRanking: result && `${result.ranked.filter((o) => o.eligible).length} eligible, ranked on-device`,
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-base font-bold tracking-tight">🔒 PrivacyGate</h1>
            <p className="text-[11px] text-zinc-500">Your data stays home. Only the answer travels.</p>
          </div>
          <nav className="flex rounded-lg bg-zinc-900 p-1 text-xs">
            {[['device', '📱 Applicant device'], ['server', "🗄️ Server's-eye view"]].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`rounded-md px-3 py-1.5 ${tab === id ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-xs">
            <span className={`mono ${online ? 'text-emerald-300' : 'text-amber-300'}`}>
              ● {online ? 'online' : 'offline'}
              {queued > 0 && ` · ${queued} queued`}
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-400">
              <input type="checkbox" checked={simOffline} onChange={(e) => setSimOffline(e.target.checked)} />
              Simulate offline
            </label>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5">
        {tab === 'device' ? (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-4">
              <ApplicantForm form={form} setForm={setForm} classes={classes} onSample={() => setForm(SAMPLE)} />
              <StatementPanel
                features={features}
                analyzing={analyzing}
                error={analysisError}
                fileInfo={statement}
                onFile={onFile}
                onSample={loadSample}
                lockedPdf={lockedPdf}
                onPassword={(pw) => lockedPdf && analyzePdf(lockedPdf.name, lockedPdf.buffer, pw)}
              />
            </div>
            <div className="space-y-4 lg:col-span-4">
              <ExecutionMap plan={plan} values={values} device={device} />
              <button
                onClick={checkEligibility}
                disabled={busy}
                className="w-full rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-300 disabled:opacity-50"
              >
                {busy ? 'Checking…' : online ? 'Check eligibility privately' : 'Queue eligibility check (offline)'}
              </button>
              {error && <p className="text-xs text-rose-300">{error}</p>}
              <TransformTrail trail={minimal?.trail} />
              <Offers result={result} />
            </div>
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-20">
                <LedgerPanel />
              </div>
            </div>
          </div>
        ) : (
          <ServerView form={form} />
        )}
      </main>
    </div>
  );
}
