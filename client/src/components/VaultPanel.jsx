import { Card, fmtBytes, BTN } from './ui.jsx';

export default function VaultPanel({ remember, onToggle, vault, onForget }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2" title="Encrypted with AES-256-GCM using a key that never leaves this browser">
          <input type="checkbox" checked={remember} onChange={(e) => onToggle(e.target.checked)} />
          <span className="text-sm text-zinc-100">Remember on this device</span>
        </label>
        {vault && (
          <button onClick={onForget} className={`shrink-0 ${BTN}`}>
            Forget
          </button>
        )}
      </div>
      {vault && (
        <div className="mono mt-2 text-[10px] text-zinc-500">
          {vault.restored && <div className="mb-1 text-emerald-300">Restored your session from the encrypted vault</div>}
          <div>
            encrypted · {fmtBytes(vault.bytes)} · saved {new Date(vault.savedAt).toLocaleTimeString()}
          </div>
        </div>
      )}
    </Card>
  );
}
