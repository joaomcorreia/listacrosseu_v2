# MicroSite Styling Corrections Checkpoint — 2026-11-27

## Workspace and scope

- Authoritative workspace: `C:\projects\listacrosseu-live-local-20261121`
- Branch before this work: `feature/category-engine`
- Starting HEAD: `ed10fd44b8c3e49793828c5e16d7f149c4e085da`
- Business verified: Cathedral Steel (owner dashboard, business 12591)
- No production systems, translation workers, MFA state, platform styling values, or business content were changed.

## Implementation

- Owner and public appearance continue to use the shared appearance resolver. Sparse owner section values override platform values; untouched sections now inherit the latest platform section defaults.
- Section platform backgrounds take precedence over the legacy business-wide image for non-Business sections. An explicit section image remains an owner override, and the legacy image remains the Business/Home fallback. Platform color or gradient modes do not inherit a legacy image.
- The MicroSite frame applies resolved body text color throughout content while preserving the higher-priority heading color. Public text no longer relies on hardcoded white utility colors.
- The owner styling UI now uses one 11-section accordion. Ordering arrows are independent in each section header. The duplicate Page Order panel is removed; Restore Default Order remains available. Each section retains visibility, Manage, all appearance controls, and a Restore Defaults action that removes only that section's sparse appearance/background override.
- Expanding a section title selects that section in the live preview. The preview's duplicate section navigation is hidden in owner edit mode. Expand all, Collapse all, Save Draft, Publish Changes, and the existing content controls remain available.

## Browser verification

- Authenticated Cathedral Steel owner page: `http://localhost:3012/en/dashboard?section=edit-microsite&business=12591&micrositeSection=about`
- Public MicroSite: `http://localhost:3012/en/netherlands/amsterdam/cathedral-steel`
- Confirmed all 11 section accordions expand and collapse; ordering arrows move sections without opening the accordion.
- Confirmed the owner About controls, live preview, and public listing render body `#212121` and heading `#0A0A0A` after a fresh load.
- Confirmed the public About page inherits the platform image `/media/microsite_defaults/about_b43bc498e58a4e5a8e6382146fabbd35.webp`, white overlay at 72%, and `#333333` border while preserving the existing body text override.
- Tested Restore Defaults, Save Draft, and Publish Changes through the owner UI. The exact original About `body_text_color: #212121` override was restored and republished. The owner API and fresh public page confirm the saved state; no test styling change remains.
- The preview and public page use the same resolved appearance while the public renderer continues to read published data only.

## Validation

- `node --test tests/microsite-defaults.test.mjs tests/microsite-frame-colors.test.mjs tests/owner-microsite-navigation.test.mjs` — 10 passed.
- `npx tsc --noEmit` — passed.
- Focused ESLint — no errors; five existing `@next/next/no-img-element` warnings remain in `SinglePageClaimedMicroSite.tsx`.
- `git diff --check` — passed.

## Preservation and commit

- Existing translation and MFA changes were preserved. The pre-existing compact public header change in `MicroSiteFrame.tsx` was left out of this styling commit.
- Other unrelated working-tree modifications and untracked files were preserved.
- The styling implementation and this checkpoint are committed together; the resulting commit is recorded in Git history.
