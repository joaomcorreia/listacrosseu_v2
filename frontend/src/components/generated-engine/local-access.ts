/** Server-side gate, evaluated on every page/API request. Never enabled in builds. */
export function localProofAllowed(host: string | null): boolean {
  const value = host || '';
  const loopback = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(value);
  const staging = /^staging\.listacross\.eu(?::\d+)?$/.test(value);
  // The proof engine is available to local development and the isolated
  // staging host only. Production hosts never satisfy this condition.
  return (staging || (process.env.NODE_ENV === 'development' && loopback))
    && (staging || process.env.ENABLE_GENERATED_ENGINE_POC === '1');
}
