# Reusable isolated release procedure for this workspace

The authoritative ListAcrossEU workspace has unrelated uncommitted work and must not be cleaned, stashed, reset, or switched. Use an alternate Git index to assemble a release commit whose parent is the exact production baseline.

1. Record `git status --short --branch`, `git rev-parse HEAD`, and the target baseline commit. Do not stage from the ordinary index.
2. Fetch the exact authorized baseline object from the private repository; verify its full SHA and repository identity.
3. Set `GIT_INDEX_FILE` to a uniquely named file under `.git` and seed it with `git read-tree <baseline>`.
4. Materialize only reviewed files from the baseline into a separate temporary overlay. Apply the approved patch there; never copy whole working-tree files when they contain unrelated edits.
5. Run diff, secret, and path-scope checks against the baseline. Stage only the exact approved paths into the alternate index with `git --git-dir=.git --work-tree=<overlay> add -- <paths>` (or update-index from reviewed blobs).
6. Create the tree with `git write-tree`, then create the application commit with `git commit-tree <tree> -p <baseline>`. The ordinary HEAD, index, and working tree remain unchanged.
7. Verify the commit parent and changed-path list. Push only the dedicated release branch after the source review is complete. Keep CI workflow-only changes on a separate control branch/commit.
8. Remove only the uniquely named temporary index and overlay after the remote candidate and CI artifact are verified; preserve all ordinary workspace changes.

Never use `git clean`, `reset`, `stash`, branch switching, or broad `git add` for this procedure. If Git metadata permissions prevent this approach, request the specifically needed elevation for the alternate-index metadata operation rather than altering repository permissions.
