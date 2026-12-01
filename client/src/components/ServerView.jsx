import { useCallback, useEffect, useState } from 'react';
import { Card } from './ui.jsx';

// Plays the role of someone with full access to the backend database (an admin, or an attacker after a breach).
// Requests here are marked pgSilent: this console is not the applicant's device.
export default function ServerView({ form }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/server-view', { pgSilent: true });
      setData(await res.json());
      setError(null);
    } catch {
      setError('Server unreachable');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const clear = async () => {
    await fetch('/api/server-view', { method: 'DELETE', pgSilent: true });
    load();
  };

  // Search the entire server dataset for the applicant's real identifiers.
  const dump = data ? JSON.stringify(data.rows) : '';
  const norm = (s) => String(s ?? '').replace(/\s/g, '').toLowerCase();
  const probes = [
    ['Name', form.fullName], ['Aadhaar', form.aadhaar], ['PAN', form.pan], ['Phone', form.phone],
    ['Email', form.email], ['Pincode', form.pincode], ['Employer', form.employer], ['Exact loan amount', form.loanAmount],
    ['Loan purpose text', form.purpose],
  ].filter(([, v]) => v);
  const hits = probes.map(([k, v]) => [k, norm(dump).includes(norm(v))]);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Breach simulation" subtitle="Search everything the server stores for this applicant's real identity" className="lg:col-span-1">
        <ul className="space-y-1.5">
          {hits.map(([k, found]) => (
            <li key={k} className="flex items-center justify-between rounded-md bg-zinc-950 px-2.5 py-1.5 text-xs">
              <span className="text-zinc-300">{k}</span>
              <span className={found ? 'text-rose-300' : 'text-emerald-300'}>{found ? '✗ exposed' : '✓ not stored'}</span>
            </li>
          ))}
        </ul>
        {data && (
          <div className="mono mt-3 space-y-1 text-[11px] text-zinc-400">
            <div>records: {data.stats.total}</div>
            <div>distinct pseudonyms: {data.stats.pseudonyms}</div>
            <div>avg record size: {Math.round(data.stats.avgBytes)} B</div>
            <div>columns: {data.columns.join(', ')}</div>
          </div>
        )}
        <div className="mt-3 flex gap-2">
          <button onClick={load} className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700">Refresh</button>
          <button onClick={clear} className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700">Reset database</button>
        </div>
      </Card>

      <Card title="Server database (raw)" subtitle="SELECT * FROM requests; this is everything the backend knows" className="lg:col-span-2">
        {error && <p className="text-xs text-rose-300">{error}</p>}
        {data?.rows.length === 0 && <p className="text-xs text-zinc-500">No records yet. Run an eligibility check first.</p>}
        <div className="overflow-x-auto">
          <table className="mono w-full text-[11px]">
            <thead className="text-zinc-500">
              <tr>
                <th className="py-1 pr-2 text-left font-normal">#</th>
                {data?.columns.map((c) => <th key={c} className="py-1 pr-2 text-left font-normal">{c}</th>)}
              </tr>
            </thead>
            <tbody className="text-zinc-200">
              {data?.rows.map((r) => (
                <tr key={r.id} className="border-t border-zinc-800">
                  <td className="py-1 pr-2 text-zinc-500">{r.id}</td>
                  {data.columns.map((c) => <td key={c} className="py-1 pr-2">{String(r.payload[c])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
