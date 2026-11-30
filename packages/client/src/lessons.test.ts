import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, snapshot } from '@tendril/sim/src/index.ts';
import type { LogEntry } from '@tendril/sim/src/index.ts';
import { compile, createRun, expandTend } from '@tendril/lang/src/index.ts';
import { LESSONS } from './lessons.ts';

/** Play a lesson's solution on its own farm and report the tick at which the lesson's check first passes (or null). */
function solve(i: number, source: string): number | null {
  const lesson = LESSONS[i]!;
  const w = createWorld({ id: 'lesson', seed: lesson.seed }, lesson.setup);
  const features = new Set(lesson.features);
  const run = createRun(w, source, { features });
  const log: LogEntry[] = [];
  for (let t = 0; t < lesson.tickLimit; t += 50) {
    run.step(50);
    log.push(...run.takeLog());
    if (lesson.check(snapshot(w), log)) { run.close(); return w.tick; }
  }
  run.close();
  return null;
}

test('the first three lessons start from tend and their starters are valid programs', () => {
  for (let i = 0; i < 3; i++) {
    const l = LESSONS[i]!;
    assert.ok(l.features.includes('tend'), l.id);
    assert.match(l.starter + l.solution, /tend every tile/, l.id);
    const { diagnostics } = compile(l.starter, { features: new Set(l.features) });
    assert.deepEqual(diagnostics.filter((d) => d.severity === 'error'), [], l.id);
    assert.ok(expandTend(l.solution, { features: new Set(l.features) }).source, l.id);
  }
});

test('every lesson solution passes its own check within the tick limit', () => {
  for (let i = 0; i < LESSONS.length; i++) assert.notEqual(solve(i, LESSONS[i]!.solution), null, LESSONS[i]!.id);
});
