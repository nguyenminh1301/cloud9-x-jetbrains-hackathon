/** Read a JSON value from localStorage; a missing, unreadable or wrongly shaped value gives the fallback. */
export function readJson<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    const value: unknown = JSON.parse(raw)
    return valid(value) ? value : fallback
  } catch {
    return fallback
  }
}

/** Store a JSON value in localStorage; a full or blocked store is ignored because preferences are optional. */
export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be full or disabled; the app works without saved preferences.
  }
}
