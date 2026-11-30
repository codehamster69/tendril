# C1 Trace

Every logged action now carries the source line (and tile) that asked for it, on the client only.

## How
- `packages/lang/src/interpreter.ts`, `compiled.ts`: `run.trace = true` switches on a sidecar of three numbers per logged action, `[line, x, y]` (the bot's tile after the action). `takeLog()` hands the pending tags over and `takeTags()` returns them, so they always match the entries just taken. Off by default: the server, the CLI and the dry run pay nothing. The action log format is untouched; golden hashes and replays are identical (unit test compares the log with tagging on and off, in both engines).
- `sim-worker.ts` turns tagging on and sends `tags` next to `log` (empty on lean catch-up steps); `sim-protocol.ts` types it. `real-sim.ts` feeds the page's `trace` store and resets it when the program changes (`init`, `reset`, `setSource`). Tags are not saved and not submitted.
- `trace.ts`: store (60,000 events), queries per bot, per tile and per line, and `explain()` (names the line and the lines it sits inside). `trace-ui.ts`: the cards and the outlines.
- Inspector panel now shows "Why is Bot N doing that?" (line, reason, enclosing lines) when a bot is selected, and "Last events at (x, y)" (10 newest: tick, bot, verb, line) when a tile is selected.
- Hover a line number: teal outlines on tiles that line touched in the last 300 ticks. Click a number in the tick column to pin it (click again to unpin). With a bot selected and nothing hovered or pinned, its current line is outlined. Clicking a bot on the farm already selected it and showed its line (world-feedback.ts).
- `farm-view.ts`: `setOutline(tiles)`, a pool of rings (max 150).

## Checks
Unit: `trace.test.ts`. e2e: `trace:` in `editor-features.spec.ts`. Screenshots: /mnt/project-files/control-room/C1/.

## Notes
- C2 folded in: the tick column now uses the exact per-line ticks from the trace (falls back to the old estimate when there is no trace), and each number's tooltip adds its share of all bot ticks. No roster bars, per the cut plan.
- Farm-level actions (buy plot, research) are not traced: they belong to no bot.
