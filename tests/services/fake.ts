/** Storage in memory, that can be looked at and begun from. */
export function memory(from: Record<string, string> = {}): Storage & { dump(): Record<string, string> } {
  const m = new Map(Object.entries(from));
  return {
    getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k), clear: () => m.clear(), key: () => null,
    get length() { return m.size; }, dump: () => Object.fromEntries(m),
  };
}
