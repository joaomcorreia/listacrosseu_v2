# V2 post-launch bugfix 004: dispose unused server fetch bodies

When server-side proxy/rendering code rejects a non-success backend response without reading its body, the response body is now explicitly cancelled. This prevents unread upstream response streams from accumulating across error paths. Successful responses and error responses deliberately parsed as JSON keep their existing behavior.

The shared `discardFetchResponseBody` helper is best-effort because the response may already have closed. A Node regression test checks the helper and representative sitemap and listings proxy error paths. No API contract or user-visible error response changes.
