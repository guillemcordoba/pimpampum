/**
 * ONE CONTEST FOR EVERY BLOW (rulings of 2026-11-01): an extra blow is rolled
 * like a card's attack (roll bonuses, fatigue), but it is not a card play, so
 * no card's own effects run for it. A total thrown on is contested as it is.
 * A standing wall defends like a live defense and joins any guard into a
 * wall. A DEFENSE BLOCKS ONE ATTACK CARD (the user, 2026-12-12): it rolls once
 * a round and meets, whole, every blow of the one card it blocks on the body
 * it covers; other cards' blows pass it by — save an area attack, which meets
 * every defense on the body — and so does a blow from no card
 * (a counter, a returned blow). An extra blow that is part of a card (a blade
 * of it, its second blow: `ofCard`) is met as that card.
 */
import { describe, it, expect } from 'vitest';
import { CombatEngine, DiceRoll, EffectRegistry, withSeed, type StatusBehavior } from '../src/index.js';
import { TEST_SKILL, attackCard, defenseCard, fighter, focusCard, playRound } from '../src/testing.js';

const one = () => new DiceRoll(1, 1);

/** Dice that count how often they are rolled. */
class CountingDice extends DiceRoll {
  calls = 0;
  override roll(): number { this.calls++; return super.roll(); }
}

function registry(extraBlow: (ctx: Parameters<NonNullable<Parameters<EffectRegistry['register']>[1]['onAttackHit']>>[0]) => void = () => {}): EffectRegistry {
  const r = new EffectRegistry();
  r.register('strike_again', { onAttackHit: ctx => extraBlow(ctx) });
  r.register('riposte', {
    onDefend(ctx) { if (ctx.target) ctx.engine.performExtraAttack(ctx.source, ctx.target, one(), { label: 'riposte' }); },
  });
  return r;
}

describe('an extra blow', () => {
  it('carries its roll bonus and fatigue, and no level, like the card attack', () => {
    const r = registry(ctx => ctx.engine.performExtraAttack(ctx.source, ctx.targets[0], one(), { skillId: TEST_SKILL, rollBonus: 4 }));
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 4, effects: [{ type: 'strike_again' }] })], { level: 3, fatigue: 1 });
    const t = fighter('T', [focusCard()], { pv: 100 });
    const e = new CombatEngine([a], [t], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0 }]);
    // Each blow: 1 + 4 − fatigue 1 = 4, undefended; level 3 adds nothing.
    expect(t.currentPV).toBe(100 - 4 - 4);
  });

  it('thrown on as a total, is contested as it is: no term added', () => {
    const r = registry(ctx => ctx.engine.performExtraAttack(ctx.source, ctx.targets[0], 7));
    const a = fighter('A', [attackCard('hit', { dice: one(), effects: [{ type: 'strike_again' }] })], { level: 3, fatigue: 2 });
    const t = fighter('T', [focusCard()], { pv: 100 });
    const e = new CombatEngine([a], [t], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0 }]);
    // The card's blow: 1 − fatigue 2, floored at 0; the total thrown on: 7.
    expect(t.currentPV).toBe(100 - 0 - 7);
  });

  it('runs no card\'s own effects: a strike again that hits does not strike again', () => {
    let extras = 0;
    const r = registry(ctx => { extras++; ctx.engine.performExtraAttack(ctx.source, ctx.targets[0], one(), { skillId: TEST_SKILL, rollBonus: 50 }); });
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 200, effects: [{ type: 'strike_again' }] })], { pv: 100 });
    const d = fighter('D', [defenseCard('parry', { dice: one(), rollBonus: 0 })], { pv: 500 });
    const e = new CombatEngine([a], [d], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }]);
    expect(extras, 'one extra blow for the card\'s one hit').toBe(1);
    // 201 − 1 through the guard; the extra 51, from no card, meets no defense.
    expect(d.currentPV).toBe(500 - 200 - 51);
  });

  it('part of a card, meets the defender\'s card like an attack does: a parried blow is answered', () => {
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 200, effects: [{ type: 'strike_again' }] })], { pv: 100 });
    const t = fighter('T', [focusCard()], { pv: 500 });
    const d = fighter('D', [defenseCard('parry', { dice: one(), rollBonus: 100, effects: [{ type: 'riposte' }] })], { pv: 500 });
    // A hits T, open; its card's second blow goes to D, behind its own guard.
    const r = registry(ctx => ctx.engine.performExtraAttack(ctx.source, d, one(), { skillId: TEST_SKILL, ofCard: ctx.action }));
    const e = new CombatEngine([a], [t, d], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0 }, { team: 1, idx: 1, actionIdx: 0, targets: [{ team: 1, idx: 1 }] }]);
    // The extra blow's 1 is parried by D's 101, and D's card answers it: 1 on A.
    expect(d.currentPV).toBe(500);
    expect(a.currentPV).toBe(100 - 1);
  });

  it('part of a card, meets the whole guard blocking that card, which rolls once', () => {
    const guardDice = new CountingDice(1, 1);
    const r = registry(ctx => ctx.engine.performExtraAttack(ctx.source, ctx.targets[0], one(), { skillId: TEST_SKILL, ofCard: ctx.action }));
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 4, effects: [{ type: 'strike_again' }] })], { pv: 100 });
    const d = fighter('D', [defenseCard('parry', { dice: guardDice, rollBonus: 2 })], { pv: 100 });
    const e = new CombatEngine([a], [d], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }]);
    expect(guardDice.calls).toBe(1);
    // The card's 5 breaks the guard's 3 by 2; its second blow, 1, meets the whole 3.
    expect(d.currentPV).toBe(100 - 2);
  });

  it('from no card, meets no defense', () => {
    const r = registry(ctx => ctx.engine.performExtraAttack(ctx.source, ctx.targets[0], one(), { skillId: TEST_SKILL }));
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 4, effects: [{ type: 'strike_again' }] })], { pv: 100 });
    const d = fighter('D', [defenseCard('parry', { dice: one(), rollBonus: 2 })], { pv: 100 });
    const e = new CombatEngine([a], [d], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }]);
    // The card's 5 through the guard's 3: 2; the extra 1, open.
    expect(d.currentPV).toBe(100 - 2 - 1);
  });
});

describe('an extra blow with defense options', () => {
  /** A Focus that throws a 3 at its target with `opts`, and its registry. */
  function thrower(opts: Parameters<CombatEngine['performExtraAttack']>[3]) {
    const r = registry();
    r.register('throw', {
      getTargetRequirement: () => 'enemy',
      onResolve: ctx => { ctx.engine.performExtraAttack(ctx.source, ctx.targets[0], 3, { ...opts, ofCard: ctx.action }); },
    });
    return { r, a: fighter('A', [focusCard('throw', { effects: [{ type: 'throw' }] })], { pv: 100 }) };
  }
  const aim = (team: number, idx: number) => [{ team, idx }];

  it('defenseAdds: the guard adds its total to the blow, and the guard takes it', () => {
    const { r, a } = thrower({ defenseAdds: true });
    const t = fighter('T', [focusCard()], { pv: 100 });
    const g = fighter('G', [defenseCard('parry', { dice: one(), rollBonus: 4 })], { pv: 100 });
    playRound(new CombatEngine([a], [t, g], { registry: r }), [{ team: 0, idx: 0, actionIdx: 0, targets: aim(1, 0) }, { team: 1, idx: 0, actionIdx: 0 }, { team: 1, idx: 1, actionIdx: 0, targets: aim(1, 0) }]);
    // 3 + the guard's 5, on the guard.
    expect([t.currentPV, g.currentPV]).toEqual([100, 92]);
  });

  it('defenseAdds: a wall adds its sum', () => {
    const { r, a } = thrower({ defenseAdds: true });
    const t = fighter('T', [defenseCard('parry', { dice: one(), rollBonus: 1 })], { pv: 100 });
    const g = fighter('G', [defenseCard('parry', { dice: one(), rollBonus: 4 })], { pv: 100 });
    playRound(new CombatEngine([a], [t, g], { registry: r }), [{ team: 0, idx: 0, actionIdx: 0, targets: aim(1, 0) }, { team: 1, idx: 0, actionIdx: 0, targets: aim(1, 0) }, { team: 1, idx: 1, actionIdx: 0, targets: aim(1, 0) }]);
    // 3 + 2 + 5 = 10, shared by the two behind the wall.
    expect([t.currentPV, g.currentPV]).toEqual([95, 95]);
  });

  it('minDefenseRolls: the guard rolls that many times for the blow', () => {
    const { r, a } = thrower({ minDefenseRolls: 5 });
    const guardDice = new CountingDice(1, 1);
    const d = fighter('D', [defenseCard('parry', { dice: guardDice, rollBonus: 0 })], { pv: 100 });
    playRound(new CombatEngine([a], [d], { registry: r }), [{ team: 0, idx: 0, actionIdx: 0, targets: aim(1, 0) }, { team: 1, idx: 0, actionIdx: 0, targets: aim(1, 0) }]);
    expect(guardDice.calls).toBe(5);
  });
});

describe('a standing wall', () => {
  const broken: string[] = [];
  const WALL: StatusBehavior = {
    standingGuard: ctx => ({ defender: ctx.entry.data!['caster'] as never, dice: one(), skillId: TEST_SKILL, rollBonus: 9, name: 'mur' }),
    onStandingGuardBroken: ctx => { broken.push(ctx.holder.name); },
  };

  it('joins a live guard into a wall', () => {
    const caster = fighter('C', [focusCard()], { pv: 30 });
    const h = fighter('H', [defenseCard('block', { dice: one(), rollBonus: 9 })], { pv: 30 });
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 15 })], { pv: 30 });
    const e = new CombatEngine([caster, h], [a], { registry: registry() });
    h.setStatus('mur', 1, -1, { caster }, WALL);
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0 }, { team: 0, idx: 1, actionIdx: 0, targets: [{ team: 0, idx: 1 }] }, { team: 1, idx: 0, actionIdx: 0, targets: [{ team: 0, idx: 1 }] }]);
    // 16 against the guard 10 + the wall 10.
    expect(h.currentPV).toBe(30);
  });

  it('alone, is rolled by its caster (no level), and a breach lands on its holder', () => {
    broken.length = 0;
    const caster = fighter('C', [focusCard()], { pv: 30, level: 2 });
    const h = fighter('H', [focusCard()], { pv: 30 });
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 15 })], { pv: 30 });
    const e = new CombatEngine([caster, h], [a], { registry: registry() });
    h.setStatus('mur', 1, -1, { caster }, WALL);
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0 }, { team: 0, idx: 1, actionIdx: 0 }, { team: 1, idx: 0, actionIdx: 0, targets: [{ team: 0, idx: 1 }] }]);
    // 16 against 1 + 9 = 10 (the caster's level 2 adds nothing): a breach of 6, on H, the wall told first.
    expect(h.currentPV).toBe(24);
    expect(caster.currentPV).toBe(30);
    expect(broken).toEqual(['H']);
  });
});

describe('a roll that is not a blow (contestRoll)', () => {
  it('adds the roll bonus, the skill\'s bonuses and fatigue — no level', () => {
    const c = fighter('C', [focusCard()], { level: 2, fatigue: 1 });
    const e = new CombatEngine([c], [fighter('X', [focusCard()])], { registry: registry() });
    expect(e.contestRoll(c, one(), { kind: 'attack', skillId: TEST_SKILL, rollBonus: 3 }))
      .toEqual({ roll: 1, bonus: 3 - 1, total: 3 });
  });
});

describe('every PV loss says how it arrived', () => {
  const round = (e: CombatEngine) => playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }]);
  it('a blow on a body with no guard is open', () => {
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 9 })], { pv: 100 });
    const d = fighter('D', [focusCard('wait')], { pv: 100 });
    const e = new CombatEngine([a], [d], { registry: registry() });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0 }]);
    expect(e.pvLosses.map(l => [l.target.name, l.via])).toEqual([['D', 'open']]);
  });
  it('a blow that breaks a guard is guarded', () => {
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 19 })], { pv: 100 });
    const d = fighter('D', [defenseCard('parry', { dice: one(), rollBonus: 9 })], { pv: 100 });
    const e = new CombatEngine([a], [d], { registry: registry() });
    round(e);
    expect(e.pvLosses.map(l => [l.target.name, l.via])).toEqual([['D', 'guarded']]);
  });
  it('an effect that takes PV with no roll is uncontested', () => {
    const r = registry(ctx => { ctx.engine.applyPvLoss(ctx.targets[0], 5, ctx.source); });
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 9, effects: [{ type: 'strike_again' }] })], { pv: 100 });
    const d = fighter('D', [focusCard('wait')], { pv: 100 });
    const e = new CombatEngine([a], [d], { registry: r });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0 }]);
    // The blow lands on an open body; its effect then takes 5 with no roll.
    expect(e.pvLosses.map(l => [l.lost, l.via])).toEqual([[10, 'open'], [5, 'uncontested']]);
  });
  it('a loss keeps the whole blow, above the PV the body had left', () => {
    const a = fighter('A', [attackCard('hit', { dice: one(), rollBonus: 9 })], { pv: 100 });
    const d = fighter('D', [focusCard('wait')], { pv: 4 });
    const e = new CombatEngine([a], [d], { registry: registry() });
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [{ team: 1, idx: 0 }] }, { team: 1, idx: 0, actionIdx: 0 }]);
    expect(e.pvLosses.map(l => [l.lost, l.dealt])).toEqual([[4, 10]]);
  });
});

describe('a defense blocks one attack card', () => {
  const hit = (total: number) => attackCard('hit', { dice: one(), rollBonus: total - 1 });
  const parry = (total: number, dice: DiceRoll = one()) => defenseCard('parry', { dice, rollBonus: total - 1 });
  const at = (team: number, idx: number) => ({ team, idx });
  /** Two attackers on team 0, each aiming at the first body of team 1. */
  const twoOnOne = (defenders: Parameters<typeof playRound>[1]) => [
    { team: 0, idx: 0, actionIdx: 0, targets: [at(1, 0)] }, { team: 0, idx: 1, actionIdx: 0, targets: [at(1, 0)] }, ...defenders,
  ];

  it('two blows of 5 on a guard of 7: the card it blocks is held, the other lands whole', () => {
    const d = fighter('D', [parry(7)], { pv: 100 });
    const e = new CombatEngine([fighter('A', [hit(5)]), fighter('B', [hit(5)])], [d], { registry: registry() });
    playRound(e, twoOnOne([{ team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }]));
    expect(d.currentPV).toBe(100 - 5);
  });

  it('the defender chooses which card it blocks, once the attacks have aimed', () => {
    const d = fighter('D', [parry(7)], { pv: 100 });
    const a = fighter('A', [hit(4)]);
    const b = fighter('B', [hit(6)]);
    const seen: string[] = [];
    const e = new CombatEngine([a, b], [d], {
      registry: registry(),
      blockChooser: (_e, _d, _def, body, options) => {
        seen.push(...options.map(o => `${o.actor.name}→${body.name}`));
        return options.findIndex(o => o.actor === b);
      },
    });
    playRound(e, twoOnOne([{ team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }]));
    expect(seen).toEqual(['A→D', 'B→D']);
    // B's 6 is held; A's 4 lands whole.
    expect(d.currentPV).toBe(100 - 4);
  });

  it('a defense rolls once for the round', () => {
    const guardDice = new CountingDice(1, 1);
    const d = fighter('D', [parry(7, guardDice)], { pv: 100 });
    const e = new CombatEngine([fighter('A', [hit(5)]), fighter('B', [hit(5)])], [d], { registry: registry() });
    playRound(e, twoOnOne([{ team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }]));
    expect(guardDice.calls).toBe(1);
  });

  it('defenses blocking the same card add up; a card none blocks lands whole', () => {
    const d = fighter('D', [parry(3)], { pv: 100 });
    const g = fighter('G', [parry(4)], { pv: 100 });
    const e = new CombatEngine([fighter('A', [hit(6)]), fighter('B', [hit(6)])], [d, g], { registry: registry() });
    // Both guard D and block A's card: a wall of 7 holds it. B's 6 lands on D.
    playRound(e, twoOnOne([{ team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }, { team: 1, idx: 1, actionIdx: 0, targets: [at(1, 0)] }]));
    expect([d.currentPV, g.currentPV]).toEqual([100 - 6, 100]);
  });

  it('an area attack meets every defense on a body, whatever card each blocks', () => {
    const d = fighter('D', [parry(3)], { pv: 100 });
    const g = fighter('G', [parry(4)], { pv: 100 });
    const sweep = attackCard('sweep', { dice: one(), rollBonus: 8, targetCount: 99 });
    const e = new CombatEngine([fighter('A', [hit(5)]), fighter('B', [sweep])], [d, g], { registry: registry() });
    playRound(e, [
      { team: 0, idx: 0, actionIdx: 0, targets: [at(1, 0)] }, { team: 0, idx: 1, actionIdx: 0 },
      { team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }, { team: 1, idx: 1, actionIdx: 0, targets: [at(1, 0)] },
    ]);
    // Both guard D and block A's 5: held by 7. The sweep's 9 meets the same 7
    // on D (2, shared 1 and 1) and nothing on G, who guards D (9).
    expect([d.currentPV, g.currentPV]).toEqual([100 - 1, 100 - 1 - 9]);
  });

  it('a wall that breaks shares the damage among its members, the odd point to its weak link', () => {
    const d = fighter('D', [parry(3)], { pv: 100 });
    const g = fighter('G', [parry(4)], { pv: 100 });
    const e = new CombatEngine([fighter('A', [hit(12)])], [d, g], { registry: registry() });
    // 12 against a wall of 7: 5, shared 3 on the weak link and 2.
    playRound(e, [{ team: 0, idx: 0, actionIdx: 0, targets: [at(1, 0)] }, { team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }, { team: 1, idx: 1, actionIdx: 0, targets: [at(1, 0)] }]);
    expect([d.currentPV, g.currentPV]).toEqual([100 - 3, 100 - 2]);
  });

  it('a copy made between two blows carries which card the guard blocks', () => {
    const d = fighter('D', [parry(7)], { pv: 100 });
    const e = new CombatEngine([fighter('A', [hit(5)]), fighter('B', [hit(5)])], [d], { registry: registry() });
    e.prepareRound();
    e.planActions(twoOnOne([{ team: 1, idx: 0, actionIdx: 0, targets: [at(1, 0)] }]));
    e.resolveNextAction();   // the guard
    e.resolveNextAction();   // the first blow, held
    const copy = e.clone();
    while (copy.resolveNextAction().kind !== 'done');
    expect(copy.teams[1][0].currentPV).toBe(100 - 5);
  });
});
