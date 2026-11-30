// C1 Trace: every logged action remembers the source line that asked for it, so a bot, a tile or a line can answer "why".
// Client side only. The tags come from the interpreter next to the action log (see ScriptRun.takeTags); they are never part
// of the log, never saved and never sent to the server. Pure code: no DOM and no farm view in here.
import { OP } from '@tendril/sim/src/index.ts';
import { codeOnly } from './editor-ticks.ts';

export interface TraceEvent { tick: number; bot: number; op: number; a: number | undefined; b: number | undefined; line: number; x: number; y: number }

const CAP = 60_000;
/** How far back (in ticks) a hovered line outlines the tiles it touched. */
export const OUTLINE_TICKS = 300;

export class TraceStore {
  private ev: TraceEvent[] = [];
  /** The program the tags belong to, so a "why" can quote the right lines even while the editor holds newer text. */
  source = '';
  reset(source: string): void { this.ev = []; this.source = source; }
  get size(): number { return this.ev.length; }

  /** Add a step's entries. `tags` is three numbers per entry; a step without tags (a lean catch-up step) is skipped. */
  record(log: readonly (readonly (number | undefined)[])[], tags: readonly number[]): void {
    if (!log.length || tags.length !== log.length * 3) return;
    for (let i = 0; i < log.length; i++) {
      const e = log[i]!;
      if ((e[1] ?? -1) < 0) continue; // farm-level actions (buying plots, research) belong to no bot
      this.ev.push({ tick: e[0]!, bot: e[1]!, op: e[2]!, a: e[3], b: e[4], line: tags[i * 3]!, x: tags[i * 3 + 1]!, y: tags[i * 3 + 2]! });
    }
    if (this.ev.length > CAP) this.ev.splice(0, this.ev.length - CAP);
  }

  /** The bot's latest action, or null. */
  lastFor(bot: number): TraceEvent | null {
    for (let i = this.ev.length - 1; i >= 0; i--) if (this.ev[i]!.bot === bot) return this.ev[i]!;
    return null;
  }
  /** The last `n` events on a tile, newest first. */
  atTile(x: number, y: number, n = 10): TraceEvent[] {
    const out: TraceEvent[] = [];
    for (let i = this.ev.length - 1; i >= 0 && out.length < n; i--) { const e = this.ev[i]!; if (e.x === x && e.y === y) out.push(e); }
    return out;
  }
  /** Tiles a line touched in the `span` ticks before `now`, as "x,y" keys. */
  tilesOfLine(line: number, now: number, span = OUTLINE_TICKS): Set<string> {
    const out = new Set<string>();
    for (let i = this.ev.length - 1; i >= 0; i--) {
      const e = this.ev[i]!;
      if (e.tick < now - span) break;
      if (e.line === line) out.add(`${e.x},${e.y}`);
    }
    return out;
  }
  /** Ticks each line's actions cost in all (a `wait` costs its argument), for the gutter. */
  ticksByLine(cost: (e: TraceEvent) => number): Map<number, number> {
    const out = new Map<number, number>();
    for (const e of this.ev) out.set(e.line, (out.get(e.line) ?? 0) + cost(e));
    return out;
  }
}

/** The one trace of this page's farm. Filled by RealSim from the worker's steps; read by the inspectors and the editor links. */
export const trace = new TraceStore();

const VERB: Record<number, string> = {
  [OP.move]: 'moved', [OP.till]: 'tilled', [OP.plant]: 'planted', [OP.water]: 'watered', [OP.harvest]: 'harvested', [OP.deposit]: 'deposited',
  [OP.deliver]: 'delivered an order', [OP.wait]: 'waited', [OP.sell]: 'sold', [OP.build]: 'built', [OP.clear]: 'cleared', [OP.compost]: 'composted', [OP.fertilize]: 'fertilized',
};
export const verbOf = (op: number): string => VERB[op] ?? 'acted';

const indent = (s: string): number => /^\s*/.exec(s)![0].length;
/** The text of source line `line` (1-based), trimmed, comments left in. */
export function lineText(source: string, line: number): string { return (source.split('\n')[line - 1] ?? '').trim(); }

/** Lines that enclose `line`: each is the nearest earlier line indented less than the one below it, innermost first. */
export function enclosing(source: string, line: number): number[] {
  const lines = source.split('\n');
  const out: number[] = [];
  let want = indent(lines[line - 1] ?? '');
  for (let i = line - 2; i >= 0 && want > 0; i--) {
    const code = codeOnly(lines[i]!);
    if (!code.trim()) continue;
    if (indent(lines[i]!) < want) { out.push(i + 1); want = indent(lines[i]!); }
  }
  return out;
}

/** Plain-English reason for one event, always naming the line. */
export function explain(source: string, e: TraceEvent): string {
  const text = lineText(source, e.line);
  const parents = enclosing(source, e.line).map((n) => `line ${n} \`${lineText(source, n).replace(/:$/, '')}\``);
  const at = `(${e.x}, ${e.y})`;
  const what = e.op === OP.wait ? `waited ${e.a ?? 0} ticks` : e.op === OP.move ? `moved to ${at}` : `${verbOf(e.op)} at ${at}`;
  const because = parents.length ? `, inside ${parents.slice(0, 2).join(' and ')}` : '';
  return `Bot ${e.bot} ${what} at tick ${e.tick}. Line ${e.line} \`${text}\` asked for it${because}.`;
}

/** Why a bot that is not working is idle, naming the line it last acted on. `status` is the debugger's word for the bot. */
export function idleReason(bot: number, status: string | undefined, store: TraceStore = trace): string {
  if (status === 'done') return 'idle · its program ended';
  if (status === 'error') return 'idle · stopped by an error';
  if (status === 'paused') return 'idle · paused at a breakpoint';
  const last = store.lastFor(bot);
  return last ? `idle · after ${verbOf(last.op)} (line ${last.line})` : 'idle · no action yet';
}
