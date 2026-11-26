# ListAcrossEU workspace policy

- `C:\projects\listacrosseu-live-local-20261121` is the sole authoritative ListAcrossEU development directory.
- Never create another ListAcrossEU development directory or Git worktree. Preserve the existing inaccessible legacy worktree at `C:\Users\joao-\.codex\worktrees\step4h2-candidate\listacrosseu-live-local-20261121` for future reconciliation; do not delete or alter it.
- All future releases must originate from the authoritative workspace.
- Verify access to the authoritative workspace and report its Git branch, HEAD, and working-tree status before implementation.
- Preserve all existing work. Inspect status and current implementation before edits; do not clean, stash, reset, overwrite, merge, or commit unrelated changes.
- Do not apply migrations to an active database, publish categories automatically, access production, or restart services without explicit approval.
- Preserve nested `AGENTS.md` instructions; the frontend instructions remain in force for frontend work.

## Permanent Chrome profile policy

- `joao.correia.live@gmail.com` is the staff administration profile for Django Admin, moderation, and platform management.
- `cathedralsteel.gothicmetal@gmail.com` is for regular business owner testing only and has no staff privileges.
- Chrome profile identity and Django account identity are separate. The Chrome profile email identifies which browser profile to use; it is not required to match the email stored on the Django staff account.
- For staff actions, verify the authenticated Django username, account ID, active status, and staff permissions in the existing Joao Chrome profile. Use that existing staff account when confirmed; never change account email or permissions to make identities match.
- Always use the appropriate existing Chrome profile for the task.
- Never grant Cathedral Steel staff privileges to facilitate testing.
- Never switch, reset, or modify existing authentication sessions. Do not log out of either profile or change/reset passwords for verification.
