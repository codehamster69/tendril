// Stored programs for the compatibility test: every shipped example, lesson starter and solution, fenced block of the language doc, and the example of every reference entry.
// `snapshot` is what a program compiles to; test/compat-baseline.json holds it as it was before crews, zones, jobs and marks existed.
import { readFileSync, readdirSync } from 'node:fs';
import { LESSONS } from '../../client/src/lessons.ts';
import { API, compile, countTokens, unparse } from '../src/index.ts';
import { SOFT_NAMES } from '../src/api.ts';

const root = new URL('../../../', import.meta.url);
const read = (p: string): string => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts may use CRLF

export function storedPrograms(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of readdirSync(new URL('packages/lang/examples/', root)).filter((x) => x.endsWith('.sprout'))) out[`examples/${f}`] = read(`packages/lang/examples/${f}`);
  out['site/grower.sprout'] = read('packages/site/src/data/grower.sprout');
  for (const l of LESSONS) { out[`${l.id}/starter`] = l.starter; out[`${l.id}/solution`] = l.solution; }
  for (const a of API) if (!SOFT_NAMES.has(a.name)) out[`api/${a.name}`] = a.example;
  const oldDoc = read('docs/LANGUAGE.md').split('\n## 12.')[0]!; // section 12 is new; the rest of the doc is the old language
  [...oldDoc.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].forEach((m, i) => { out[`language-doc/${i}`] = m[1]!; });
  return out;
}

/** The tidied program a source compiles to (what "See the full program" shows), or its first error; plus its brevity score. */
export function snapshot(source: string): string {
  const { program, diagnostics } = compile(source);
  if (!program) return `error ${diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.line}:${d.message}`).join('|')}`;
  return `${countTokens(source)}\n${unparse(program.body)}`;
}
