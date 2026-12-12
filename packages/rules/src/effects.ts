import { DiceRoll } from './dice.js';
import { Character } from './character.js';
import { ActionDefinition, ActionEffect, ActionType, TargetRequirement } from './types.js';

/** One action that actually happened in this combat: who played what, at whom,
 *  in which round. Attacks record their FINAL target list (after redirects);
 *  defenses their chosen guard/block targets; interrupted focuses are NOT
 *  recorded (they never happened). Content queries it via EngineApi.history
 *  (flanking, ripostes-at-repeat-offenders, pattern-reading seers…). */
export interface ActionEvent {
  round: number;
  actor: Character;
  action: ActionDefinition;
  targets: Character[];
}

/**
 * An extra blow (a counter, a ram, a second strike…). It is contested like
 * any attack — the skill's level, roll bonuses, fatigue, the guard it uses up, walls and
 * standing walls, absorbing guards, the statuses and the defenders' cards —
 * but it is not a card play: no card's own effects run for it.
 */
export interface ExtraAttackOptions {
  /** The skill it is rolled with: its roll bonuses; who learns from a close loss. */
  skillId?: string;
  rollBonus?: number;
  /** The dice already rolled (one roll shared by several blows); every term
   *  is still added. */
  roll?: number;
  ignoreArmor?: boolean;
  /** Nobody can defend it: the target's guards and walls are passed over
   *  (unless a status on the target vetoes the bypass, as for any feint). */
  ignoreDefense?: boolean;
  /** Whatever defends it adds its total to the blow instead of taking it
   *  away: the blow always gets through, and a raised guard only feeds it
   *  (a wall adds its sum). No contest, so nobody learns. */
  defenseAdds?: boolean;
  /** Every defense covering the target rolls again until it has rolled this
   *  many times, and meets this blow with the worst. */
  minDefenseRolls?: number;
  /** The played card this blow is part of — a blade of it, its second blow,
   *  its strike thrown at whoever defended. A defense meets the blow as that
   *  card (rules.md). Without it the blow comes from no card, and no defense
   *  meets it: a counter, a returned blow, a status's strike. */
  ofCard?: ActionDefinition;
  label?: string;
}

/** How an extra attack went: whether it got through (`hit`) and the PV the
 *  recipient lost (`damage`, after armour — a "wound" when above zero). An
 *  attack that never happened (dead or unreachable target) is a miss for 0. */
export interface ExtraAttackResult {
  hit: boolean;
  damage: number;
  /** Who took the blow when it got through: the target, or the guard that
   *  stood in for it. */
  recipient?: Character;
}

/**
 * The slice of the combat engine that effect handlers are allowed to touch.
 * Implemented by CombatEngine and passed to handlers via EffectContext so that
 * content (the skills package) never imports the engine internals directly.
 */
export interface EngineApi {
  /** Current round number (1-based). */
  readonly round: number;

  /** Everything that has happened so far, in resolution order (see ActionEvent). */
  readonly history: ReadonlyArray<ActionEvent>;

  /** Append a line to the combat log. `kind` drives colour/category in the UI. */
  log(kind: string, message: string, team?: number): void;

  /** Team index (0 or 1) the character belongs to. */
  teamOf(c: Character): number;
  /** Living members of a team. */
  livingTeam(team: number): Character[];
  /** Living allies of `c` (excludes self unless includeSelf). */
  alliesOf(c: Character, includeSelf?: boolean): Character[];
  /** EVERY combatant ever fielded on `c`'s side, dead or alive (participation
   *  caps, memorials). Includes mid-combat additions. */
  rosterOf(c: Character): Character[];
  /** Living enemies of `c`. */
  enemiesOf(c: Character): Character[];

  /**
   * Subtract `amount` PV from `target` (already post-armour). Returns true if the
   * target died. Records the hit for focus-interruption / stats bookkeeping.
   */
  applyPvLoss(target: Character, amount: number, source?: Character): boolean;
  /** Restore up to `amount` PV (capped at maxPV). Can revive a downed ally. */
  heal(target: Character, amount: number): void;

  /**
   * Perform an extra attack outside the normal turn order (action surge, summons,
   * counter-attacks) with the given attack dice. Resolves against the target's
   * active defense if any; the damage is the margin (minus armour). A blocked
   * source is NOT re-forced here — the scripted target stands. Returns how it
   * went, so a chain of blows can stop at the first that does not wound.
   */
  /** `dice` as a number: a total rolled elsewhere (a blow thrown back),
   *  contested as it is — no dice, no terms added. */
  performExtraAttack(source: Character, target: Character, dice: DiceRoll | number, opts?: ExtraAttackOptions): ExtraAttackResult;
  /** An extra attack on several targets with ONE roll of `dice` (an area
   *  blow outside the turn order): every target defends against that same
   *  roll separately, as an area attack's targets do. One result per target,
   *  in order. */
  performAreaAttack(source: Character, targets: readonly Character[], dice: DiceRoll, opts?: ExtraAttackOptions): ExtraAttackResult[];

  /** Add a freshly created combatant to a team mid-combat (summons). */
  addCombatant(team: number, c: Character): void;

  /** Roll one die (1..sides) — generic chance checks for content. */
  rollDie(sides: number): number;
  /** Roll contest dice for `c`, honouring any status-imposed roll mode
   *  (advantage/disadvantage roll the whole pool twice, keep best/worst;
   *  disadvantage wins conflicts). `dice` undefined rolls 0. Pass the contest
   *  kind ('attack'/'defense'/'save') so kind-scoped stances apply; omit for
   *  uncontexted rolls. Route content-side contests (saves, heals) through
   *  this. */
  rollDiceFor(c: Character, dice: DiceRoll | undefined, kind?: import('./status.js').ContestKind): number;
  /** A roll that is not a blow (a filter, a save, a self-inflicted hit),
   *  made the way every roll is: the dice (roll mode honoured), the card's
   *  `rollBonus`, the skill's roll bonuses and fatigue, and its level. */
  contestRoll(c: Character, dice: DiceRoll | undefined, opts: { kind: import('./status.js').ContestKind; skillId?: string; rollBonus?: number }): { roll: number; bonus: number; total: number };
  /** Cancel a still-pending (not yet resolved) action by `target` this round.
   *  Returns true if an action was cancelled (i.e. it hadn't resolved yet). */
  cancelPendingAction(target: Character): boolean;
  /** Run the holder's modifyContestTotal status hooks over a contested dice
   *  total, seeing the opposing total. Content-side contests (saves) should
   *  route their totals through this so clutch statuses can fire there too. */
  adjustContestTotal(holder: Character, own: number, opposing: number, kind: import('./status.js').ContestKind): number;
  /** Let `actor`'s seat pick `count` of `pool` for an effect that says "an
   *  enemy you choose": the same target policy that aims the seat's cards
   *  (the AI's, or the engine's deterministic fallback — pool order). */
  chooseTargets(actor: Character, def: ActionDefinition, pool: Character[], count: number): Character[];
  /** Move `target`'s still-pending action to the very end of this round's
   *  queue (it acts last). Returns false when it has already acted. */
  delayPendingAction(target: Character): boolean;
  /** The counterpart of `delayPendingAction`: `target`'s still-pending action
   *  resolves NEXT, right after the action now resolving, and joins that
   *  action's tier (simultaneous with it). Returns false when it has
   *  already acted or was cancelled. */
  advancePendingAction(target: Character): boolean;
  /** This round's revealed plan — what everyone at the table sees once the
   *  cards are flipped: who plays what, and whether it has resolved yet. */
  plannedThisRound(): ReadonlyArray<{ actor: Character; action: ActionDefinition; resolved: boolean; cancelled: boolean }>;
}

/** Mutable bundle gathered before an attack resolves; effects tweak it in place. */
export interface AttackModifiers {
  /** Added to the attacker's dice total. */
  rollBonus: number;
  /** Skip the target's passive armour entirely. */
  ignoreArmor: boolean;
  /** Treat the target as undefended — ignore any active guard (feints). */
  ignoreDefense: boolean;
  /** Subtracted from whatever defense total contests this attack — a guard, a
   *  standing wall, or the SUM of a joint wall (clamped at 0). Unlike
   *  `rollBonus` it does nothing to an undefended target: it weakens a
   *  defense rather than strengthening the blow (gang-ups, off-balance). */
  defensePenalty: number;
  /** Skip this target entirely — no roll, no damage (e.g. an attack that only
   *  strikes marked targets passes over everyone else). */
  skip: boolean;
  /** Only the target's OWN defense counts: its allies' guards are passed over
   *  (a blow that comes over the line). Blocks still force the attacker. */
  ignoreAllyGuards: boolean;
  /** Flat extra PV damage on a hit, added AFTER armour (not part of the
   *  contest total). */
  bonusDamage: number;
  /** Multiplies the margin damage on this target before armour: 1 is as
   *  rolled, 0 a blow that decides whom it beats and hurts nobody. Combines
   *  with a status's `damageMult`. */
  damageMult: number;
  /** Extra dice rolled (once, flat) into the ATTACK TOTAL — they raise both
   *  the hit chance and the margin damage. */
  extraDamageDice: DiceRoll[];
}

export function newAttackModifiers(): AttackModifiers {
  return { rollBonus: 0, ignoreArmor: false, ignoreDefense: false, ignoreAllyGuards: false, defensePenalty: 0, skip: false, bonusDamage: 0, damageMult: 1, extraDamageDice: [] };
}

/** Context handed to an effect handler hook. Fields are populated per-hook. */
export interface EffectContext {
  engine: EngineApi;
  /** The character performing the action carrying this effect. */
  source: Character;
  action: ActionDefinition;
  /** This effect's params (from the ActionEffect). */
  params: Record<string, unknown>;
  /** Targets selected for the action (attack target, defended ally, etc.). */
  targets: Character[];
  /** Single relevant opponent for onAttackHit/onAttackMiss/onDefend. */
  target?: Character;
  /** Whether the triggering attack hit. */
  hit?: boolean;
  /** Post-armour PV damage the triggering attack dealt. */
  damageDealt?: number;
  /** Attacker-perspective margin (attack total − defense total; equals the
   *  full attack total when undefended). In `onDefend` it is the blocked
   *  attack's, so ≤ 0: how far the defense out-rolled it. */
  margin?: number;
  /** The attack total as finally contested (after clutch adjustments) — set
   *  for onAttackHit, onAttackMiss and onDefend. The whole blow, where
   *  `margin` is only what it won or lost by. */
  attackTotal?: number;
  /** Mutable attack modifiers, present only during the modifyAttack hook. */
  attackMods?: AttackModifiers;
}

/** Lightweight view passed to an effect's AI weight hint (no combat mutation). */
export interface AIContext {
  registry: EffectRegistry;
  round: number;
  actor: Character;
  /** Living allies, excluding self. */
  allies: Character[];
  /** Living enemies. */
  enemies: Character[];
  action: ActionDefinition;
  params: Record<string, unknown>;
  /** This round's queue as revealed to everyone. EMPTY while the cards are
   *  being chosen — the table chooses simultaneously — and filled from the
   *  reveal on (resolution-time targeting, `aiTargetPriority`). */
  plan: readonly import('./policy.js').PendingSummary[];
}

/**
 * Behaviour for one effect `type`. Every hook is optional; the engine calls the
 * ones relevant to the action kind and resolution phase.
 */
export interface EffectHandler {
  /** Focus/defense action body, run when the action resolves in round order. */
  onResolve?(ctx: EffectContext): void;
  /** Adjust an in-flight attack before it is rolled (piercing, smite, pack…). */
  modifyAttack?(ctx: EffectContext): void;
  /** Attack rider after the attack lands. */
  onAttackHit?(ctx: EffectContext): void;
  /** Attack rider after the attack misses. */
  onAttackMiss?(ctx: EffectContext): void;
  /** A defense action successfully blocked an incoming attack (counter/retaliate). */
  onDefend?(ctx: EffectContext): void;
  /** A defense action failed to block — the defender takes damage. */
  onBlockFail?(ctx: EffectContext): void;
  /** Coordinated end-of-round step for actions played this round (see
   *  StatusBehavior.onRoundEnd for hooks that run regardless of the action). */
  postRound?(ctx: EffectContext): void;
  /** Targeting requirement for an action carrying this effect. */
  getTargetRequirement?(params: Record<string, unknown>): TargetRequirement;
  /** Additive contribution to the AI's weight for selecting this action. */
  aiWeight?(ctx: AIContext): number;
  /** A hint like `aiWeight`: how much the AI would rather aim this card at
   *  `candidate` (higher first). Without one, a card aimed at an ally goes to
   *  the lowest PV fraction — wrong for a card whose worth depends on
   *  something else about the ally (the size of its last wound, say). */
  aiTargetPriority?(ctx: AIContext, candidate: Character): number;
  /** A hint: the card fells its own player once it resolves (a sacrifice), so
   *  a blow aimed at that player this round is wasted. */
  aiFellsItsPlayer?(): boolean;
  /** Run once per combatant at the start of combat (initialise resources/pools). */
  onCombatStart?(ctx: EffectContext): void;
  /** Availability gate: return false to make the action unplayable this round
   *  (e.g. an exhausted resource). Lightweight — no engine mutation. */
  canPlay?(actor: Character, params: Record<string, unknown>): boolean;
  /** Run once when the action actually goes off, before it resolves (spend
   *  resources). Not called for an interrupted focus. */
  onPlay?(ctx: EffectContext): void;
  /** Resolve the action AS another type, decided when it resolves (a card
   *  that is a strike or a block, as the moment demands). Return nothing to
   *  keep its printed type. The targets are the ones already chosen: an
   *  attack's enemy becomes the enemy a defense blocks. */
  resolveAs?(ctx: EffectContext): ActionType | void;
  /** The type the card plays as, decided AT THE REVEAL once every card has
   *  aimed (`ctx.targets` are its own aims): it takes that type's place in the
   *  round's order and resolves as it. Nothing: its printed type. */
  revealAs?(ctx: EffectContext): ActionType | void;
  /** Run when the round's cards are revealed, before anything resolves (a
   *  leap that takes its maker out of reach from the very start of the round). */
  onReveal?(ctx: EffectContext): void;
  /** The action picks its targets when the cards are revealed, not when it
   *  resolves: before anything resolves, an AI seat aims it and a human seat
   *  is prompted (a blow whose aim matters from the very start of the round). */
  aimsAtReveal?(params: Record<string, unknown>): boolean;
  /** Run once an `aimsAtReveal` action has its targets, before anything
   *  resolves (`ctx.targets` holds them). */
  onAimed?(ctx: EffectContext): void;
  /** The dice of this attack were already rolled (at the reveal, say): return
   *  that roll and the first pass uses it instead of rolling. Bonuses are
   *  added as usual. Return nothing to roll normally. */
  presetAttackRoll?(ctx: EffectContext): number | void;
  /** Run once an attack action has resolved against ALL its targets (every
   *  pass included), with `ctx.targets` the final list — the moment for what
   *  the card does after the blow, whatever it did to each target. Not run
   *  for an attack that never happened. */
  onAttackResolved?(ctx: EffectContext): void;
  /** The card's player picks one of these when the cards are revealed (a
   *  height, a stance), before anything resolves. A human seat is prompted
   *  (StepResult 'choice'); every other seat takes `aiRevealOption`. */
  revealOptions?(params: Record<string, unknown>): readonly string[];
  /** The pick (an index into `revealOptions`) for a seat nobody asks — an AI
   *  seat, or a prompt answered with nothing. The card's own heuristic, a
   *  hint like `aiWeight`; without one the first option is taken. */
  aiRevealOption?(ctx: EffectContext, options: readonly string[]): number;
  /** Run once the reveal option is chosen (`option` indexes `revealOptions`),
   *  before anything resolves. `ctx.targets` holds the card's targets if it
   *  already has them. */
  onRevealOption?(ctx: EffectContext, option: number): void;
}

/** An effect of a card, with its registered handler. */
export interface HookedEffect {
  eff: ActionEffect;
  handler: EffectHandler;
}

const NO_HOOKED_EFFECTS: readonly HookedEffect[] = [];

const HANDLER_HOOKS = [
  'onResolve', 'modifyAttack', 'onAttackHit', 'onAttackMiss', 'onDefend', 'onBlockFail', 'postRound',
  'getTargetRequirement', 'aiWeight', 'aiTargetPriority', 'aiFellsItsPlayer', 'onCombatStart', 'canPlay', 'onPlay', 'resolveAs',
  'onReveal', 'aimsAtReveal', 'onAimed', 'revealAs', 'presetAttackRoll', 'onAttackResolved', 'revealOptions',
  'aiRevealOption', 'onRevealOption',
] as const satisfies readonly (keyof EffectHandler)[];
// Fails to compile when EffectHandler grows a hook the list above lacks.
const everyHookListed: Exclude<keyof EffectHandler, typeof HANDLER_HOOKS[number]> extends never ? true : never = true;
void everyHookListed;

type HookTable = Record<keyof EffectHandler, readonly HookedEffect[]>;

/** Registry mapping effect type keys to their handlers. (Status behaviours
 *  need no registry — they are attached to the status instance by whoever
 *  sets it; see StatusBehavior.) */
export class EffectRegistry {
  private handlers = new Map<string, EffectHandler>();
  /** `effectsWith`'s answers, per card effect list, for every hook at once.
   *  Every dispatch walks a card's effects for one hook, and almost none
   *  implement it: the walk is made once per card instead of once per
   *  dispatch. A register or unregister starts it over. */
  private hooked = new WeakMap<readonly ActionEffect[], HookTable>();

  register(effectType: string, handler: EffectHandler): void {
    if (this.handlers.has(effectType)) {
      throw new Error(`Effect handler already registered: ${effectType}`);
    }
    this.handlers.set(effectType, handler);
    this.hooked = new WeakMap();
  }

  /**
   * Remove a handler again.
   *
   * For CONTROL KITS (playtest/src/control-kits.ts): synthetic content whose
   * verdict is known by construction, registered for one test and removed
   * after. A control kit that leaked its handlers into the shared registry
   * would make the next `register` of the same type throw, and the failure
   * would land in whichever test happened to run next.
   *
   * Not for production content, which is registered once at setup and stays.
   */
  unregister(effectType: string): void {
    this.handlers.delete(effectType);
    this.hooked = new WeakMap();
  }

  /** The effects in `effects` whose handler implements `hook`, in order, each
   *  with that handler: exactly what a walk calling `hook` where present
   *  would visit. */
  effectsWith(effects: readonly ActionEffect[], hook: keyof EffectHandler): readonly HookedEffect[] {
    if (effects.length === 0) return NO_HOOKED_EFFECTS;
    let table = this.hooked.get(effects);
    if (!table) {
      // Every hook in one fixed order, so every table shares one shape.
      table = Object.fromEntries(HANDLER_HOOKS.map(h => [h, this.walk(effects, h)])) as HookTable;
      this.hooked.set(effects, table);
    }
    return table[hook];
  }

  private walk(effects: readonly ActionEffect[], hook: keyof EffectHandler): readonly HookedEffect[] {
    const list: HookedEffect[] = [];
    for (const eff of effects) {
      const handler = this.handlers.get(eff.type);
      if (handler?.[hook]) list.push({ eff, handler });
    }
    return list.length ? list : NO_HOOKED_EFFECTS;
  }

  getHandler(effectType: string): EffectHandler | undefined {
    return this.handlers.get(effectType);
  }

  has(effectType: string): boolean {
    return this.handlers.has(effectType);
  }
}
