// Draws what a program put on the farm for debugging: `mark x, y, "text"` labels and `draw_path list` lines (docs/LANGUAGE.md, section 12).
// Output only. They come from the worker next to the console lines, are never logged, and fade after MARK_TICKS farm ticks.
import type { DrawnPath, Mark } from '@tendril/lang/src/index.ts';
import type { Snapshot } from '@tendril/sim/src/index.ts';
import type { FarmView } from './farm-view';
import { botColour } from './bot-colours';
import { el } from './palette';

export const MARK_TICKS = 600;
const MAX_LABELS = 40;
const SVG = 'http://www.w3.org/2000/svg';

/** Keeps the newest label per tile and the newest line per bot, and drops what is older than MARK_TICKS. Pure. */
export class MarkStore {
  labels = new Map<string, Mark>();
  lines = new Map<number, DrawnPath>();
  add(marks: readonly Mark[], paths: readonly DrawnPath[]): void {
    for (const m of marks) this.labels.set(`${m.x},${m.y}`, m);
    for (const p of paths) this.lines.set(p.bot, p);
    if (this.labels.size > MAX_LABELS * 4) for (const k of [...this.labels.keys()].slice(0, this.labels.size - MAX_LABELS * 4)) this.labels.delete(k);
  }
  expire(tick: number): void {
    for (const [k, m] of this.labels) if (m.tick > tick || tick - m.tick > MARK_TICKS) this.labels.delete(k);
    for (const [k, p] of this.lines) if (p.tick > tick || tick - p.tick > MARK_TICKS) this.lines.delete(k);
  }
  get size(): number { return this.labels.size + this.lines.size; }
}

export function mountMarksLayer({ view }: { view: FarmView }): void {
  const stage = document.getElementById('farm-stage');
  if (!stage) return;
  const store = new MarkStore();
  const layer = el('div', { class: 'ml-layer', 'aria-hidden': 'true' });
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'ml-lines');
  layer.append(svg);
  stage.append(layer);
  const pool: HTMLElement[] = [];
  let tick = 0, raf = 0;

  const draw = (): void => {
    raf = 0;
    const labels = [...store.labels.values()].slice(-MAX_LABELS);
    labels.forEach((m, i) => {
      let node = pool[i];
      if (!node) { node = el('span', { class: 'ml-label' }); layer.append(node); pool.push(node); }
      const p = view.project(m.x, m.y, 0.8);
      node.hidden = !p?.visible;
      node.textContent = m.text;
      node.dataset.tile = `${m.x},${m.y}`;
      node.style.setProperty('--ml-bot', botColour(m.bot));
      if (p) node.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    });
    for (let i = labels.length; i < pool.length; i++) pool[i]!.hidden = true;
    svg.replaceChildren(...[...store.lines.values()].map((path) => {
      const line = document.createElementNS(SVG, 'polyline');
      const pts = path.points.map((q) => view.project(q.x, q.y, 0.15)).filter((q): q is NonNullable<typeof q> => !!q);
      line.setAttribute('points', pts.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
      line.setAttribute('stroke', botColour(path.bot));
      line.setAttribute('class', 'ml-line');
      return line;
    }));
    layer.dataset.marks = String(store.labels.size);
    layer.dataset.paths = String(store.lines.size);
    if (store.size) raf = requestAnimationFrame(draw); // the camera moves on its own: keep the overlay on the tiles
  };
  const kick = (): void => { if (!raf) raf = requestAnimationFrame(draw); };

  window.addEventListener('tendril:marks', (e) => {
    const d = (e as CustomEvent<{ marks: Mark[]; paths: DrawnPath[] }>).detail;
    store.add(d.marks, d.paths);
    kick();
  });
  window.addEventListener('tendril:snapshot', (e) => {
    const t = (e as CustomEvent<Snapshot>).detail.tick;
    if (t < tick) { store.labels.clear(); store.lines.clear(); } // a new run or a reset: older drawings no longer apply
    tick = t;
    const before = store.size;
    store.expire(tick);
    if (before !== store.size || store.size) kick();
  });
}
