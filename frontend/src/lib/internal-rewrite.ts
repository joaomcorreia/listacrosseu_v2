const LOCAL_HOST_PATTERN = /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)$/i;

/**
 * Build a same-process Next rewrite destination without trusting a forwarded
 * HTTPS origin. The public request may be HTTPS while the local Next listener
 * is HTTP-only.
 */
export function internalRewriteUrl(requestUrl: string, pathname: string, search = ""): URL {
  const incoming = new URL(requestUrl);
  const port = incoming.port || process.env.PORT || "3000";
  const hostname = LOCAL_HOST_PATTERN.test(incoming.hostname) ? incoming.hostname : "127.0.0.1";
  const destination = new URL(`http://${hostname}${port ? `:${port}` : ""}`);
  destination.pathname = pathname;
  destination.search = search;
  return destination;
}
