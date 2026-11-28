/**
 * DOES THE MEASUREMENT TELL A GAME WHERE THINKING PAYS FROM ONE WHERE IT DOES
 * NOT? Control games, two a side, whose answer is known from how they are
 * built. Real content can never say whether a red light fired because the
 * game is broken or because the light is.
 */
import { describe, expect, it } from 'vitest';
import { lights, measure, type Light, type Measurement } from '../src/index.js';
import { BRAWL, fights, FLAT, GLASS, hero, judged, SYNTHETIC_REF, TANK, TRIANGLE } from './controls.js';

const pool = (kits: string[], recipes: typeof BRAWL[], extra: Partial<Parameters<typeof measure>[0]> = {}): Promise<Measurement> =>
  measure({ set: SYNTHETIC_REF, level: 3, kits, recipes, size: 2, fights: fights(24_000), hero: hero(), parts: ['pool'], ...extra });
const smart = (m: Measurement): Light => lights(m).find(l => l.id === 'smart-beats-dumb')!;
const tripped = (m: Measurement, what: string): boolean => smart(m).tripped.some(t => t.key.endsWith(what));
const clear = (g: { gain: number; se: number }, by: number) => g.gain - 2 * g.se > by;

describe('smart beats dumb, on games built to have an answer', () => {
  it('RED where attacking simply wins: reading earns nothing, and neither does the rest of the hand', async () => {
    const m = await pool(['brawl'], [BRAWL]);
    if (!judged) return;
    expect(tripped(m, 'smart reading'), 'reading').toBe(true);
    expect(tripped(m, 'smart guarantee'), 'guarantee').toBe(true);
    expect(tripped(m, 'smart hand'), 'hand').toBe(true);
  });

  it('RED where there is no choice to make', async () => {
    const m = await pool(['flat'], [FLAT]);
    if (!judged) return;
    expect(tripped(m, 'smart reading')).toBe(true);
    expect(tripped(m, 'smart hand')).toBe(true);
  });

  it('reading the table pays where whom to hit is on the table', async () => {
    // A fragile heavy hitter beside a tough weak one, in either seat: the right target is the one with least PV.
    const pv: Record<string, number> = { glass: 8, tank: 30 };
    const m = await pool(['glass', 'tank'], [GLASS, TANK], { hero: kit => ({ kit, level: 3, pv: pv[kit] }), ownKits: true });
    if (!judged) return;
    expect(clear(m.pool!.step[1], 30), `reading the table added ${m.pool!.step[1].gain.toFixed(0)}`).toBe(true);
    expect(tripped(m, 'smart reading')).toBe(false);
    expect(tripped(m, 'smart guarantee')).toBe(false);
  });

  it('reading the opponent pays where one corner\'s cards are shown first, and the whole hand pays in a triangle of card types', async () => {
    const m = await pool(['tri'], [TRIANGLE], { reveal: true });
    if (!judged) return;
    expect(clear(m.pool!.step[2], 30), `reading the opponent added ${m.pool!.step[2].gain.toFixed(0)}`).toBe(true);
    expect(tripped(m, 'smart reading')).toBe(false);
    expect(tripped(m, 'smart hand')).toBe(false);
  });
});
