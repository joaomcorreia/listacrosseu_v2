# ListAcrossEU Category Engine — Phase 03.6 Git Preservation Checkpoint

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`

## Preservation result

A local branch `checkpoint/pre-category-engine-20261126` was created from `main` at base commit `5b16a2f42c852500b94ec929da2d51e2ceb6aefc`. The reviewed, explicit staging path list is in `category-engine-phase-03-6-staging-allowlist-20261126.txt`. It covers the existing modified and untracked application source, tests, configuration templates, deployment examples, docs and migrations. It excludes two local artifacts listed below. Before the preservation commit, the staged tree will be checked against the path list, secret scan, migration hashes, and `git diff --cached --check`.

Secret scan used high-confidence private-key and common token patterns plus literal sensitive assignment heuristics over candidate text files. Eight heuristic matches were limited to test fixture password fields and translated UI text; no key header or common credential-token pattern was detected. No environment files, database files, customer media, caches, logs, production credentials or private configuration files are on the allowlist. `backend/.env`, `backend/.env.*`, `backend/.codex-recovery-*`, and `backend/media/` remain ignored.

Excluded and preserved in the working tree: `frontend/next-env.d.ts` (contains paths to a local generated Next build directory) and `backend/docs/category-engine-phase-03-1-worktree-inventory-20261125.csv` (workspace-specific audit inventory). They are intentionally not part of the preservation commit. Neither file was deleted or modified.

All migrations `backend/listings/migrations/0060_*.py` through `0069_*.py` are included byte-for-byte from the current workspace. No migration was regenerated or edited. Migration application is not part of this checkpoint.

## Branch and recovery procedure

The preservation commit on `checkpoint/pre-category-engine-20261126` is the recovery point. After its hash and clean staged-path verification, `feature/category-engine` is created directly at that commit. The current checkout can remain on the preservation branch if excluded local artifacts are still unstaged; branch creation does not remove them.

To inspect or return to the preservation point, use `git log --oneline --decorate` and `git switch checkpoint/pre-category-engine-20261126`. To continue Category Engine work after approval, use `git switch feature/category-engine`. To restore the complete pre-checkpoint worktree from Git, switch to the preservation branch and inspect `git status`; the two intentionally excluded local artifacts are not in the commit and remain as local files. For database recovery, use the separately verified Phase 03.2 backup and the isolated restore procedure recorded in the Phase 03.5 checkpoint; do not use Git as a database backup.

No push, merge, deployment, migration or production operation is authorized by this checkpoint. Production readiness remains separate and blocked as recorded in Phase 03.4.1. Existing unfinished MFA, approvals, MicroSite appearance/page ordering, claim/registration, translation and multilingual routing work is preserved in this WIP checkpoint; it is not a production release. Category Engine implementation remains unauthorized until approval of Phase 03.6 and Phase 04.

## Checkpoint metadata

Base commit: `5b16a2f42c852500b94ec929da2d51e2ceb6aefc`.
Preservation commit and feature branch commit IDs are recorded in the completion report and Git history after validation.