export function formatByteRate(bytesPerSec?: number): string {
  const rate = bytesPerSec ?? 0;
  if (rate <= 0) return '0 B/s';
  if (rate < 1024) return `${Math.round(rate)} B/s`;
  if (rate < 1024 * 1024) return `${(rate / 1024).toFixed(rate < 10240 ? 1 : 0)} KB/s`;
  return `${(rate / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function isWithinHours(
  iso: string | undefined,
  hours: number,
  nowMs: number = Date.now(),
): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return nowMs - ts <= hours * 3600 * 1000;
}

export function readStoredJson<T>(
  key: string,
  fallback: T,
  validate?: (value: unknown) => value is T,
  legacyKey?: string,
): T {
  try {
    const raw =
      window.localStorage.getItem(key) ??
      (legacyKey ? window.localStorage.getItem(legacyKey) : null);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function writeStoredJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota / private mode errors
  }
}
