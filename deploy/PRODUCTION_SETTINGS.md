# Production Django Settings

Use `DJANGO_SETTINGS_MODULE=config.settings.production`. Production settings
force `DJANGO_DEBUG=0` before loading shared settings, so the development
`.env` file is not loaded and development defaults are not used to authorize
features.

## Required deployment configuration

- `DJANGO_SECRET_KEY`: inject securely through the existing service environment.
- `DJANGO_ALLOWED_HOSTS`: explicit comma-separated hostnames.
- `DJANGO_CSRF_TRUSTED_ORIGINS`: explicit HTTPS origins.
- `DATABASE_URL`: the intended production database connection.
- `DJANGO_NUM_PROXIES=1`: required for the documented sanitized single-hop
  proxy setup; Nginx must overwrite the forwarded client-address header.

`DJANGO_DEBUG` may be omitted or set to a recognized boolean; production always
forces it off. A malformed value stops settings loading.

## Sensitive feature opt-ins

All three features default off. The similarly named development variables do
not enable them in production. Enable only through an explicit, reviewed
production environment change:

- `PRODUCTION_EXPOSE_PUBLIC_DEBUG_ENDPOINTS=1`
- `PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR=1`
- `PRODUCTION_GENERATED_WEBSITES_ENABLED=1`
- `NEXT_PUBLIC_PRODUCTION_GENERATED_WEBSITES_ENABLED=1` (frontend build-time gate)
- `NEXT_PUBLIC_PRODUCTION_CUSTOMER_GENERATED_WEBSITES_ENABLED=1` (frontend build-time gate)

Do not enable public debug endpoints without a separate endpoint-level security
review. Enabling generated websites does not authorize translation generation
or worker processing; those controls and their budgets remain independent.
Production frontend builds ignore the development-only `ENABLE_VISUAL_HOMEPAGE_EDITOR`,
`NEXT_PUBLIC_GENERATED_WEBSITES_ENABLED`, and
`NEXT_PUBLIC_CUSTOMER_GENERATED_WEBSITES_ENABLED` variables. The visual editor
uses `PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR` in both Django and Next.js.

Normal public MicroSites, business claims, and owner dashboard functionality
are not controlled by these three feature flags.
