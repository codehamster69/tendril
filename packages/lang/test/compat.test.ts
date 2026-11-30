// Crews, zones, the job board and marks add words; they must not change what any existing program compiles to or scores.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { snapshot, storedPrograms } from './compat.ts';

const baseline = JSON.parse(readFileSync(new URL('./compat-baseline.json', import.meta.url), 'utf8')) as Record<string, string>;

describe('stored programs compile exactly as before', () => {
  const programs = storedPrograms();
  it('covers the stored set', () => { expect(Object.keys(programs).sort()).toEqual(Object.keys(baseline).sort()); });
  for (const [name, source] of Object.entries(programs)) it(name, () => { expect(snapshot(source)).toBe(baseline[name]); });
});
