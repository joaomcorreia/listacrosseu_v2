# Production Translation Worker Preparation

This is a not-yet-activated production integration template. No Netcup path, user, environment file, secret, or service has been configured by this change. The checked-in repository contains no authoritative Netcup service convention; replace the explicit placeholders using the existing deployment's conventions before installation.

## Safeguards

`run_microsite_translation_worker` is the existing queue consumer. It uses the existing queue/lease, provider reservation, and owner-refresh-quota services. The service invocation uses `--continuous`; it runs in bounded cycles of at most 20 job batches or five minutes, polls at two seconds, and remains alive while idle. An exhausted budget pauses processing and is rechecked without sending another provider request. Provider failures stay terminal for that owner action; the worker does not automatically retry failed translations. `flock` prevents a second copy of this service on the same host from running concurrently, and the database lease plus claim token coordinates jobs across workers.

On `SIGTERM`, the worker stops claiming new jobs and lets its current bounded provider call finish (transport timeout: 45 seconds). The systemd stop timeout is 60 seconds. A claim interrupted before provider dispatch can be safely requeued; a stale claim after dispatch is marked `WorkerInterruptedUncertain` and is never automatically sent again. The owner may explicitly retry after reviewing the failure. This avoids silently duplicating a provider request whose result may have been lost during process shutdown.

Production now has an independent `MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED` gate. It is false by default. Generation, worker, and automatic-worker gates also remain false by default. Production platform limits default to zero requests and `$0.00`; setting only the authorization gate cannot enable provider work. The staging-only scoped command and staging rollout checks are unchanged. The local/staging automatic worker is not enabled or started by this code change.

The production queue consumer processes only jobs admitted by the existing owner-scoped queue and translation policy. Before production approval, confirm that production API enqueue paths remain owner-authorized and that the job's channel/scope is correct. No paid website translation path is added here.

## Secret and environment configuration

Create `/etc/listacrosseu/translation-worker.env` outside the repository, owned by root and readable only by the service account (normally mode `0600`; if the service user must read it directly, use a root-owned file with a narrowly assigned group and mode `0640`). Inject `OPENAI_API_KEY` there; never place it in the unit, command line, repository, web process environment, or journal. Keep provider credentials server-side and do not print the environment.

Use the production Django settings module and existing production `DATABASE_URL`/`DJANGO_SECRET_KEY` injection. The worker must point to the same production database and code release as the web app. Do not copy the local `.env` file. Keep these values false/zero until separately approved:

```ini
DJANGO_SETTINGS_MODULE=config.settings.production
MICROSITE_TRANSLATION_GENERATION_ENABLED=0
MICROSITE_TRANSLATION_WORKER_ENABLED=0
MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=0
MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED=0
MICROSITE_TRANSLATION_CREDITS_ENABLED=0
TRANSLATION_PRODUCTION_MAX_REQUESTS=0
TRANSLATION_PRODUCTION_MAX_COST_USD=0.00
AI_SUGGESTIONS_ENABLED=0
OPENAI_API_KEY=<provision-out-of-band; do-not-commit>
```

The file above is a variable checklist, not a ready-to-install file. Set the approved model, OpenAI endpoint, and other production environment values according to the existing server configuration. `STAGING_NOINDEX` must not be used as a production authorization switch.

## Unit template installation and operation

1. Confirm the actual application user/group, release directory, virtualenv path, database URL, writable paths, and current Netcup systemd conventions. Replace all `REPLACE` values in `systemd/listacrosseu-translation-worker.service.example`.
2. Install the environment file and unit using the server's approved configuration-management procedure. Validate the unit (`systemd-analyze verify`) before loading it. Do not enable it during preparation.
3. After separate production approval and configuration review, reload systemd, then start the unit explicitly. Do not enable boot startup until the operational approval specifically includes persistent automatic processing.

Commands after installation (not run by this preparation):

```sh
sudo systemctl start listacrosseu-translation-worker.service
sudo systemctl stop listacrosseu-translation-worker.service
sudo systemctl status listacrosseu-translation-worker.service
sudo journalctl -u listacrosseu-translation-worker.service --since '15 minutes ago'
```

Logs contain worker counts/errors only; do not add prompts, translated source text, credentials, authorization headers, or environment dumps. Alert on repeated restarts, budget stops, and sustained queue age. The web app remains independent and the worker has no listening port.

## Activation gates

Before the first production start, require an approved finite monthly request/cost ceiling, explicit production worker authorization, a confirmed production key and endpoint, verified outbound DNS/HTTPS from the service account, database backup/restore readiness, owner-refresh and credit policy review, queue scope review, and monitored rollback. The existing production rollout-manifest workflow is staging-only; production rollout approval semantics are not implemented by this change and require separate product/operations approval before broad generation.

## Stop and rollback

Stop with `systemctl stop`; verify the process is inactive and inspect its journal. For immediate fail-closed rollback, set the production authorization, automatic-worker, worker, and generation flags to `0`, set production request/cost caps to zero, then restart/stop the worker as needed to load the disabled settings. Preserve the translation database and reservation ledger; do not delete or reset jobs/reservations. Revert the unit/configuration through the existing deployment management process. Do not alter the web service or database to roll back the worker.
