/** Short-lived public data only. Never retains data across server requests. */
export function browserResource<T>(load: () => Promise<T>, ttl = 30_000) {
  let pending: Promise<T> | undefined;
  let cached: { value: T; expires: number } | undefined;
  return () => {
    if (typeof window === 'undefined') return load();
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value);
    if (pending) return pending;
    pending = load().then(value => { cached = { value, expires: Date.now() + ttl }; return value; }).finally(() => { pending = undefined; });
    return pending;
  };
}
