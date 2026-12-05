import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { classifyForm } from './privacy/classifier.js';
import { planAll, deviceContext } from './privacy/policy.js';
import { ageFromDob, buildMinimalPayload, regionFromPincode, laplaceNoise, SAVINGS_EPSILON, SAVINGS_SENSITIVITY } from './privacy/transforms.js';
import { rankOffers } from './privacy/ranking.js';
import { record } from './privacy/ledger.js';
import { enqueue, flush, queueSize } from './privacy/offlineQueue.js';
import { saveVault, loadVault, clearVault, vaultPreview } from './privacy/vault.js';
import VaultPanel from './components/VaultPanel.jsx';
import { AI_FIELDS, detect, onStatus, purposeCategory } from './privacy/aiDetector.js';
import ApplicantForm from './components/ApplicantForm.jsx';
import StatementPanel from './components/StatementPanel.jsx';
import ExecutionMap from './components/ExecutionMap.jsx';
import { TransformTrail, Offers } from './components/Offers.jsx';
import LedgerPanel, { LedgerSummary } from './components/LedgerPanel.jsx';
import ServerView from './components/ServerView.jsx';
import Menu from './components/Menu.jsx';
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
  purpose: 'Surgery for my father Ramesh Rao at Apollo Hospital in Hyderabad',
};
// Every field starts empty; the sample values are shown only as faded example placeholders.
const EMPTY = Object.fromEntries(Object.keys(SAMPLE).map((k) => [k, '']));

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
  const [queued, setQueued] = useState(0);
  const [remember, setRemember] = useState(() => {
    try { return localStorage.getItem('pg.remember') === '1'; } catch { return false; }
  });
  const [vault, setVault] = useState(null); // { savedAt, bytes, preview, restored? }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const workerRef = useRef(null);

  const online = netOnline && !simOffline;
  const refreshQueue = useCallback(() => queueSize().then(setQueued), []);

  // ---------- encrypted local vault ----------
  const [vaultReady, setVaultReady] = useState(false); // never auto-save before the restore attempt finishes

  useEffect(() => {
    refreshQueue();
    loadVault()
      .then(async (v) => {
        if (!v) return;
        setForm({ ...EMPTY, ...v.data.form });
        if (v.data.features) setFeatures(v.data.features);
        if (v.data.statement) setStatement(v.data.statement);
        setVault({ savedAt: v.savedAt, bytes: v.bytes, preview: await vaultPreview(), restored: true });
      })
      .finally(() => setVaultReady(true));
  }, [refreshQueue]);

  useEffect(() => {
    if (!remember || !vaultReady) return;
    const t = setTimeout(async () => {
      // Only the computed features are saved, never the raw statement.
      const saved = await saveVault({ form, features, statement });
      setVault((v) => ({ ...saved, preview: null, restored: v?.restored }));
      const preview = await vaultPreview();
      setVault((v) => ({ ...v, preview }));
    }, 600);
    return () => clearTimeout(t);
  }, [remember, vaultReady, form, features, statement]);

  const toggleRemember = async (on) => {
    setRemember(on);
    try { localStorage.setItem('pg.remember', on ? '1' : '0'); } catch { /* preference only */ }
    if (!on) { await clearVault(); setVault(null); }
  };

  const forgetDevice = async () => {
    await clearVault();
    setVault(null);
    setForm(EMPTY);
    setFeatures(null);
    setStatement(null);
    setMinimal(null);
    setResult(null);
  };

  useEffect(() => {
    const up = () => setNetOnline(true);
    const down = () => setNetOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  // ---------- on-device AI PII detection (free-text fields only) ----------
  const [ai, setAi] = useState({});
  const [aiStatus, setAiStatus] = useState({ state: 'idle' });
  useEffect(() => onStatus(setAiStatus), []);
  const aiInput = JSON.stringify(AI_FIELDS.map((f) => form[f] ?? ''));
  useEffect(() => {
    const texts = Object.fromEntries(AI_FIELDS.map((f) => [f, form[f] ?? '']));
    if (!Object.values(texts).some((t) => t.trim())) return setAi({});
    let stale = false;
    const t = setTimeout(() => detect(texts).then((r) => !stale && setAi(r)).catch(() => {}), 350);
    return () => { stale = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiInput]);

  // ---------- local computation ----------
  const classes = useMemo(() => classifyForm(form, ai), [form, ai]);
  const device = useMemo(() => deviceContext(online), [online]);
  const plan = useMemo(() => planAll(device), [device]);
  const age = ageFromDob(form.dob);
  const obligations = features ? features.statementEmi + (Number(form.otherEmi) || 0) : null;
  const foir = features?.monthlyIncome ? obligations / features.monthlyIncome : null;

  // Live preview of the request body, built on the device as the form changes. Nothing is sent.
  const [preview, setPreview] = useState(null);
  const missing = [
    !features?.monthlyIncome && 'a bank statement',
    age == null && 'date of birth',
    !form.pincode && 'pincode',
    !form.loanAmount && 'loan amount',
  ].filter(Boolean);
  useEffect(() => {
    if (missing.length) return setPreview(null);
    let stale = false;
    const t = setTimeout(() => buildMinimalPayload({ form, features, age, foir }).then((m) => !stale && setPreview(m)), 250);
    return () => { stale = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, features, age, foir, missing.length]);

  const runWorker = useCallback((msg) => {
    setAnalyzing(true);
    setAnalysisError(null);
    workerRef.current?.terminate();
    const worker = new Worker(new URL('./workers/analyze.worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (e) => {
      setAnalyzing(false);
      // Differential-privacy noise is drawn ONCE per analysed statement and reused for every request,
      // so a server can't average repeated queries to strip it off.
      if (e.data.ok) setFeatures({ ...e.data.features, savingsNoise: laplaceNoise(SAVINGS_SENSITIVITY, SAVINGS_EPSILON) });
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
      const { rows, otherText, pages, reconciled } = await extractPdfStatement(buffer, password);
      setLockedPdf(null);
      setStatement({ name, bytes: buffer.byteLength, kind: 'PDF', pages, reconciled });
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
    if (!res.ok) {
      const err = new Error((data.errors ?? ['Request rejected']).join('; '));
      err.permanent = res.status >= 400 && res.status < 500; // a 4xx won't succeed on retry; 5xx might
      throw err;
    }
    return data;
  }, []);

  const queueJob = async (payload, baseline, why) => {
    await enqueue({ payload, baseline });
    record({ url: '/api/eligibility', method: 'POST', body: JSON.stringify(payload), label: `Queued: ${why} (already minimized)`, status: 'queued' });
    refreshQueue();
  };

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
    if (!features.monthlyIncome) return setError('No income found in this statement, so eligibility cannot be computed.');
    if (age == null || !form.employment || !form.pincode || !form.loanAmount) return setError('Fill date of birth, employment type, pincode and loan amount.');
    setBusy(true);
    try {
      const m = await buildMinimalPayload({ form, features, age, foir });
      setMinimal(m);
      // What a conventional app would upload: the full profile plus the raw statement file.
      const baseline = byteSize(JSON.stringify(form)) + (statement?.bytes ?? 0);

      if (!online) return await queueJob(m.payload, baseline, 'offline');

      // Rates are public; the service worker serves the last known copy when the network is down.
      fetch('/api/market-rates', { pgLabel: 'Market rates (no user data)' })
        .then((x) => x.json())
        .then(setRates)
        .catch(() => {});
      try {
        applyServerResult(await sendEligibility({ payload: m.payload, baseline }));
      } catch (e) {
        if (e.permanent) throw e;
        // Network dropped or server unreachable: keep working, retry automatically.
        await queueJob(m.payload, baseline, 'network unavailable');
        setError('Network unavailable: request queued (minimized) and will be sent automatically.');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Flush the queue when we come back online, and keep retrying while anything is pending.
  useEffect(() => {
    if (!online || queued === 0) return;
    const tryFlush = () =>
      flush(sendEligibility).then((results) => {
        refreshQueue();
        if (results.length && features) {
          applyServerResult(results.at(-1));
          setError(null);
        }
      });
    tryFlush();
    const timer = setInterval(tryFlush, 8000);
    return () => clearInterval(timer);
  }, [online, queued, sendEligibility, applyServerResult, features, refreshQueue]);

  const aiCount = Object.values(ai).flat().length;
  const values = {
    aiPii:
      aiStatus.state === 'ready'
        ? `${aiCount} entities found · ${aiStatus.ms ?? 0} ms`
        : aiStatus.state === 'loading'
          ? `loading model ${aiStatus.pct ?? 0}%`
          : aiStatus.state === 'error' ? `unavailable: ${aiStatus.error}` : null,
    purposeCategory: form.purpose ? purposeCategory(form.purpose) : null,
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
      <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="cursor text-base font-bold tracking-tight">
              <span className="text-zinc-500">root@device:~$ </span>PrivacyGate
            </h1>
            <p className="text-[11px] text-zinc-500">Your data stays home. Only the answer travels.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <LedgerSummary onOpen={() => window.dispatchEvent(new CustomEvent('pg-jump', { detail: 'ledger' }))} />
            <span className={`mono italic ${online ? 'text-emerald-300' : 'text-amber-300'}`}>
              ● {online ? 'online' : 'offline'}
              {queued > 0 && ` · ${queued} queued`}
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-400">
              <input type="checkbox" checked={simOffline} onChange={(e) => setSimOffline(e.target.checked)} />
              Simulate offline
            </label>
          </div>
        </div>
        <Menu
          tab={tab}
          setTab={setTab}
          available={new Set(['profile', 'statement', 'execution', 'sent', 'offers', 'ledger', 'server'])}
        />
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        {tab === 'device' ? (
          // One column in menu order (1-6), so scrolling and the menu always move together.
          <div className="space-y-4">
            <VaultPanel remember={remember} onToggle={toggleRemember} vault={vault} onForget={forgetDevice} />
            <ApplicantForm form={form} setForm={setForm} classes={classes} aiStatus={aiStatus} examples={SAMPLE} onSample={() => setForm(SAMPLE)} />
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
            <button
              onClick={checkEligibility}
              disabled={busy}
              className="w-full border border-emerald-400 bg-emerald-400 px-4 py-2.5 text-left text-sm font-bold text-zinc-950 [text-shadow:none] hover:bg-zinc-950 hover:text-emerald-400 disabled:opacity-50"
            >
              $ {busy ? 'Checking…' : online ? 'Check eligibility privately' : 'Queue eligibility check (offline)'}
            </button>
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <ExecutionMap plan={plan} values={values} />
            <TransformTrail preview={preview} sent={minimal} missing={missing} baseline={byteSize(JSON.stringify(form)) + (statement?.bytes ?? 0)} />
            <Offers result={result} inputs={{ monthlyIncome: features?.monthlyIncome, obligations, foir, age, loanAmount: form.loanAmount, tenure: form.tenure }} />
            <LedgerPanel />
          </div>
        ) : (
          <ServerView form={form} />
        )}
      </main>
    </div>
  );
}
