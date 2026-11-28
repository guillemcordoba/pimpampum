/**
 * THE OTHER FIVE LIGHTS, on control games whose answer is known from how they
 * are built: a kit far stronger than the rest, a card that does nothing, one
 * card that is the whole hand, a game nobody can win, a blow nobody can stop.
 * Each light must go red on its control and stay green where nothing is wrong.
 */
import { describe, expect, it } from 'vitest';
import { lights, measure, type LightId, type Measurement } from '../src/index.js';
import { AMBUSH, DECK, EVEN, fights, hero, judged, ladderKit, SOLO, SYNTHETIC_REF, WALL } from './controls.js';

const tripped = (m: Measurement, id: LightId): string[] => lights(m).find(l => l.id === id)!.tripped.map(t => t.key);

describe('classes are balanced', () => {
  it('RED on a kit far above the rest, and on one as far below; green on the middle', async () => {
    // Rungs 3, 6 and 8 average 5, 7.5 and 10: as far below the middle as above it.
    const kits = [ladderKit('low', 3), ladderKit('mid', 6), ladderKit('mid2', 6), ladderKit('high', 8)];
    const m = await measure({ set: SYNTHETIC_REF, level: 3, kits: kits.map(k => k.id), recipes: kits, size: 2, fights: fights(12_000), hero: hero(), parts: ['pool', 'kits'] });
    if (!judged) return;
    const red = tripped(m, 'balanced');
    expect(red).toContain('L3 balanced high');
    expect(red).toContain('L3 balanced low');
    expect(red).not.toContain('L3 balanced mid');
  });
});

describe('cards', () => {
  it('a card that does nothing is useless, and a bigger attack is worth more than a smaller one', async () => {
    const m = await measure({ set: SYNTHETIC_REF, level: 6, kits: ['deck'], recipes: [DECK], size: 2, fights: fights(16_000), hero: kit => ({ kit, level: 6, pv: 15 }), parts: ['cards'] });
    if (!judged) return;
    expect(tripped(m, 'no-useless-card')).toContain('L6 card deck-5 useless');
    const worth = Object.fromEntries(m.cards!.map(c => [c.card, c.worth]));
    expect(worth['deck-1']).toBeGreaterThan(worth['deck-2']);
    expect(worth['deck-2']).toBeGreaterThan(worth['deck-3']);
  });

  it('one card that is the whole hand carries its kit', async () => {
    const m = await measure({ set: SYNTHETIC_REF, level: 3, kits: ['solo'], recipes: [SOLO], size: 2, fights: fights(12_000), hero: hero(), parts: ['cards'] });
    if (!judged) return;
    expect(tripped(m, 'no-card-carries')).toContain('L3 carries solo');
  });

  it('a hand of cards that all pull their weight carries nothing', async () => {
    const m = await measure({ set: SYNTHETIC_REF, level: 6, kits: ['even'], recipes: [EVEN], size: 2, fights: fights(16_000), hero: kit => ({ kit, level: 6, pv: 15 }), parts: ['cards'] });
    if (!judged) return;
    expect(tripped(m, 'no-card-carries')).toEqual([]);
  });
});

describe('battles are short', () => {
  it('RED where nothing can be killed', async () => {
    const m = await measure({ set: SYNTHETIC_REF, level: 3, kits: ['wall'], recipes: [WALL], size: 2, fights: fights(3_000), hero: hero(), parts: ['pool'] });
    if (!judged) return;
    expect(tripped(m, 'short-battles').some(k => k.endsWith('length long') || k.endsWith('length stalls'))).toBe(true);
  });
});

describe('nobody dies to what they could not stop', () => {
  it('RED on a fast blow that fells a fresh hero, green on plain kits', async () => {
    const ambush = await measure({ set: SYNTHETIC_REF, level: 3, kits: ['ambush'], recipes: [AMBUSH], size: 2, fights: fights(3_000), hero: hero(), parts: ['pool'] });
    const plain = await measure({ set: SYNTHETIC_REF, level: 3, kits: ['mid'], recipes: [ladderKit('mid', 6)], size: 2, fights: fights(3_000), hero: hero(), parts: ['pool'] });
    if (!judged) return;
    expect(tripped(ambush, 'no-unanswerable-kill')).toContain('L3 unanswerable ambush-1');
    expect(tripped(plain, 'no-unanswerable-kill')).toEqual([]);
  });
});
