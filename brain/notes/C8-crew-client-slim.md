# C8 Crew client (slim, per the 2026-11-30 cut plan)

Built: draw `mark` and `draw_path`, and say why an idle bot is idle. Not built (cut): job board panel, Paint zone tool, roster grouped by crew.

## Files changed
- `sim-worker.ts`, `sim-protocol.ts`: the worker drains `run.marks` and `run.paths` per reply (empty on lean steps) and sends them next to the console lines. They are output only: not logged, not saved, not sent to the server.
- `real-sim.ts`: forwards them as a `tendril:marks` window event.
- `marks-layer.ts` (new, mounted in `main.ts`): DOM labels and an SVG dashed line per bot over the farm, in the bot's colour, reprojected each frame while any exist, gone after 600 ticks or a reset. Newest label per tile, newest line per bot, 40 labels at most.
- `trace.ts` `idleReason()` and `workbench-panels.ts`: the Bots panel says "idle · after harvested (line 6)", "its program ended", "stopped by an error" or "paused at a breakpoint" instead of just "idle".
- Tests: `trace.test.ts` (idle reason), e2e `mark and draw_path draw on the farm; an idle bot says why`.

## Checks
Screenshots in /mnt/project-files/control-room/C8/ (desktop and phone).
