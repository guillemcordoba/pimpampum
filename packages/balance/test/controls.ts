/**
 * CONTROL GAMES — kit recipes whose answer is known from how they are built,
 * and what every control test shares. The measurement is run on these, on
 * bench's synthetic set, and must say the known thing.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SMOKE, type Fighter, type KitRecipe, type SetRef } from '@pimpampum/simulator';


/** Where a child process finds the set these tests install (`test/setup.ts`). */
export const SYNTHETIC_REF: SetRef = { module: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../simulator/dist/testing.js'), export: 'SYNTHETIC' };

/** Fights for a control at full size; a smoke run only checks that it still executes. */
export const fights = (full: number): number => (SMOKE ? 120 : full);
export const judged = !SMOKE;

export const PV = 15;
/** A control hero: all three of its kit's cards, on one PV. */
export const hero = (pv = PV) => (kit: string): Fighter => ({ kit, level: 3, pv });

/** The dice ladder's rungs 3 to 8 (`sets/shared/src/ladder.ts`), copied: this package knows no set. */
const ATTACK: Record<number, string> = { 3: '2d4', 4: '2d4+1', 5: '2d6', 6: '3d4', 7: '3d4+1', 8: '4d4' };
const DEFENSE: Record<number, string> = { 3: '2d6', 4: '3d4', 5: '2d6+2', 6: '3d4+2', 7: '2d8+2', 8: '5d4' };

/** A vanilla kit on a rung: Strike, Guard, and an Aim worth the Strike again. */
export function ladderKit(id: string, rung: number): KitRecipe {
  return { id, cards: [{ type: 'A', dice: ATTACK[rung] }, { type: 'D', dice: DEFENSE[rung] }, { type: 'F', fx: 'aim', fxDice: ATTACK[rung] }] };
}

/** The same kit whose Strike adds 2d6 against heroes of `prey`. */
export function baneKit(id: string, prey: string): KitRecipe {
  const k = ladderKit(id, 6);
  k.cards[0] = { ...k.cards[0], fx: 'bane', fxDice: '2d6', other: prey };
  return k;
}

/** The same kit whose Strike adds 2d6 while a hero of `partner` stands beside it. */
export function duoKit(id: string, partner: string): KitRecipe {
  const k = ladderKit(id, 5);
  k.cards[0] = { ...k.cards[0], fx: 'duo', fxDice: '2d6', other: partner };
  return k;
}

/** Attacking simply wins: a guard that stops nothing, a Focus that does nothing. */
export const BRAWL: KitRecipe = { id: 'brawl', cards: [{ type: 'A', dice: '3d4' }, { type: 'D', dice: '1d4' }, { type: 'F', fx: 'noop' }] };
/** No choice exists: three identical attacks. */
export const FLAT: KitRecipe = { id: 'flat', cards: [{ type: 'A', dice: '2d6' }, { type: 'A', dice: '2d6' }, { type: 'A', dice: '2d6' }] };
/** Whom to hit is on the table: a fragile heavy hitter beside a tough weak one. */
export const GLASS: KitRecipe = { id: 'glass', cards: [{ type: 'A', dice: '3d6' }, { type: 'D', dice: '1d4' }, { type: 'F', fx: 'noop' }] };
export const TANK: KitRecipe = { id: 'tank', cards: [{ type: 'A', dice: '1d4' }, { type: 'D', dice: '1d4' }, { type: 'F', fx: 'noop' }] };
/** A triangle of card types: a guard that holds and hits back, a Focus that goes through any guard, an attack that interrupts a Focus. */
export const TRIANGLE: KitRecipe = { id: 'tri', cards: [{ type: 'A', dice: '2d6' }, { type: 'D', dice: '6d6', fx: 'riposte', fxDice: '2d6' }, { type: 'F', dice: '2d6', fx: 'blast' }] };
/** Nothing can be killed: guards only. */
export const WALL: KitRecipe = { id: 'wall', cards: [{ type: 'D', dice: '3d6' }, { type: 'D', dice: '2d6' }, { type: 'D', dice: '2d6' }] };
/** A fast blow no guard is up in time for, big enough to fell a fresh hero. */
export const AMBUSH: KitRecipe = { id: 'ambush', cards: [{ type: 'A', dice: '4d6+6', fast: true }, { type: 'D', dice: '2d6' }, { type: 'F', fx: 'noop' }] };
/** A hand to rate card by card: a big attack, twin attacks, a small one, a guard, a Focus that does nothing. */
export const DECK: KitRecipe = { id: 'deck', cards: [
  { type: 'A', dice: '3d6' }, { type: 'A', dice: '2d6' }, { type: 'A', dice: '1d4' }, { type: 'D', dice: '3d4+2' }, { type: 'F', fx: 'noop' },
] };
/** Every card with a twin that stands in for it: no card is the hand. */
export const EVEN: KitRecipe = { id: 'even', cards: [{ type: 'A', dice: '2d6' }, { type: 'A', dice: '2d6' }, { type: 'D', dice: '3d4+2' }, { type: 'D', dice: '3d4+2' }] };
/** One attack and nothing else worth holding: the card is the kit. */
export const SOLO: KitRecipe = { id: 'solo', cards: [{ type: 'A', dice: '3d6' }, { type: 'D', dice: '1d4' }, { type: 'F', fx: 'noop' }] };
