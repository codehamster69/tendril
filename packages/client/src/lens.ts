import type { FarmView } from './farm-view';
import type { FarmHud, Lens, LensGroup } from './farm-hud';
import { el } from './palette';

/** Keys 1 to 3 pick a lens. The same key again goes back to natural. Soil and Grid keep their second choice. */
const LENSES = [
  { key: '1', id: 'soil', name: 'Soil', ends: { nitrogen: ['poor', 'rich', '#e0c898, #468653'], moisture: ['dry', 'wet', '#e0bb79, #287caf'], fatigue: ['rested', 'tired', '#8fc3a4, #bf6650'] } },
  { key: '2', id: 'growth', name: 'Growth', ends: { growth: ['bare', 'ripe', '#9aa98c, #f2b84b'] } },
  { key: '3', id: 'grid', name: 'Grid', ends: { grid: ['', '', ''], drop: ['near a drop', 'far', '#4fd1b0, #c86a3a'] } },
] as const;
type Ends = Record<string, readonly [string, string, string]>;

const typing = (t: EventTarget | null): boolean => {
  const e = t as HTMLElement | null;
  return !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || !!e.closest?.('.cm-editor, .monaco-editor, dialog, .hk-overlay'));
};

/** One lens at a time, a tiny legend, and number keys. The soil-lens select in the farm bar stays in step. */
export function mountLens(view: FarmView, stage: HTMLElement, hud?: FarmHud): void {
  const legend = el('div', { id: 'lens-legend', class: 'hk-chip lens-legend', role: 'status', hidden: '' });
  const name = el('small');
  const lo = el('span', { class: 'lens-end' }), hi = el('span', { class: 'lens-end' });
  const bar = el('i', { class: 'lens-bar', 'aria-hidden': 'true' });
  legend.append(name, lo, bar, hi);
  stage.append(legend);
  const select = document.getElementById('soil-overlay') as HTMLSelectElement | null;

  const current = (): string => select?.dataset.lens ?? select?.value ?? 'none';
  const show = (): void => {
    const cur = current();
    const l = LENSES.find((x) => cur in (x.ends as Ends));
    legend.hidden = !l;
    if (!l) return;
    const [a, b, grad] = (l.ends as Ends)[cur]!;
    name.textContent = `${l.key} ${l.name}`;
    lo.textContent = a; hi.textContent = b;
    bar.hidden = !grad;
    if (grad) bar.style.background = `linear-gradient(90deg, ${grad})`;
  };
  const set = (id: string): void => {
    if (!hud) { view.setLens(id as Lens); show(); return; }
    hud.chooseLens(id as Lens | LensGroup);
    show();
  };
  select?.addEventListener('lens-applied', show);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || typing(e.target)) return;
    const l = LENSES.find((x) => x.key === e.key);
    if (!l) return;
    e.preventDefault();
    set(select?.value === l.id ? 'none' : l.id);
  });
  show();
}
