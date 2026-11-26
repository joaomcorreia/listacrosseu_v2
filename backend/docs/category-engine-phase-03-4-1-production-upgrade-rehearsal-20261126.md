# ListAcrossEU Category Engine — Phase 03.4.1 Checkpoint

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`
Scope: readiness assessment for an authorized production SQLite backup and isolated upgrade rehearsal.

## Result: BLOCKED before production access

No production connection, database query, backup, transfer, migration, service operation, or production change was attempted. The approved local deployment/backup records show that the necessary restricted backup access is not provisioned.

The central backup readiness record states:

- The only documented SSH alias/account is the restricted `jcw-web-01` deploy identity; it must not be reused or expanded for backup work. Historical records also include public-key denial.
- No dedicated backup-only SSH account/key, out-of-band pinned production host key, or approved fixed streaming helper exists.
- The documented helper template has an empty allowlist and is not installed.
- The Netcup Restic repository is an uninitialized placeholder. Repository credentials/recovery escrow and production backup coverage are not ready.
- Prior partial inventory concerns a different host. `jcw-web-01` is the separate UpCloud staging context; Netcup production is documented as `server1.justcodeworks.eu`.

The user-authorized workflow cannot safely begin until an authorized Netcup administrator provisions and verifies the dedicated least-privilege backup-only channel, fixed operation/helper for a SQLite online backup of the confirmed active production database, strict host-key pinning, and a protected local transfer destination. No production credentials or secrets were read or displayed.

## Backup and rehearsal status

- No timestamped production backup directory or production database artifact was created under `I:\JCW-BACKUPS\ListAcrossEU\`.
- Existing verified backups were not read for modification or overwritten.
- No production backup hash, integrity check, or foreign-key check can be reported.
- No production-derived disposable copy exists; migrations 0058–0069 were not rehearsed against production data.
- No application compatibility services were started.
- The Phase 03.4 local-copy rehearsal remains as previously documented and does not satisfy this production-data requirement.

## Required access to resume

1. Netcup administrator provisions a dedicated non-deployment backup-only identity and key, with out-of-band verified host fingerprint and strict host-key checking.
2. Install/review a root-owned fixed helper that permits only the confirmed ListAcrossEU production SQLite online-backup operation, streams the artifact, reports status separately, and rejects arbitrary commands. Do not grant a shell or general sudo.
3. Confirm the active database path is linked to the production service through approved read-only configuration inspection; do not disclose connection secrets.
4. Confirm the Windows operator has protected write access to a unique destination under `I:\JCW-BACKUPS\ListAcrossEU\` and an isolated environment matching production Python/Django/SQLite where practical.

After provisioning, repeat the requested backup hash/integrity/FK checks, isolate a copy, rehearse 0058→0069 with outbound email/integrations disabled, verify data preservation and compatibility, and rehearse rollback by restoring a separate copy from the verified original backup. Remove any server-side temporary artifact only after successful transfer verification.

## Safety and readiness

Production remains untouched. Local active development database, source code, services, ports, Git history, and existing backups remain unchanged. No MFA enforcement was activated. No Category Engine implementation was started.

**Readiness: NO-GO / awaiting approved backup-only infrastructure access.** Do not substitute the restricted deploy identity or an undocumented historical database file.
