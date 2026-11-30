import { UNLOCKS } from '@tendril/sim/src/index.ts';

/** Names of researchable things (crops, buildings, satchel) in unlock-bit order. */
export const RESEARCH_NAMES: readonly string[] = UNLOCKS.map((u) => u.name);

/** Calls whose argument is a research name, where a locked name is exactly what the player may want. */
export const RESEARCH_TARGETS: ReadonlySet<string> = new Set(['unlock', 'unlocked', 'unlock_cost']);

/** Whether the research `name` is switched on in the `unlocks` mask. Names that are not research are always available. */
export function isUnlocked(name: string, unlocks: number | null): boolean {
  const bit = RESEARCH_NAMES.indexOf(name);
  return unlocks === null || bit < 0 || (unlocks & (1 << bit)) !== 0;
}

export interface CallContext { name: string; arg: number }

/**
 * The call the cursor sits inside: `plant(carrot` or the command form `sell carrot, ` on the same line. `arg` counts the commas
 * before the cursor at the call's own depth. Returns null outside any call, so the help shows only while it applies.
 */
export function callContext(line: string, col: number): CallContext | null {
  const before = line.slice(0, col).replace(/"([^"\\]|\\.)*("|$)|'([^'\\]|\\.)*('|$)/g, (s) => ' '.repeat(s.length));
  const stack: { name: string; commas: number }[] = [];
  for (let i = 0; i < before.length; i++) {
    const c = before[i]!;
    if (c === '(') {
      const m = /([A-Za-z_]\w*)\s*$/.exec(before.slice(0, i));
      stack.push({ name: m ? m[1]! : '', commas: 0 });
    } else if (c === ')') stack.pop();
    else if (c === ',' && stack.length) stack[stack.length - 1]!.commas++;
  }
  const open = stack[stack.length - 1];
  if (open) return open.name ? { name: open.name, arg: open.commas } : null;
  const cmd = /^\s*(?:[A-Za-z_]\w*\s*=\s*)?([A-Za-z_]\w*)[ \t]+(?![=+*/<>!%])/.exec(before);
  if (!cmd) return null;
  return { name: cmd[1]!, arg: (before.slice(before.indexOf(cmd[1]!) + cmd[1]!.length).match(/,/g) ?? []).length };
}

/** Splits a signature such as `sell item, units` or `go_to(x, y)` into its name and parameters. */
export function parseSignature(signature: string): { name: string; params: string[] } {
  const m = /^(\w+)(?:\((.*)\)|\s+(.*))?$/.exec(signature);
  if (!m) return { name: signature, params: [] };
  const rest = m[2] ?? m[3] ?? '';
  return { name: m[1]!, params: rest.split(/\s*,\s*/).filter((p) => p !== '') };
}
