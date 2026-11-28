/**
 * HOW STRONG IS THIS KIT NOW? After a change to one kit: fresh fights with it,
 * and only its own numbers in the last full rating re-fitted. Minutes, not
 * the full measurement's hour; run `balance` again after a run of changes.
 *
 *   pnpm --filter @pimpampum/set-elements rate-kit --kit firebender [--level 6] [--fights 1500]
 */
import fs from 'node:fs';
import { asElo, rateKit } from '@pimpampum/balance';
import { fights, flag, useSet } from '@pimpampum/simulator';
import { ELEMENTS, ELEMENTS_REF } from '../src/simulation/index.js';
import { measurementFile } from './saved.js';

useSet(ELEMENTS);
const kit = flag('--kit'), level = Number(flag('--level') ?? 6);
if (!kit || !ELEMENTS.mainKits.includes(kit)) throw new Error(`--kit: one of ${ELEMENTS.mainKits.join(', ')}`);
const file = measurementFile('elements', level);
if (!fs.existsSync(file)) throw new Error(`no measurement for level ${level} yet: run \`pnpm --filter @pimpampum/set-elements balance --level ${level}\` first`);
const r = await rateKit({ set: ELEMENTS_REF, level, kits: ELEMENTS.mainKits, kit, rating: JSON.parse(fs.readFileSync(file, 'utf8')).rating, fights: fights(1500) });
const line = (k: typeof r.before) => `wins ${Math.round(100 * k.winRate)} in 100 against the field under its best player (${k.best}), ${asElo(k.winRate) >= 0 ? '+' : ''}${asElo(k.winRate).toFixed(0)} Elo`;
console.log(`${kit} at level ${level}, re-rated on ${r.fights} fresh fights:\n  at the last full measurement: ${line(r.before)}\n  now:                          ${line(r.after)}`);
