/**
 * ONE FIGHT, PLAYED AND LOGGED: who won, how long it ran, and for each card
 * how often it was played and how often it felled a fresh hero that had NO
 * ANSWER (intentions.md, interactivity; the owner, 2026-11-28: "its a
 * requirement. had an answer looks right").
 *
 * A fresh hero felled in one play had no answer when the card was FAST (it
 * resolves before every normal defense and attack), when it went THROUGH ITS
 * OWN GUARD (it read the attack right and still went from full to nothing),
 * or when the damage was UNCONTESTED (no roll against a guard). A slow attack
 * on a body with no guard up, a slow Focus (hitting its caster first
 * interrupts it) and a counter all had an answer; so had a knockout a slow
 * Focus set up (the owner, 2026-11-06): the hero would have stood without
 * its buff, so the read that cancels the Focus was the answer.
 */
import { ActionType, CombatEngine, ROUND_CAP, type ActionDefinition, type Character, type CombatEngineOptions, type CombatModifier, type PvLoss, type PvLossVia, type StatusEntry } from '@pimpampum/rules';
import { theRegistry } from './gameset.js';

export interface FightLog {
  /** The winning team, or null for a mutual wipe. */
  winner: number | null;
  rounds: number;
  /** The fight hit the round cap without ending. */
  capped: boolean;
  /** Card id → [times played, fresh heroes it felled that had no answer]. */
  cards: Record<string, [number, number]>;
}

/** Who plays, and what each round tells them as it goes. */
export interface FightPlay {
  policy: Pick<CombatEngineOptions, 'actionChooser' | 'targetChooser' | 'blockChooser'>;
  /** Called once a round's cards are planned, and once the round is over. */
  planned?(e: CombatEngine): void;
  ended?(e: CombatEngine): void;
}

type Unanswered = 'fast' | 'guard' | 'uncontested';

function unanswered(def: ActionDefinition, vias: readonly PvLossVia[]): Unanswered | null {
  if (def.fast) return 'fast';
  if (def.actionType !== ActionType.Atac) return null;
  // Struck on an open body: guarding was the answer.
  if (vias.includes('open')) return null;
  if (vias.includes('guarded')) return 'guard';
  return vias.length ? 'uncontested' : null;
}

/** The card (and its side) that set a modifier or a status, where a step of the fight set it. */
type SetterOf = WeakMap<object, { def: ActionDefinition; team: number }>;
/** A bonus a blow rode: who set it, and its size on the blow (Infinity: an effect that gives no size to read, counted as needed). */
interface Buff { by?: { def: ActionDefinition; team: number }; size: number }

const OFFENSIVE = ['attackRollOfHolder', 'modifyOutgoingDamage', 'onAttackAction', 'attackRepeats', 'rollMode'] as const;

/** What strengthened `def`'s blow on `victim`, as things stood before it resolved. */
function buffsRidden(
  attacker: Character, victim: Character, def: ActionDefinition, mods: ReadonlySet<CombatModifier>,
  attackerEntries: ReadonlyMap<string, StatusEntry>, victimEntries: ReadonlyMap<string, StatusEntry>, setterOf: SetterOf,
): Buff[] {
  const out: Buff[] = [];
  for (const m of mods) {
    if (typeof m.duration === 'object' && m.duration.pending) continue;
    if (m.stat !== 'skill' && m.stat !== 'attack' && m.stat !== def.skillId) continue;
    const size = m.dice ? m.dice.average() : m.value;
    if (size > 0) out.push({ by: setterOf.get(m), size });
  }
  for (const [key, entry] of attackerEntries) {
    const b = entry.behavior as Record<string, unknown> | undefined;
    if (!b) continue;
    const size = entry.behavior?.attackRollOfHolder?.({ holder: attacker, key, entry });
    if (size !== undefined) { if (size > 0) out.push({ by: setterOf.get(entry), size }); } else if (OFFENSIVE.some(h => b[h] !== undefined)) out.push({ by: setterOf.get(entry), size: Infinity });
  }
  for (const [key, entry] of victimEntries) {
    const b = entry.behavior;
    if (!b) continue;
    const ref = { holder: victim, key, entry };
    const size = (b.attackRollAgainstHolder?.(ref) ?? 0) + (b.defensePenaltyAgainst?.(ref, attacker) ?? 0);
    if (size > 0) out.push({ by: setterOf.get(entry), size });
    else if (b.preventsGuard?.(ref) || b.excludesAllyGuards?.(ref, attacker)) out.push({ by: setterOf.get(entry), size: Infinity });
  }
  return out;
}

/** Would a body felled from full by `losses` have stood without `buffs`? */
function stoodWithout(buffs: readonly Buff[], losses: readonly PvLoss[], maxPV: number): boolean {
  const bonus = buffs.reduce((t, b) => t + b.size, 0);
  if (!Number.isFinite(bonus)) return true;
  return losses.reduce((t, l) => t + (l.via === 'uncontested' ? l.dealt : Math.max(0, l.dealt - bonus)), 0) < maxPV;
}

/** Play one fight out, step by step, and log it. */
export function playFight(teams: [Character[], Character[]], play: FightPlay): FightLog {
  const e = new CombatEngine(teams[0], teams[1], { registry: theRegistry(), maxRounds: ROUND_CAP, ...play.policy });
  const everyone = e.teams.flat();
  const setterOf: SetterOf = new WeakMap();
  const cards: FightLog['cards'] = {};
  while (!e.isOver() && e.round < e.maxRounds) {
    e.prepareRound();
    e.planActions([]);
    play.planned?.(e);
    for (;;) {
      const before = new Map(everyone.map(c => [c, c.currentPV]));
      const entriesBefore = new Map(everyone.map(c => [c, new Map(c.statuses)]));
      const modsBefore = new Map(everyone.map(c => [c, new Set(c.modifiers)]));
      const lossesBefore = e.pvLosses.length;
      const step = e.resolveNextAction();
      if (step.kind === 'done') break;
      if (step.kind === 'target') { e.setResolveTarget([]); continue; }
      if (step.kind === 'choice') { e.setResolveChoice(); continue; }
      const actor = e.teams[step.action.actorTeam]?.[step.action.actorIdx];
      const def = actor?.actions.find(x => x.def.id === step.action.actionId)?.def;
      if (!actor || !def) continue;
      const tally = (cards[def.id] ??= [0, 0]);
      tally[0]++;
      if (step.action.cancelled) continue;
      const losses = e.pvLosses.slice(lossesBefore);
      for (const c of everyone) {
        if (c.team === actor.team || (before.get(c) ?? 0) < c.maxPV || c.currentPV > 0) continue;
        const onIt = losses.filter(l => l.target === c);
        const rode = buffsRidden(actor, c, def, modsBefore.get(actor) ?? new Set(), entriesBefore.get(actor) ?? new Map(), entriesBefore.get(c) ?? new Map(), setterOf);
        const setUp = rode.filter(b => b.by?.team === actor.team && b.by.def.actionType === ActionType.Focus && !b.by.def.fast);
        if (setUp.length && stoodWithout(setUp, onIt, c.maxPV)) continue;
        if (unanswered(def, onIt.map(l => l.via))) tally[1]++;
      }
      for (const c of everyone) {
        for (const m of c.modifiers) if (!modsBefore.get(c)!.has(m)) setterOf.set(m, { def, team: actor.team });
        for (const [k, entry] of c.statuses) if (entriesBefore.get(c)!.get(k) !== entry) setterOf.set(entry, { def, team: actor.team });
      }
    }
    e.finishRound();
    play.ended?.(e);
  }
  return { winner: e.winner(), rounds: e.round, capped: !e.isOver(), cards };
}
