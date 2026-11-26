# MicroSite Translation Strict Schema Identifier Checkpoint — 2026-11-26

## Scope and result

Fixed the confirmed Structured Outputs HTTP 400 cause: internal translation field keys are JSON-encoded paths such as `["business","type"]`, which are invalid as strict schema property names. Provider batches now use deterministic, sorted temporary identifiers (`field_0001`, `field_0002`, ...). The request schema, prompt example, and serialized source fields contain only those temporary identifiers. Responses are checked for duplicate JSON object keys and an exact expected temporary-key set before values are mapped back to unchanged internal keys.

Existing per-field validation, protected literal checks, source fingerprint behavior, translation persistence, owner edits, and credit accounting were not changed. No identifiers or database structures were changed.

## Verification

- Translation regression suites: 36 tests passed (`tests_translation_batch_optimization`, `tests_generated_engine_translation`, `tests_per_field_translation`, `tests_translation_provider_transport`).
- Follow-up focused structured response suite after deterministic-order coverage: 4 tests passed.
- All provider behavior was mocked. No provider request, budget change, migration, or active translation database write was performed.
- Existing reconciliation test confirms the valid owner-edited translation is preserved.

## Safety / next action

Stop here before any translation request. The owner must explicitly authorize a later provider retry. The previous provider allowance and the failed Portuguese job were not modified by this fix.

## Files in this change

- `backend/listings/services/ai_suggestions.py`
- `backend/listings/tests_translation_batch_optimization.py`
- `backend/listings/tests_generated_engine_translation.py`
