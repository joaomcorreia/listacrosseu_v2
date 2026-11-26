# Category Engine — Phase 05.3 Controlled Translation Application

Date: 2026-11-26  
Workspace: `C:\projects\listacrosseu-live-local-20261121`  
Branch: `feature/category-engine`  
HEAD: `69918f8b36a5845ace4ea0a78dbf40c96da2b650`

## Backup and dry run

- Active local database: `backend/.codex-recovery-02b-test.sqlite3`, selected by `backend/run_local_backend.ps1`.
- Fresh SQLite backup: `I:\JCW-BACKUPS\ListAcrossEU\phase05-3-controlled-translations-20261126T100229350633Z\active-local.sqlite3`.
- SHA-256: `86c80be03669b29bd21e2ba659a741e2c9935fe1eea729ddb170bda60ef8ee0f`.
- Backup integrity check: `ok`; foreign-key violations: 0; 726 categories, 261 aliases, 452 imported candidates and 61 pending candidates.
- A rollback-only transaction rehearsed 2,990 name writes across 598 Category records. It produced expected coverage of 718 names per secondary language and then rolled back. Post-rollback snapshots confirmed no names, slugs, aliases, business assignments, or candidate statuses had changed.

## Applied updates

Applied **2,990 localized category names** from the Phase 05.2 inventory to missing locale keys only. The 745 earlier proposals were retained. Existing localized names were never overwritten. Translation processing did not use customer website credits or a paid translation service.

The 86 slug-conflict rows were assessed separately. **82 unambiguous conflict rows received name-only updates**; their proposed slugs were not applied. The four remaining conflict rows belong to ambiguous category 139 and were left pending, along with the other locales for that category.

The following eight categories remain without newly applied names pending scope or label decisions (40 locale rows): IDs 139, 199, 252, 253, 259, 260, 261, and 263. Their proposed names and slugs remain in the staged inventory with exception status.

## URL, assignment, visibility, and search verification

- No `slug` or `localized_slugs` fields changed. Compared with the verified backup, every category ID and effective URL slug is identical. The 3,004 localized slug proposals that would replace a current fallback route remain staged for a later redirect/canonical plan.
- Alias records, primary business category IDs, additional-category assignments, and all category import candidate statuses match the backup.
- Django API checks through the same `/api/listings/all-categories/` endpoint used by the owner autocomplete found the newly applied PT, NL, FR, DE, and ES names. An existing alias remained searchable.
- Restricted and unpublished categories remained absent from public autocomplete results.
- The known existing `pizzeria` URL collision remains unchanged: the lookup returns category IDs 24 and 207 in NL, FR, DE, and ES. No route was altered to resolve it.

## Final database state

- Canonical categories: 726.
- Stored localized names: 718 each in PT-PT, NL, FR, DE, and ES; the remaining eight categories are the pending ambiguity set above.
- Localized slugs: unchanged from the backup; the proposed slugs remain staged in the Phase 05.2 inventory.
- Aliases: 261, unchanged.
- Businesses: 12,578; primary and additional category assignments unchanged.
- Category candidates: 452 imported; 61 pending, unchanged.
- SQLite integrity: `ok`; foreign-key violations: 0.

No category merges, alias imports, production access, migrations, or generated website changes occurred. Phase 05.3 is checkpointed. Stop before localized slug application or any further translation updates and await approval.
