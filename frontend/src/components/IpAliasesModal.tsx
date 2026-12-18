import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Tag, Trash2, X } from 'lucide-react';

interface IpAliasesModalProps {
  open: boolean;
  onClose: () => void;
}

export function IpAliasesModal({ open, onClose }: IpAliasesModalProps) {
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [ipInput, setIpInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoading(true);
    fetch('/api/aliases')
      .then(async (res) => {
        if (!res.ok) throw new Error('Fehler beim Laden der IP-Namen');
        return (await res.json()) as { aliases?: Record<string, string> };
      })
      .then((data) => {
        setAliases(data.aliases ?? {});
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unbekannter Fehler');
      })
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch('/api/aliases', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: ipInput.trim(), name: nameInput.trim() }),
      });
      const data = (await res.json()) as {
        aliases?: Record<string, string>;
        detail?: string;
      };
      if (!res.ok) {
        throw new Error(data.detail || 'Speichern fehlgeschlagen');
      }
      setAliases(data.aliases ?? {});
      setIpInput('');
      setNameInput('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ip: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/aliases/${encodeURIComponent(ip)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Löschen fehlgeschlagen');
      const data = (await res.json()) as { aliases?: Record<string, string> };
      setAliases(data.aliases ?? {});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
    }
  };

  const entries = Object.entries(aliases);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1220] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Eigene IP-Namen &amp; Aliase
              </h2>
              <p className="text-xs text-slate-400">
                Ordne externen IPs (z. B. Tailscale-Clients) feste Namen zu.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="flex flex-col gap-2.5 border-b border-slate-800/80 bg-slate-900/40 px-5 py-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              IP-Adresse
            </label>
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="z. B. 100.78.235.86"
              required
              className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 font-mono-tech text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Name / Alias
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="z. B. handy-thorsten"
              required
              maxLength={80}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500/60 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:border-cyan-400/70 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Speichern</span>
          </button>
        </form>

        {error && (
          <div className="border-b border-rose-500/30 bg-rose-500/10 px-5 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <p className="text-xs text-slate-400">Lade Einträge…</p>
          ) : entries.length === 0 ? (
            <p className="text-xs text-slate-400">
              Noch keine eigenen IP-Namen hinterlegt.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-slate-950/50">
              {entries.map(([ip, name]) => (
                <div
                  key={ip}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-100">
                      {name}
                    </div>
                    <div className="font-mono-tech text-[11px] text-slate-400">
                      {ip}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIpInput(ip);
                        setNameInput(name);
                      }}
                      title="Bearbeiten"
                      className="cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-cyan-300"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(ip)}
                      title="Löschen"
                      className="cursor-pointer rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
