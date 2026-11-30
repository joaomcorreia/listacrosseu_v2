# Pre-generated sitemap generation runbook

## Storage and service contract

- Persistent root: `/var/www/listacross.eu/shared/sitemaps`; never place generations under a versioned release.
- The Django command renders the existing ten sitemap classes sequentially. The index lists exactly the current ten public shard paths and uses the configured canonical site origin.
- `regenerate.request` is atomically replaced by post-commit signals for publication, moderation, taxonomy/location, published translation readiness, blog and landing-page changes. The path unit runs the generator; a 30-second quiet window coalesces imports. The generator does not alter this marker, so it cannot trigger itself.
- A 15-minute timer is the recovery fallback. The management command also holds a nonblocking file lock. If the marker changes during generation, the candidate snapshot is discarded and regeneration retries within a bounded runtime.
- XML is parsed and checked for expected root, same-site absolute locations, duplicate URLs, the 50,000-entry/50 MiB protocol limits, and canonical trailing-slash behavior. A candidate is not published unless all ten shards and the index pass.
- Each complete generation is immutable. A same-filesystem symlink replacement switches `current` atomically. Failed generation leaves the previous target active. Retention keeps the current and two newest valid generations.
- Status is written to `state/status.json`: last attempt, last success, generation ID, counts, total URLs, output bytes, elapsed time, CPU time, peak RSS, retained count, and sanitized failure stage/type. Journald includes the same operational summary without listing/customer content.

## Resource isolation

The oneshot service runs sequentially as the existing application user, with a lock, `Nice=10`, idle I/O scheduling and low CPU/I/O weights. It has no provider, email or translation-worker code path. Do not set a hard memory cap until the isolated production-data measurement supports one. The unit must use the exact candidate venv path installed alongside the candidate; the example path must be updated for that release.

## Nginx and Cloudflare validation

Install the provided location snippet only in an isolated Nginx instance/config. Confirm `nginx -t`, and serve through a private Unix socket. The allowlist deliberately excludes `/sitemap-priority.xml`, which stays with Next.js. The legacy business-slugs URL redirects to the current businesses shard.

Test the live public hostname before activation only for baseline headers. For the isolated origin, verify status, content type, cache headers, body checksum and response time. After any separately approved production activation, verify Cloudflare `CF-Cache-Status`, `Age`, and `Cache-Control` on repeated requests; purge only sitemap URLs if required. Cloudflare settings are not changed by this candidate.

## Acceptance checks

1. On a restored production database copy, compare baseline and candidate URL sets/counts across all ten shards. Eligibility must match; permitted canonical-only URL corrections are the known static and priority trailing-slash entries. Explain every other count or membership difference.
2. Confirm unpublishing and moderation changes create a marker after transaction commit, batch changes coalesce, and a draft-only translation update does not trigger a publish-ready sitemap refresh.
3. Inject renderer, malformed XML and file-switch failures; verify `current` remains the previous valid generation and failure status is updated.
4. Benchmark cold generation wall time, CPU, peak RSS and disk bytes; benchmark Nginx cold/warm responses over the private socket. Compare against production baseline: index 3.6 s; businesses 8.04 s; total ten shards 19,905 URLs.
5. Check every shard URL count, XML parse, canonical URL, localization and Cloudflare behavior. Existing eligibility rules remain owned by `listings.sitemaps` and `public_businesses`.
6. No migrations are required. No production Nginx route, Cloudflare rule, public traffic, database or service is changed during preparation.

## Change-trigger contract

The backend signal writes only a timestamp and random nonce to the marker after commit, with a shared file lock and five-second coalescing. Replacing the marker is the only watched operation; the generator never removes or writes it. The systemd path unit watches `PathChanged`, not existence, so startup/cleanup cannot self-trigger. Repeated changes replace the same marker; the service waits for a quiet interval and discards a candidate if the marker changes while XML is being rendered.
