# ListAcrossEU workspace policy

- `C:\projects\listacrosseu-live-local-20261121` is the sole authoritative ListAcrossEU development directory.
- Never create another ListAcrossEU development directory or Git worktree. Preserve the existing inaccessible legacy worktree at `C:\Users\joao-\.codex\worktrees\step4h2-candidate\listacrosseu-live-local-20261121` for future reconciliation; do not delete or alter it.
- All future releases must originate from the authoritative workspace.
- Verify access to the authoritative workspace and report its Git branch, HEAD, and working-tree status before implementation.
- Preserve all existing work. Inspect status and current implementation before edits; do not clean, stash, reset, overwrite, merge, or commit unrelated changes.
- Do not apply migrations to an active database, publish categories automatically, access production, or restart services without explicit approval.
- Preserve nested `AGENTS.md` instructions; the frontend instructions remain in force for frontend work.
