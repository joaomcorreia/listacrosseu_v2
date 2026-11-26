# Claim Rate Limiting

Claim creation, new-listing registration and verification resend use fixed-window counters in the existing `RegistrationGuard` table. The rows store only keyed HMAC identifiers, the window start and count. `select_for_update()` serializes updates across the three Gunicorn workers using the shared application database. Database errors propagate and fail the request; they never fall back to an unthrottled request.

## Production requirements

- Apply the additive `listings.0062_registrationguard_shared_throttle` migration together with the pending `0061_businessclaimrequest_private_draft` migration during an approved release. Neither migration has been applied by this work.
- Keep every Gunicorn worker on the same production database and identical `DJANGO_SECRET_KEY` so throttle identifiers are shared and stable.
- Set `DJANGO_DEBUG=0` and `DJANGO_NUM_PROXIES=1`. Production settings reject other proxy counts.
- Bind Gunicorn only to the local Nginx upstream; do not expose the backend port directly to the internet.
- Configure Nginx real-IP handling to trust `CF-Connecting-IP` only from Cloudflare's current published IPv4/IPv6 ranges. For requests reaching Nginx, overwrite—not append or pass through—the incoming `X-Forwarded-For` header with Nginx's verified `$remote_addr` before proxying to Gunicorn. For direct non-Cloudflare requests, `$remote_addr` must remain the actual client address.
- Keep Cloudflare/Nginx address-range updates and origin firewall rules operationally current. If the forwarded header is missing or invalid, the application falls back to `REMOTE_ADDR`, which may group requests under the proxy address but does not trust a caller-supplied address.

Limits remain 12 claim/registration requests per IP per hour, 5 authenticated claim requests per account per hour, and 10 verification-resend requests per IP per hour. Existing per-email registration serialization and resend cooldowns remain in place. The request limits count attempts, including invalid submissions.

## Generated-website contact forms

Public Generated Website contact submissions use the same `RegistrationGuard`
database table, not Django's process-local default cache. Limits are 10 attempts
per client IP per hour across all sites, 3 attempts per client and recipient per
15 minutes, and 30 attempts per recipient across all clients per hour. Recipient
identifiers are normalized and stored only as scope-specific keyed HMACs; raw
email addresses are not written to throttle rows. A rate-limit response is
generic and does not reveal which limit was reached.

Every Gunicorn worker must use the same database and `DJANGO_SECRET_KEY`, and
the `0062_registrationguard_shared_throttle` schema migration must be applied
before enabling this endpoint in production. Keep `DJANGO_NUM_PROXIES=1` only
with the documented trusted Cloudflare-to-Nginx setup: Nginx must replace the
incoming forwarded-address header with a verified client address. Requests
with untrusted or missing forwarded headers fall back to `REMOTE_ADDR`.

Attempts are counted before field validation (after the honeypot check), so
repeated malformed payloads cannot bypass the delivery limits. Monitor generic
429 responses for throttling and 503 responses for shared-database or mail
availability; responses do not expose rate-limit keys or recipient addresses.

If the shared database cannot reserve a rate-limit attempt, the endpoint returns
a generic temporary-unavailable response and sends no email. Do not configure a
process-local cache fallback; restore database availability instead.
