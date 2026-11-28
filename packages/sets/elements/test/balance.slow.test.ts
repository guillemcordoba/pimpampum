/**
 * IS THE ELEMENTS SET BALANCED? The six lights of intentions.md, at levels 3,
 * 6 and 10, four heroes a side. Red when a light trips on something not in
 * `known.ts`; and when something listed there no longer trips, so the list
 * only holds what is still true.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { lights, report, type Measurement } from '@pimpampum/balance';
import { fights, isolated, SMOKE } from '@pimpampum/simulator';
import { KNOWN } from './known.js';

const WORK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'balance.work.ts');
const LEVELS = SMOKE ? [3] : [3, 6, 10];

describe.each(LEVELS)('the elements set at level %i', level => {
  let m: Measurement;
  beforeAll(async () => {
    m = await isolated<Measurement>(WORK, 'measureLevel', [level, fights(20_000)]);
    console.log(report(m, KNOWN));
  });

  it('trips no light outside its known list', () => {
    if (SMOKE) return;
    const fresh = lights(m).flatMap(l => l.tripped).filter(t => !(t.key in KNOWN));
    expect(fresh.map(t => t.text), 'red, and not listed in test/known.ts').toEqual([]);
  });

  it('lists nothing as known that no longer trips', () => {
    if (SMOKE) return;
    const tripped = new Set(lights(m).flatMap(l => l.tripped.map(t => t.key)));
    const stale = Object.keys(KNOWN).filter(k => k.startsWith(`L${level} `) && !tripped.has(k));
    expect(stale, 'listed in test/known.ts but green now: delete them').toEqual([]);
  });
});
