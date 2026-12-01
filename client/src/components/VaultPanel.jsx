import { Card, fmtBytes } from './ui.jsx';

export default function VaultPanel({ remember, onToggle, vault, onForget }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <label className="flex cursor-pointer items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={remember} onChange={(e) => onToggle(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold text-zinc-100">🔐 Remember on this device</span>
            <span className="block text-[11px] text-zinc-500">
              Encrypted with AES-256-GCM. The key is non-extractable and never leaves this browser. Raw statements are never saved.
            </span>
          </span>
        </label>
        {vault && (
          <button onClick={onForget} className="shrink-0 rounded-md bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700">
            Forget
          </button>
        )}
      </div>
      {vault && (
        <div className="mono mt-2 rounded-md bg-zinc-950 px-2.5 py-2 text-[10px] text-zinc-500">
          {vault.restored && <div className="mb-1 text-emerald-300">✓ Restored your session from the encrypted vault</div>}
          <div>
            on disk: {fmtBytes(vault.bytes)} ciphertext · saved {new Date(vault.savedAt).toLocaleTimeString()}
          </div>
          {vault.preview && <div className="truncate text-zinc-600">{vault.preview} …</div>}
        </div>
      )}
    </Card>
  );
}
