export function createMemoryCache({ maxEntries = 500, now = () => Date.now() } = {}) {
  const store = new Map();
  const inFlight = new Map();

  function get(key) {
    const entry = store.get(key);
    return entry ? { ...entry, ageMs: now() - entry.fetchedAt } : null;
  }

  function set(key, value) {
    if (store.has(key)) store.delete(key);
    store.set(key, { value, fetchedAt: now() });
    while (store.size > maxEntries) {
      const oldestKey = store.keys().next().value;
      store.delete(oldestKey);
    }
  }

  async function getOrFetch(key, { freshMs, staleMaxMs = 24 * 3_600_000, loader }) {
    const hit = get(key);
    if (hit && hit.ageMs < freshMs) {
      return { value: hit.value, status: 'available', cached: true, fetchedAt: hit.fetchedAt };
    }
    if (inFlight.has(key)) {
      return inFlight.get(key);
    }

    const pending = (async () => {
      try {
        const value = await loader();
        const fetchedAt = now();
        set(key, value);
        return { value, status: 'available', cached: false, fetchedAt };
      } catch (error) {
        if (hit && hit.ageMs <= staleMaxMs) {
          return {
            value: hit.value,
            status: 'stale',
            cached: true,
            fetchedAt: hit.fetchedAt,
            fallbackReason: error?.code || error?.message || 'UPSTREAM_ERROR',
          };
        }
        throw error;
      }
    })();

    inFlight.set(key, pending);
    try {
      return await pending;
    } finally {
      inFlight.delete(key);
    }
  }

  function clear() {
    store.clear();
    inFlight.clear();
  }

  return { get, set, getOrFetch, clear, size: () => store.size };
}
