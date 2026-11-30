import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '@tendril/sim/src/index.ts';
import { createRun } from '@tendril/lang/src/index.ts';
import { OP } from '@tendril/sim/src/index.ts';
import { TraceStore, enclosing, explain } from './trace.ts';

const program = 'repeat forever:\n    move east\n    till\n    if scan().empty:\n        plant carrot\n    wait 5\n';

for (const engine of ['reference', undefined] as const) {
  test(`every logged action carries its line and tile (${engine ?? 'compiled'} engine)`, () => {
    const w = createWorld({ id: 't', seed: 1 });
    const run = createRun(w, program, engine ? { engine } : undefined);
    run.trace = true;
    run.step(60);
    const log = run.takeLog(), tags = run.takeTags();
    assert.ok(log.length > 4);
    assert.equal(tags.length, log.length * 3);
    const lineOf = new Map<number, Set<number>>();
    log.forEach((e, i) => { const s = lineOf.get(e[2]!) ?? new Set<number>(); s.add(tags[i * 3]!); lineOf.set(e[2]!, s); });
    assert.deepEqual([...lineOf.get(OP.move)!], [2]);
    assert.deepEqual([...lineOf.get(OP.till)!], [3]);
    assert.deepEqual([...lineOf.get(OP.plant)!], [5]);
    assert.deepEqual([...lineOf.get(OP.wait)!], [6]);
    run.close();
  });
}

test('tagging off adds nothing and the log is identical', () => {
  const a = createWorld({ id: 't', seed: 1 }), b = createWorld({ id: 't', seed: 1 });
  const ra = createRun(a, program), rb = createRun(b, program);
  rb.trace = true;
  ra.step(200); rb.step(200);
  assert.deepEqual(ra.takeLog(), rb.takeLog());
  assert.deepEqual(ra.takeTags(), []);
});

test('store answers per bot, per tile and per line', () => {
  const w = createWorld({ id: 't', seed: 1 });
  const run = createRun(w, program); run.trace = true; run.step(120);
  const store = new TraceStore(); store.reset(program);
  store.record(run.takeLog(), run.takeTags());
  const last = store.lastFor(0)!;
  assert.ok(last.line >= 2);
  assert.ok(store.atTile(last.x, last.y, 10).length >= 1);
  assert.ok(store.tilesOfLine(3, w.tick).size >= 1);
  assert.equal(store.tilesOfLine(3, w.tick + 10_000).size, 0);
  store.record([[1, 0, 1]], []); // a step without tags is ignored
});

test('explanations name the line and the lines around it', () => {
  assert.deepEqual(enclosing(program, 5), [4, 1]);
  const text = explain(program, { tick: 9, bot: 0, op: OP.plant, a: 1, b: undefined, line: 5, x: 2, y: 0 });
  assert.match(text, /Line 5 `plant carrot`/);
  assert.match(text, /line 4 `if scan\(\)\.empty`/);
});

test('an idle bot says why and names its line', async () => {
  const { idleReason } = await import('./trace.ts');
  const store = new TraceStore();
  assert.equal(idleReason(0, 'ready', store), 'idle · no action yet');
  store.record([[5, 0, OP.harvest]], [4, 1, 0]);
  assert.equal(idleReason(0, 'ready', store), 'idle · after harvested (line 4)');
  assert.equal(idleReason(0, 'done', store), 'idle · its program ended');
});
