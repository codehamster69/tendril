# C3 Autocomplete

Most of the completion list (signature, tick cost, doc, feature gating, snippets) shipped with W3. This task adds what was missing.

## Files changed
- `packages/client/src/editor-assist.ts` (new): `callContext`, `parseSignature`, `isUnlocked`, research-name helpers. Pure, unit tested.
- `packages/client/src/editor.ts`: completions leave out crops, buildings and the satchel the farm has not researched (`setUnlocks`); inside `unlock`/`unlocked`/`unlock_cost` calls every name shows. New signature help card under the cursor while inside a call, current argument in bold, with tick cost.
- `packages/client/src/main.ts`: feeds `snapshot.unlocks` to the editor.
- `packages/client/src/editor-theme.ts`: `.cm-sprout-sighelp` style.
- Tests: `editor-assist.test.ts` (added to the client test script), e2e in `editor-features.spec.ts`.

## Decisions
- Signature help sits below the line: above is clipped on line 1 of the editor.
- Research gating reads the live snapshot mask, so the list updates the moment an unlock lands. No farm rules touched.

## Checks
See the PR description. Screenshots: /mnt/project-files/control-room/C3/.
