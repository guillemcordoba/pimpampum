/**
 * A player's tier and card types are computed from its rule, never declared:
 * what it reads decides how smart it may be called.
 */
import { describe, expect, it } from 'vitest';
import { playerOf, players, ruleRoster, rulePlayer, searchPlayer, tierOf, typesOf, within, type Rule } from '../src/index.js';

const base: Rule = { seats: [[{ play: 'A' }], [{ play: 'A' }]], card: 'big', target: 'first', guard: 'self' };

describe('a rule\'s tier is the most it reads', () => {
  it.each([
    ['a fixed plan reads nothing', base, 0],
    ['a script by round reads nothing', { ...base, seats: [[{ if: { round: 1 }, play: 'F' }, { play: 'A' }], base.seats[1]] }, 0],
    ['fixed odds read nothing', { ...base, seats: [[{ if: { chance: 0.5 }, play: 'D' }, { play: 'A' }], base.seats[1]] }, 0],
    ['its own PV is its own side', { ...base, seats: [[{ if: { own: 0.4 }, play: 'D' }, { play: 'A' }], base.seats[1]] }, 1],
    ['guarding the lowest ally is its own side', { ...base, guard: 'lowest' }, 1],
    ['hitting the lowest enemy is the table', { ...base, target: 'lowest' }, 2],
    ['an enemy\'s PV is the table', { ...base, seats: [[{ if: { foe: 0.4 }, play: 'A' }, { play: 'D' }], base.seats[1]] }, 2],
    ['what the enemy played is the opponent', { ...base, seats: [[{ if: { last: 'A' }, play: 'D' }, { play: 'A' }], base.seats[1]] }, 3],
    ['guarding whoever is aimed at is the opponent', { ...base, guard: 'aimed' }, 3],
  ] as [string, Rule, number][])('%s', (_name, rule, tier) => {
    expect(tierOf(rule)).toBe(tier);
  });

  it('one read anywhere in the rule is enough', () => {
    expect(tierOf({ ...base, target: 'lowest', seats: [base.seats[0], [{ if: { last: 'F' }, play: 'A' }, { play: 'D' }]] })).toBe(3);
  });
});

describe('the card types a rule may play', () => {
  it('are the types its steps name', () => {
    expect(typesOf(base)).toBe('A');
    expect(typesOf({ ...base, seats: [[{ play: 'A' }], [{ if: { own: 0.4 }, play: 'D' }, { play: 'F' }]] })).toBe('ADF');
    expect(within('AD', 'ADF')).toBe(true);
    expect(within('AF', 'AD')).toBe(false);
  });
});

describe('the pool', () => {
  it('holds players of every tier, named apart, and rebuilds each from its key', () => {
    const pool = players();
    expect(new Set(pool.map(p => p.key)).size).toBe(pool.length);
    for (const tier of [0, 1, 2, 3, 4]) expect(pool.filter(p => p.tier === tier).length, `tier ${tier}`).toBeGreaterThan(2);
    for (const p of pool) expect(playerOf(p.key)).toEqual(p);
  });

  it('labels a rule from what it reads, and the search as tier 4 with the types it is held to', () => {
    for (const r of ruleRoster(true)) expect(rulePlayer(r).tier).toBe(tierOf(r));
    expect(searchPlayer('whole')).toMatchObject({ tier: 4, types: 'ADF' });
    expect(searchPlayer('A')).toMatchObject({ tier: 4, types: 'A' });
  });

  it('adds the rules that read revealed cards only where the rules reveal them', () => {
    const reads = (r: Rule) => r.seats.flat().some(s => s.if && 'now' in s.if);
    expect(ruleRoster().some(reads)).toBe(false);
    expect(ruleRoster(true).some(reads)).toBe(true);
  });
});
