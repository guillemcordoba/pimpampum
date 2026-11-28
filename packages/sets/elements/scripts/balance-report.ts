/**
 * THE ELEMENTS SET'S BALANCE REPORT: the six lights at each level, what
 * tripped them, and what each read.
 *
 *   pnpm --filter @pimpampum/set-elements balance [--level 3,6,10] [--fights 20000] [--saved]
 *
 * Each level's measurement is saved beside the cache: `rate-kit` re-rates one
 * changed kit against its rating, and the lights can be read again from it
 * without playing a fight (`--saved`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { measure, report, type Measurement } from '@pimpampum/balance';
import { fights, flag, useSet } from '@pimpampum/simulator';
import { ELEMENTS, ELEMENTS_REF } from '../src/simulation/index.js';
import { KNOWN } from '../test/known.js';
import { measurementFile } from './saved.js';

useSet(ELEMENTS);
const levels = (flag('--level') ?? '3,6,10').split(',').map(Number);
for (const level of levels) {
  const started = Date.now();
  const file = measurementFile('elements', level);
  if (process.argv.includes('--saved')) { console.log(report(JSON.parse(fs.readFileSync(file, 'utf8')) as Measurement, KNOWN)); continue; }
  const m = await measure({ set: ELEMENTS_REF, level, kits: ELEMENTS.mainKits, fights: fights(20_000) });
  console.log(`${report(m, KNOWN)}\n  (${((Date.now() - started) / 60_000).toFixed(1)} minutes)\n`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(m));
}
