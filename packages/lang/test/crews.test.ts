// Crews, zones, the job board and marks (docs/LANGUAGE.md section 12): they all compile to Sprout that exists today.
import { describe, expect, it } from 'vitest';
import { challengeSetup, createWorld, hashWorld, BASE_RULES_VERSION, SETUP_LEGACY, OP } from '@tendril/sim/src/index.ts';
import { compile, countTokens, createRun, expandTend } from '../src/index.ts';
import { hashLog, verifySource } from '../src/verify.ts';
import type { VerifyRequest } from '../src/verify.ts';
import { assertEquivalent, steps } from './equivalence.ts';

const RICH = { coins: 1_000_000, unlocks: 511 };
const BUY = 'if my_id() == 0:\n    repeat 2 times:\n        buy_bot\n';
const errors = (source: string, features?: string[]): string[] => compile(source, features ? { features: new Set(features) } : {}).diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.line}: ${d.message}`);

function run(source: string, ticks: number, seed = 7) {
  const r = createRun(createWorld({ id: 't', seed }, RICH), source);
  while (r.world.tick < ticks) r.step(Math.min(250, ticks - r.world.tick));
  const log = r.takeLog();
  const out = { r, log, hash: hashWorld(r.world), say: r.output.map((o) => `${o.bot}:${o.text}`) };
  r.close();
  return out;
}

describe('crews', () => {
  const PROGRAM = `${BUY}crew pickers, 2 bots:
    say "picker {my_id()}"
crew waterers, 1 bot:
    say "waterer {my_id()}"
`;
  it('give each bot the crew its id falls in, in the order written', () => {
    const { say } = run(PROGRAM, 400);
    expect(say.sort()).toEqual(['0:picker 0', '1:picker 1', '2:waterer 2']);
  });
  it('rest takes every bot the named crews left over', () => {
    const { say } = run(`if my_id() == 0:\n    buy_bot\n    buy_bot\n    buy_bot\ncrew a, 1 bot:\n    say "a"\nrest:\n    say "rest {my_id()}"\n`, 600);
    expect(say.sort()).toEqual(['0:a', '1:rest 1', '2:rest 2', '3:rest 3']);
  });
  it('a bot past the last crew says so and stops', () => {
    const { say, r } = run(`if my_id() == 0:\n    buy_bot\ncrew solo, 1 bot:\n    say "solo"\n`, 400) as never as { say: string[]; r: never };
    expect(say).toContain('1:Bot 1 is in no crew: your crews ask for 1 bot.');
    void r;
  });
  it('tend inside a crew splits the tiles among that crew only', () => {
    const source = `${BUY}crew pickers, 2 bots:
    tend every tile:
        when empty: plant carrot
crew idle, 1 bot:
    wait 5000
`;
    const { log } = run(source, 3000);
    const planters = new Set(log.filter((e) => e[2] === OP.plant).map((e) => e[1]));
    expect([...planters].sort()).toEqual([0, 1]);
    const text = expandTend(source).source!;
    expect(text).toContain('min(2, bots())');
    expect(compile(text).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
  it('the second crew counts from its own first bot', () => {
    const text = expandTend(`crew a, 1 bot:\n    pass\ncrew b, 2 bots:\n    tend every tile:\n        when empty: till\n`).source!;
    expect(text).toContain('my_id() - 1');
    expect(text).toContain('min(2, bots() - 1)');
  });
  it('explains mistakes', () => {
    expect(errors('crew a, 1 bot:\n    pass\ncrew a, 2 bots:\n    pass\n')[0]).toContain('There is already a crew called `a` on line 1');
    expect(errors('crew a, 2 bot:\n    pass\nrest:\n    pass\nrest:\n    pass\n')[0]).toContain('only one `rest:`');
    expect(errors('rest:\n    pass\ncrew a, 1 bot:\n    pass\n')[0]).toContain('Put `rest:` last');
    expect(errors('crew a, 2 bts:\n    pass\n')[0]).toContain('Did you mean `bots`?');
    expect(errors('crew a, 0 bots:\n    pass\n')[0]).toContain('Say how many bots');
    expect(errors('crew a, 1 bot:\n    pass\nsay "late"\n')[0]).toContain('Put this above your crews');
    expect(errors('tend every tile:\n    when empty: till\ncrew a, 1 bot:\n    pass\n')[0]).toContain('inside the crew');
    expect(errors('when ripe: harvest\ncrew a, 1 bot:\n    pass\n')[0]).toContain('inside the crew');
    expect(errors('if true:\n    crew a, 1 bot:\n        pass\n')[0]).toContain('not inside another block');
  });
  it('a when rule at the top of a crew is that crew\'s between-tile rule', () => {
    expect(errors('crew a, 1 bot:\n    tend every tile:\n        when empty: plant carrot\n    when full: sell everything\n')).toEqual([]);
  });
  it('are locked until their feature is unlocked, and only then', () => {
    expect(errors('crew a, 1 bot:\n    pass\n', ['commands'])[0]).toContain('crews feature is locked');
    expect(errors('crew a, 1 bot:\n    pass\n', ['commands', 'crews'])).toEqual([]);
  });
  it('are described by the program for the editor', () => {
    const { program } = compile('crew a, 2 bots:\n    pass\nrest:\n    pass\n');
    expect(program!.crews).toEqual([{ name: 'a', count: 2, start: 0, line: 1 }, { name: 'rest', count: null, start: 2, line: 3 }]);
  });
  it('run the same on both engines', () => {
    const source = `${BUY}crew pickers, 2 bots:\n    tend every tile:\n        when ripe: harvest\n        when empty: plant carrot\n    when full: sell everything\ncrew waterers, 1 bot:\n    repeat forever:\n        water\n        wait 20\n`;
    expect(assertEquivalent({ source, setup: RICH, ops: steps(2000, 250, 1, 97) }).compiled).toBe(true);
  });
  it('are not new code: the printed program runs the same', () => {
    const source = `${BUY}crew pickers, 2 bots:\n    tend every tile:\n        when empty: plant carrot\ncrew waterers, 1 bot:\n    repeat forever:\n        water\n        wait 20\n`;
    expect(run(expandTend(source).source!, 2500).hash).toBe(run(source, 2500).hash);
  });
});

describe('zones', () => {
  it('tend zone is tend region with the zone\'s corners, corners in any order', () => {
    const zoned = run('zone beds = region 3, 3 to 0, 0\ntend zone beds:\n    when empty: plant carrot\n', 1500);
    const plain = run('tend region 0, 0 to 3, 3:\n    when empty: plant carrot\n', 1500);
    expect(zoned.hash).toBe(plain.hash);
    expect(expandTend('zone beds = region 0, 0 to 3, 3\ntend zone beds:\n    when empty: till\n').source).toBe(expandTend('tend region 0, 0 to 3, 3:\n    when empty: till\n').source);
  });
  it('are listed, sorted, for the farm view', () => {
    expect(compile('zone a = region 5, 4 to 1, 0\nzone b = region -1, 2 to 2, 3\n').program!.zones).toEqual([
      { name: 'a', x1: 1, y1: 0, x2: 5, y2: 4, line: 1 }, { name: 'b', x1: -1, y1: 2, x2: 2, y2: 3, line: 2 }]);
  });
  it('explains mistakes', () => {
    expect(errors('zone beds = region 0, 0 to 3, 3\ntend zone bedz:\n    when empty: till\n')[0]).toContain('Did you mean `beds`?');
    expect(errors('tend zone beds:\n    when empty: till\n')[0]).toContain('Name one first');
    expect(errors('zone a = region 0, 0 to 1, 1\nzone a = region 2, 2 to 3, 3\n')[0]).toContain('There is already a zone called `a` on line 1');
    expect(errors('n = 3\nzone a = region 0, 0 to n, 3\n')[0]).toContain('plain number');
    expect(errors('if true:\n    zone a = region 0, 0 to 1, 1\n')[0]).toContain('not inside another block');
    expect(errors('zone a = region 0, 0 to 1, 1\ntend zone a:\n    when empty: till\n', ['commands', 'tend'])[0]).toContain('zones feature is locked');
  });
  it('work inside a crew', () => {
    expect(errors('zone beds = region 0, 0 to 3, 3\ncrew a, 1 bot:\n    tend zone beds:\n        when empty: till\n')).toEqual([]);
  });
});

describe('the job board', () => {
  const BOARD = `post "water", {x: 1, y: 0}\npost "water", {x: 2, y: 0}\npost "weed", {x: 3, y: 0}\npost "water", {x: 1, y: 0}\nsay take("water")\nsay take("weed")\nsay take("water")\nsay take("water")\n`;
  it('hands out the oldest job of a kind first, once, and ignores a repeat post', () => {
    const { say } = run(BOARD, 50);
    expect(say).toEqual(['0:{x: 1, y: 0}', '0:{x: 3, y: 0}', '0:{x: 2, y: 0}', '0:none']);
  });
  it('is deterministic across bots: lower bot ids claim first', () => {
    const source = `${BUY}if my_id() == 0:\n    post "a", {x: 1, y: 1}\n    post "a", {x: 2, y: 2}\n    wait 20\nelse:\n    wait 5\n    say "got", take("a")\n`;
    const a = run(source, 200), b = run(source, 200);
    expect(a.say).toEqual(b.say);
    expect(a.say.sort()).toEqual(['1:got {x: 1, y: 1}', '2:got {x: 2, y: 2}']);
  });
  it('holds at most 200 jobs', () => {
    const { say } = run('for i from 0 to 300:\n    post "x", {x: i, y: 0}\nn = 0\nwhile take("x"):\n    n += 1\nsay n\n', 50);
    expect(say).toEqual(['0:200']);
  });
  it('runs the same on both engines', () => {
    expect(assertEquivalent({ source: `${BUY}crew a, 1 bot:\n    repeat forever:\n        post "w", position()\n        wait 7\ncrew b, 2 bots:\n    repeat forever:\n        j = take("w")\n        if j:\n            go_to j\n            say "at", j\n        wait 3\n`, setup: RICH, ops: steps(600, 100, 1, 37) }).compiled).toBe(true);
  });
  it('does not touch a program that defines or assigns the words itself', () => {
    const own = 'define take(n):\n    return n + 1\ntake = 5\npost = 2\nsay take, post\n';
    expect(compile(own).diagnostics).toEqual([]);
    expect(expandTend(own).source).toBe('define take(n):\n    return n + 1\ntake = 5\npost = 2\nsay take, post\n');
    expect(run(own, 10).say).toEqual(['0:5 2']);
  });
  it('is locked until its feature is unlocked', () => {
    expect(errors('post "a", barn\n', ['commands'])[0]).toContain('jobs feature is locked');
    expect(errors('post "a", barn\n', ['commands', 'jobs'])).toEqual([]);
  });
  it('the prelude never counts as written tokens or lines', () => {
    const source = 'post "a", barn\nx = take("a")\n';
    expect(countTokens(source)).toBe(countTokens('post "a", barn\nx = take("a")'));
    expect(countTokens(source)).toBe(10);
    const lines = new Set(createRun(createWorld({ id: 't', seed: 1 }, RICH), source).lineHeat().keys());
    expect([...lines].every((n) => n <= 2)).toBe(true);
  });
});

describe('mark and draw_path', () => {
  const MARKS = 'mark 2, 1, "dry"\ndraw_path [barn]\nroute = [barn, {x: 2, y: 0}]\ndraw_path route\nmark 1, 1, 42\nmove east\n';
  it('draw output only: the log and the world are exactly what they are without them', () => {
    const withMarks = run('mark 2, 1, "dry"\nroute = [barn, {x: 2, y: 0}]\ndraw_path route\nmove east\nwait 3\n', 40);
    const without = run('move east\nwait 3\n', 40);
    expect(withMarks.log).toEqual(without.log);
    expect(withMarks.hash).toBe(without.hash);
    void MARKS;
  });
  it('record labels and paths for the farm view', () => {
    const r = createRun(createWorld({ id: 't', seed: 1 }, RICH), 'mark 2, 1, "dry"\nmark 1, 1, 42\nroute = [barn, {x: 2, y: 0}]\ndraw_path route\nwait 5\n');
    r.step(10);
    expect(r.marks).toEqual([{ bot: 0, tick: 0, x: 2, y: 1, text: 'dry' }, { bot: 0, tick: 0, x: 1, y: 1, text: '42' }]);
    expect(r.paths).toEqual([{ bot: 0, tick: 0, points: [{ x: 0, y: 0 }, { x: 2, y: 0 }] }]);
    r.close();
  });
  it('run the same on both engines and take no ticks', () => {
    const source = 'repeat forever:\n    mark my_id(), tick(), "t"\n    route = [position(), barn]\n    draw_path route\n    wait 4\n';
    expect(assertEquivalent({ source, setup: RICH, ops: steps(100, 10, 1, 33) }).compiled).toBe(true);
  });
  it('stop recording at the cap rather than grow without bound', () => {
    const r = createRun(createWorld({ id: 't', seed: 1 }, RICH), 'for i from 0 to 5000:\n    mark 0, 0, "x"\nwait 1\n');
    r.step(3);
    expect(r.marks.length).toBe(2000);
    r.close();
  });
  it('report a mistake as an error in that bot, not a crash', () => {
    const r = createRun(createWorld({ id: 't', seed: 1 }, RICH), 'mark 1\n');
    r.step(2);
    expect(r.errors[0]!.message).toContain('mark needs x, y');
    r.close();
  });
  it('are locked until their feature is unlocked', () => {
    expect(errors('mark 1, 1, "a"\n', ['commands'])[0]).toContain('marks feature is locked');
  });
});

describe('the source check', () => {
  it('verifies a program written with crews, zones and the job board, and scores only the tokens written', () => {
    const source = `zone beds = region 0, 0 to 3, 3
if my_id() == 0:
    repeat 2 times:
        buy_bot
crew pickers, 2 bots:
    tend zone beds:
        when ripe: harvest
        when empty: plant carrot
        when dry: post "water", position()
    when full: sell everything
crew waterers, 1 bot:
    repeat forever:
        job = take("water")
        if job:
            go_to job
            water
        else:
            wait 5
`;
    const r: VerifyRequest = { source, challengeId: 'd-2026-12-01', kind: 'daily', seed: 7, ticks: 3000, rulesVersion: BASE_RULES_VERSION, setupVersion: SETUP_LEGACY };
    const run = createRun(createWorld({ id: r.challengeId, seed: r.seed }, challengeSetup(r.kind, r.seed, r.setupVersion).setup), source);
    run.step(r.ticks);
    const actions = run.pending.filter((a) => a[0] < r.ticks);
    expect(run.errors).toEqual([]);
    const v = verifySource(r);
    expect(v.ok).toBe(true);
    if (v.ok) { expect(v.tokens).toBe(countTokens(source)); expect(v.logHash).toBe(hashLog(actions)); expect(v.actions).toBe(actions.length); }
  });
});
