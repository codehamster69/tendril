// C1 Trace on screen: "Why is Bot N doing that?", the last events on a tile, and teal outlines on the tiles a source line touched.
// Reads the page's trace (trace.ts); changes no farm rule and sends nothing anywhere.
import { OPS } from '@tendril/sim/src/index.ts';
import type { Snapshot } from '@tendril/sim/src/index.ts';
import type { Editor } from './editor';
import type { FarmView } from './farm-view';
import { el } from './palette';
import { OUTLINE_TICKS, enclosing, explain, lineText, trace, verbOf, type TraceEvent } from './trace';

const cards = { bot: el('section', { class: 'wb-trace', id: 'trace-bot', 'aria-live': 'polite' }), tile: el('section', { class: 'wb-trace', id: 'trace-tile', 'aria-live': 'polite' }) };
/** The two cards the Inspector panel shows under the tile readout. Empty until something is selected. */
export const traceCards = (): { bot: HTMLElement; tile: HTMLElement } => cards;

const eventLine = (e: TraceEvent): string => `Tick ${e.tick} · Bot ${e.bot} ${e.op < OPS.length ? verbOf(e.op) : 'acted'} · line ${e.line}`;

export function mountTrace({ view, editor }: { view: FarmView; editor: Editor }): void {
  let tick = 0, bot: number | null = null, tile: { x: number; y: number } | null = null;
  let hover: number | null = null, pinned: number | null = null;
  const lines = new Map<number, number>(); // bot -> the line it is on, from the debugger feed

  const targetLine = (): number | null => pinned ?? hover ?? (bot !== null ? lines.get(bot) ?? trace.lastFor(bot)?.line ?? null : null);

  const drawBot = (): void => {
    if (bot === null) { cards.bot.replaceChildren(); return; }
    const last = trace.lastFor(bot);
    const line = lines.get(bot) ?? last?.line ?? null;
    const body: HTMLElement[] = [el('h3', { text: `Why is Bot ${bot} doing that?` })];
    if (line) body.push(el('p', { class: 'tr-line', text: `Line ${line}: ${lineText(trace.source, line)}` }));
    body.push(el('p', { class: 'tr-why', text: last ? explain(trace.source, last) : 'This bot has not done anything yet. Run your program and select it again.' }));
    if (line) {
      const above = enclosing(trace.source, line);
      if (above.length) body.push(el('p', { class: 'tr-note', text: `It is inside ${above.map((n) => `line ${n}`).join(', then ')}.` }));
    }
    cards.bot.replaceChildren(...body);
  };
  const drawTile = (): void => {
    if (!tile) { cards.tile.replaceChildren(); return; }
    const events = trace.atTile(tile.x, tile.y, 10);
    const list = el('ol', { class: 'tr-events' }, ...events.map((e) => el('li', { text: eventLine(e) })));
    cards.tile.replaceChildren(el('h3', { text: `Last events at (${tile.x}, ${tile.y})` }), events.length ? list : el('p', { class: 'tr-note', text: 'No bot has acted here since the program last changed.' }));
  };
  const drawOutline = (): void => {
    const line = targetLine();
    view.setOutline(line === null ? [] : [...trace.tilesOfLine(line, tick, OUTLINE_TICKS)].map((k) => { const [x, y] = k.split(',').map(Number); return { x: x!, y: y! }; }));
    document.body.dataset.traceLine = line === null ? '' : String(line);
  };
  const refresh = (): void => { drawBot(); drawTile(); drawOutline(); };

  window.addEventListener('tendril:bot', (e) => { bot = (e as CustomEvent<{ bot: number | null }>).detail.bot; if (bot !== null) tile = null; refresh(); });
  window.addEventListener('tendril:tile', (e) => { const d = (e as CustomEvent<{ x: number; y: number }>).detail; tile = { x: d.x, y: d.y }; bot = null; refresh(); });
  window.addEventListener('tendril:debug', (e) => {
    lines.clear();
    for (const b of (e as CustomEvent<{ bots: { bot: number; line: number }[] }>).detail.bots) if (b.line) lines.set(b.bot, b.line);
  });
  let last = 0;
  window.addEventListener('tendril:snapshot', (e) => {
    tick = (e as CustomEvent<Snapshot>).detail.tick;
    const now = performance.now();
    if (now - last < 400 || (bot === null && tile === null && targetLine() === null)) return;
    last = now;
    refresh();
  });
  editor.onLineTrace((line, isPinned) => {
    if (isPinned) pinned = pinned === line ? null : line; else hover = line;
    document.body.dataset.tracePinned = pinned === null ? '' : String(pinned);
    drawOutline();
  });
}
