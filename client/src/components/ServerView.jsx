import { useCallback, useEffect, useState } from 'react';
import { Card, Pill, BTN, EMPTY } from './ui.jsx';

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
    <div className="space-y-4">
      <Card title="7 · Breach simulation" subtitle="The server database, searched for this applicant's real identifiers">
        <ul className="grid gap-x-8 gap-y-1.5 sm:grid-cols-3">
          {hits.map(([k, found]) => (
            <li key={k} className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">{k}</span>
              <Pill className={found ? 'text-rose-300' : 'text-emerald-400'}>{found ? 'exposed' : 'not stored'}</Pill>
            </li>
          ))}
        </ul>
        {data && (
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
            <Stat k="Records" v={data.stats.total} />
            <Stat k="Distinct pseudonyms" v={data.stats.pseudonyms} />
            <Stat k="Avg record size" v={`${Math.round(data.stats.avgBytes)} B`} />
            <Stat k="Columns" v={data.columns.length} />
          </div>
        )}
        <div className="mt-3 flex gap-2">
          <button onClick={load} className={BTN}>Refresh</button>
          <button onClick={clear} className={BTN}>Reset database</button>
        </div>
      </Card>

      <Card title="7 · Server database" subtitle="Everything the server stores">
        {error && <p className="text-xs text-rose-300">{error}</p>}
        {data?.rows.length === 0 && <p className={EMPTY}>No records yet · run an eligibility check first</p>}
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

const Stat = ({ k, v }) => (
  <div>
    <div className="text-[11px] uppercase tracking-wide text-zinc-500">{k}</div>
    <div className="mono mt-0.5 text-zinc-100">{v}</div>
  </div>
);
