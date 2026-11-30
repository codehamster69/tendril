# H13b: lessons 1-3 start with tend, See full program

## Files changed
- `packages/client/src/lessons.ts`: lessons 1-3 rewritten as `tend` programs (A first harvest; Rules run in order, on a farm with dry patches; Sell when the bag is full with a between-tile `when full` rule). Lesson 2 uses `setup: { drySoil: 50 }` and `moisture < 60` because `dry` (moisture < 25) never happens on the default farm within the tick limit. Variables are no longer taught in lesson 3 (lesson 6 and later still use them).
- `packages/client/src/full-program.ts` (new), mounted in `main.ts`: "See full program" button beside the editor, shown only when the source has `tend` or `when` at a line start; read-only dialog with `expandTend(source)`, or the errors to fix first.
- `packages/client/src/packets.css`: dialog code block, hidden-button rule.
- Tests: `lessons.test.ts` (new, in client test script) plays every lesson solution on its own farm and asserts its check passes within the tick limit; e2e in `editor-features.spec.ts`.

## Checks
Screenshots in /mnt/project-files/hook/H13b/ (lesson1-*, full-program-*, desktop and phone). Other H13b parts (palette, completion, inline values, intent comments, quick fixes) shipped earlier.
