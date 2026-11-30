// "See full program": a read-only view of the plain Sprout that `tend` blocks and `when` rules compile into (docs/LANGUAGE.md, section 11).
import './packets.css';
import { expandTend } from '@tendril/lang/src/index.ts';
import type { Editor } from './editor';
import { el } from './palette';

/** True when the program uses rules, the only case where the expansion differs from what was written. */
export const usesRules = (source: string): boolean => /^[ \t]*(tend|when)\b/m.test(source);

export function mountFullProgram({ editor }: { editor: Editor }): void {
  const host = document.getElementById('editor');
  if (!host?.parentElement || document.getElementById('btn-full-program')) return;
  const button = el('button', { id: 'btn-full-program', class: 'hk-button', type: 'button', title: 'Read the plain code that your tend rules turn into', text: 'See full program' });
  const row = host.parentElement.querySelector('.pk-actions') ?? host.parentElement.insertBefore(el('div', { class: 'pk-actions', role: 'group', 'aria-label': 'Program tools' }), host);
  row.append(button);
  const sync = (): void => { button.hidden = !usesRules(editor.getSource()); };
  sync();
  editor.onChange(sync);
  button.addEventListener('click', () => {
    const { source, diagnostics } = expandTend(editor.getSource());
    document.querySelector('.pk-dialog')?.remove();
    const close = el('button', { class: 'hk-button', type: 'button', text: 'Close' });
    const note = el('p', { class: 'pk-note', text: source === null ? `Fix these first: ${diagnostics.filter((d) => d.severity === 'error').map((d) => `line ${d.line}: ${d.message}`).join(' · ')}` : 'This is the code your bots really run. It is read-only: change your rules in the editor.' });
    const code = el('pre', { class: 'pk-code', tabindex: '0', 'aria-label': 'Full program' });
    code.textContent = source ?? '';
    const dialog = el('dialog', { class: 'pk-dialog', 'aria-label': 'Full program' }, el('header', {}, el('h2', { text: 'Full program' }), close), note, ...(source === null ? [] : [code]));
    const done = (): void => { if (dialog.open) dialog.close(); dialog.remove(); };
    close.addEventListener('click', done);
    dialog.addEventListener('cancel', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  });
}
