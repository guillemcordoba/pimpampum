/**
 * THE PLAYERS OF THE POOL — strategies that are COMPLETE policies: which card
 * type, which card, which target. Nobody borrows the search unless it IS the
 * search (the owner, 2026-11-28: "the ai vs spam is a wrong dicotomy. both
 * are just strategies in the strategy pool"; and of the old pool's plans,
 * whose cards the search chose: "the ai search is shared?? shouldnt be").
 *
 * A player's TIER is computed from what its rule reads, never declared, and
 * so is the set of card types it may play. Neither can be read off results:
 * results depend on the rules being judged (the owner, that day: "in the
 * space of possible rules, lots of them give you games where the best play
 * is dumb. and thats not fun. how do we test that?").
 *
 *   tier 0  reads nothing: a fixed type per seat, a script by round, fixed odds
 *   tier 1  reads its own side: its PV, its allies' PV
 *   tier 2  reads the table: the enemies' PV
 *   tier 3  reads what the opponent played (last round; this round where a
 *           control rule reveals it)
 *   tier 4  simulates ahead: the production search, whole or held to part of
 *           the hand
 */
import { ActionType, availableActionIndices, random, type ActionDefinition, type Character, type CombatEngine } from '@pimpampum/rules';
import { DEFAULT_LOOKAHEAD, lookaheadChooser, selectAction } from '@pimpampum/ai';

/** A card type, by its letter: Attack, Defense, Focus. */
export type Kind = 'A' | 'D' | 'F';
/** Picks the card `actor` plays: an index into its hand, or null for none. */
export type Chooser = (engine: CombatEngine, actor: Character) => number | null;

const TYPE: Record<Kind, ActionType> = { A: ActionType.Atac, D: ActionType.Defensa, F: ActionType.Focus };
const kindOf = (t: ActionType): Kind => (t === ActionType.Atac ? 'A' : t === ActionType.Defensa ? 'D' : 'F');

/** When a step applies. Each condition names what it reads, and so its tier. */
export type Cond =
  | { round: number }       // tier 0: this round or earlier
  | { chance: number }      // tier 0: a coin
  | { own: number }         // tier 1: my PV is under this share
  | { ally: number }        // tier 1: an ally's PV is under this share
  | { foe: number }         // tier 2: an enemy's PV is under this share
  | { last: Kind }          // tier 3: an enemy played this type last round
  | { now: Kind };          // tier 3: an enemy plays this type this round (only where the rules reveal it)

export interface Step { if?: Cond; play: Kind }

export interface Rule {
  /** What each hero seat plays: the first step that applies. With more than two heroes, the odd seats play the second. */
  seats: [Step[], Step[]];
  /** Which card of the type: the biggest dice, the smallest, the newest unlocked, any. */
  card: 'big' | 'small' | 'newest' | 'random';
  /** Which enemy: the first seat, any, the one with least PV, the one with most. */
  target: 'first' | 'random' | 'lowest' | 'highest';
  /** Whom a card for an ally goes to: itself, another hero, the lowest, the one being aimed at. */
  guard: 'self' | 'other' | 'lowest' | 'aimed';
}

const condTier = (c?: Cond): number => (!c ? 0 : 'round' in c || 'chance' in c ? 0 : 'own' in c || 'ally' in c ? 1 : 'foe' in c ? 2 : 3);

/** A rule's tier: the most it reads, anywhere. */
export function tierOf(r: Rule): number {
  return Math.max(
    ...r.seats.flat().map(s => condTier(s.if)),
    r.target === 'lowest' || r.target === 'highest' ? 2 : 0,
    r.guard === 'lowest' ? 1 : r.guard === 'aimed' ? 3 : 0,
  );
}

/** The card types a rule may play, as sorted letters (`A`, `AD`, `ADF`). */
export const typesOf = (r: Rule): string => [...new Set(r.seats.flat().map(s => s.play))].sort().join('');

/** What the fight shows a rule of one side: `last` and `now` are the types the other side's heroes played, as letters. */
export interface Shown { last: (string | null)[]; now: (string | null)[] }

const share = (c: Character): number => c.currentPV / Math.max(1, c.maxPV);

function applies(c: Cond | undefined, engine: CombatEngine, actor: Character, shown: Shown): boolean {
  if (!c) return true;
  if ('round' in c) return engine.round <= c.round;
  if ('chance' in c) return random() < c.chance;
  if ('own' in c) return share(actor) < c.own;
  if ('ally' in c) return engine.teams[actor.team].some(a => a !== actor && a.isAlive() && share(a) < c.ally);
  if ('foe' in c) return engine.teams[1 - actor.team].some(f => f.isAlive() && share(f) < c.foe);
  if ('last' in c) return !!shown.last[1 - actor.team]?.includes(c.last);
  return !!shown.now[1 - actor.team]?.includes(c.now);
}

const mean = (def: ActionDefinition): number => (def.dice?.average() ?? 0) + (def.rollBonus ?? 0);

/** The card `rule` plays for `actor`: the type its seat's steps name (the next type along when it holds none), then the card of that type. */
export function ruleChooser(rule: Rule, shown: Shown): Chooser {
  return (engine, actor) => {
    const seat = Math.max(0, engine.teams[actor.team].indexOf(actor)) % 2;
    const want = (rule.seats[seat].find(s => applies(s.if, engine, actor, shown)) ?? { play: 'A' as Kind }).play;
    const legal = availableActionIndices(actor, engine.registry);
    if (!legal.length) return null;
    const own = legal.filter(i => !actor.actions[i].def.lastResort);
    for (const kind of [want, ...(['A', 'D', 'F'] as Kind[]).filter(k => k !== want)]) {
      const of = own.filter(i => actor.actions[i].def.actionType === TYPE[kind]);
      if (!of.length) continue;
      switch (rule.card) {
        case 'big': return of.reduce((b, i) => (mean(actor.actions[i].def) > mean(actor.actions[b].def) ? i : b));
        case 'small': return of.reduce((b, i) => (mean(actor.actions[i].def) < mean(actor.actions[b].def) ? i : b));
        case 'newest': return of.reduce((b, i) => (actor.actions[i].def.unlockLevel > actor.actions[b].def.unlockLevel ? i : b));
        case 'random': return of[Math.floor(random() * of.length)];
      }
    }
    return legal[0];
  };
}

export type Aim = (engine: CombatEngine, actor: Character, def: ActionDefinition, req: string, count: number, pool: Character[]) => Character[];

/** Whom `rule` aims a card at. */
export function ruleTargets(rule: Rule): Aim {
  return (engine, actor, _def, _req, count, pool) => {
    if (count >= pool.length || !pool.length) return [...pool];
    const foes = pool[0].team !== actor.team;
    let order = [...pool];
    if (foes) {
      if (rule.target === 'random') order = order.map(c => ({ c, k: random() })).sort((x, y) => x.k - y.k).map(x => x.c);
      if (rule.target === 'lowest') order.sort((x, y) => x.currentPV - y.currentPV);
      if (rule.target === 'highest') order.sort((x, y) => y.currentPV - x.currentPV);
    } else {
      const first = (pred: (c: Character) => boolean) => { const i = order.findIndex(pred); if (i > 0) order.unshift(...order.splice(i, 1)); };
      if (rule.guard === 'self') first(c => c === actor);
      if (rule.guard === 'other') first(c => c !== actor);
      if (rule.guard === 'lowest') order.sort((x, y) => share(x) - share(y));
      if (rule.guard === 'aimed') {
        // The ally most enemy attacks are aimed at, as the reveal shows them.
        const aimed = new Map<Character, number>();
        for (const p of engine.plannedThisRound()) if (p.actor.team !== actor.team && !p.cancelled && p.action.actionType === ActionType.Atac) for (const t of p.targets ?? []) aimed.set(t, (aimed.get(t) ?? 0) + 1);
        order.sort((x, y) => (aimed.get(y) ?? 0) - (aimed.get(x) ?? 0) || (x === actor ? -1 : y === actor ? 1 : 0));
      }
    }
    return order.slice(0, count);
  };
}

/** The types a side's bodies play this round, as letters (`AADF`), from what the engine has planned. */
export function kindsPlayed(engine: CombatEngine, team: number): string | null {
  const ks = engine.plannedThisRound().filter(p => p.actor.team === team).map(p => kindOf(p.action.actionType));
  return ks.length ? ks.join('') : null;
}

// --- a rule in words ---------------------------------------------------------------

const condWords = (c: Cond): string => ('round' in c ? `through round ${c.round}` : 'chance' in c ? `${Math.round(100 * c.chance)} times in 100`
  : 'own' in c ? `when under ${Math.round(100 * c.own)} in 100 of its PV` : 'ally' in c ? `when an ally is under ${Math.round(100 * c.ally)} in 100`
    : 'foe' in c ? `when an enemy is under ${Math.round(100 * c.foe)} in 100` : 'last' in c ? `after the enemy played ${c.last}` : `when the enemy plays ${c.now}`);
const stepsWords = (steps: Step[]): string => steps.map(s => (s.if ? `${s.play} ${condWords(s.if)}` : s.play)).join(', else ');

export function describeRule(r: Rule): string {
  const [a, b] = r.seats.map(stepsWords);
  const seats = a === b ? `all: ${a}` : `half: ${a} / half: ${b}`;
  const extras = [r.card !== 'big' ? `${r.card} card` : '', r.target !== 'first' ? `hits the ${r.target}` : '', r.guard !== 'self' ? `guards ${r.guard === 'other' ? 'another' : r.guard === 'aimed' ? 'whoever is aimed at' : 'the lowest'}` : ''].filter(Boolean);
  return `${seats}${extras.length ? ` (${extras.join(', ')})` : ''}`;
}

// --- the pool ------------------------------------------------------------------------

const fixed = (k: Kind): Step[] => [{ play: k }];
const rule = (s0: Step[], s1: Step[], over: Partial<Rule> = {}): Rule => ({ seats: [s0, s1], card: 'big', target: 'first', guard: 'self', ...over });
const both = (s: Step[], over: Partial<Rule> = {}): Rule => rule(s, s, over);

/**
 * The rules tried. Tiers 0 and 1 are meant to be close to everything simple
 * there is to try; the higher tiers are a sample (a search that falls short
 * there errs towards "dumb play is as good", the safe side). New ones are
 * added here by the night's discovery goal (`GOALS.md`, night goal 1).
 * `reveal`: for control games whose rules show one side's cards before the
 * other chooses; rules that read them are added.
 */
export function ruleRoster(reveal = false): Rule[] {
  const kinds: Kind[] = ['A', 'D', 'F'];
  const out: Rule[] = [];
  // Tier 0: every fixed type per seat, with the biggest and with the newest card.
  for (const x of kinds) for (const y of kinds) for (const card of ['big', 'newest'] as const) out.push(rule(fixed(x), fixed(y), { card }));
  out.push(both(fixed('A'), { card: 'small' }), both(fixed('A'), { card: 'random' }), both(fixed('A'), { target: 'random' }));
  // Scripts by round and fixed odds.
  for (const open of ['F', 'D'] as Kind[]) for (const rounds of [1, 2]) out.push(both([{ if: { round: rounds }, play: open }, { play: 'A' }]));
  out.push(rule([{ if: { round: 1 }, play: 'F' }, { play: 'A' }], fixed('A')), rule([{ if: { round: 1 }, play: 'F' }, { play: 'A' }], fixed('D')));
  for (const other of ['D', 'F'] as Kind[]) for (const chance of [0.5, 0.75]) out.push(both([{ if: { chance }, play: 'A' }, { play: other }]));
  out.push(both([{ if: { chance: 0.34 }, play: 'A' }, { if: { chance: 0.5 }, play: 'D' }, { play: 'F' }]));
  // Tier 1: its own side.
  for (const own of [0.35, 0.6]) out.push(both([{ if: { own }, play: 'D' }, { play: 'A' }]), both([{ if: { own }, play: 'F' }, { play: 'A' }]));
  out.push(both([{ if: { ally: 0.4 }, play: 'D' }, { play: 'A' }], { guard: 'lowest' }), both([{ if: { ally: 0.4 }, play: 'F' }, { play: 'A' }], { guard: 'lowest' }));
  out.push(both([{ if: { round: 1 }, play: 'F' }, { if: { own: 0.4 }, play: 'D' }, { play: 'A' }]), rule(fixed('A'), fixed('D'), { guard: 'lowest' }), rule(fixed('A'), fixed('D'), { guard: 'other' }));
  // Tier 2: the table.
  for (const target of ['lowest', 'highest'] as const) out.push(both(fixed('A'), { target }), rule(fixed('A'), fixed('D'), { target }), rule(fixed('A'), fixed('F'), { target }));
  out.push(both(fixed('A'), { target: 'lowest', card: 'newest' }));
  for (const foe of [0.4, 0.7]) out.push(both([{ if: { foe }, play: 'A' }, { if: { round: 2 }, play: 'F' }, { play: 'A' }], { target: 'lowest' }), both([{ if: { foe }, play: 'A' }, { play: 'D' }], { target: 'lowest' }));
  out.push(both([{ if: { foe: 0.4 }, play: 'A' }, { if: { own: 0.4 }, play: 'D' }, { play: 'A' }], { target: 'lowest', guard: 'lowest' }));
  // Tier 3: what the opponent played.
  const counter: Step[] = [{ if: { last: 'A' }, play: 'D' }, { if: { last: 'D' }, play: 'F' }, { if: { last: 'F' }, play: 'A' }, { play: 'A' }];
  out.push(both(counter, { target: 'lowest' }), rule(counter, fixed('A'), { target: 'lowest' }));
  out.push(both([{ if: { last: 'A' }, play: 'D' }, { play: 'A' }], { target: 'lowest' }), rule([{ if: { last: 'A' }, play: 'D' }, { play: 'A' }], fixed('A'), { target: 'lowest' }));
  out.push(both([{ if: { last: 'F' }, play: 'A' }, { play: 'D' }], { target: 'lowest' }), both([{ if: { last: 'D' }, play: 'F' }, { play: 'A' }], { target: 'lowest' }));
  out.push(rule(fixed('A'), fixed('D'), { guard: 'aimed', target: 'lowest' }), rule(fixed('A'), fixed('D'), { guard: 'aimed' }), rule(fixed('F'), fixed('D'), { guard: 'aimed' }));
  if (reveal) {
    const see: Step[] = [{ if: { now: 'A' }, play: 'D' }, { if: { now: 'D' }, play: 'F' }, { if: { now: 'F' }, play: 'A' }, { play: 'A' }];
    out.push(both(see), rule(see, fixed('A')), both([{ if: { now: 'A' }, play: 'D' }, { play: 'F' }]), both([{ if: { now: 'F' }, play: 'A' }, { play: 'D' }]));
    // The answer to what is shown, and each fixed pair of types when nothing is (the side that chooses first sees nothing).
    const answer: Step[] = see.slice(0, 3);
    for (const x of kinds) for (const y of kinds) out.push(rule([...answer, { play: x }], [...answer, { play: y }]));
  }
  return out;
}

/** The search, whole or held to part of the hand: the pool's tier-4 players. */
export type Search = 'whole' | 'twice' | 'one-step' | 'A' | 'AD' | 'AF';
const SEARCH_WORDS: Record<Search, string> = {
  whole: 'the search', twice: 'the search, twice the budget', 'one-step': 'the search\'s one-step scoring',
  A: 'the search, attacks only', AD: 'the search, attacks and defenses', AF: 'the search, attacks and Focus',
};

/** One member of the pool. `key` is how it travels between processes and names it in a fit. */
export interface Player {
  key: string;
  label: string;
  /** What it reads (0 to 4), and the card types it may play. */
  tier: number;
  types: string;
  rule?: Rule;
  search?: Search;
}

export function rulePlayer(r: Rule): Player {
  return { key: `rule:${JSON.stringify(r)}`, label: describeRule(r), tier: tierOf(r), types: typesOf(r), rule: r };
}

export function searchPlayer(s: Search): Player {
  return { key: `search:${s}`, label: SEARCH_WORDS[s], tier: 4, types: s === 'A' || s === 'AD' || s === 'AF' ? s : 'ADF', search: s };
}

/** A player from its key (a child process rebuilds it from the job it was sent). */
export function playerOf(key: string): Player {
  if (key.startsWith('rule:')) return rulePlayer(JSON.parse(key.slice(5)) as Rule);
  if (key.startsWith('search:')) return searchPlayer(key.slice(7) as Search);
  throw new Error(`simulator/players: no player '${key}'`);
}

/** The pool: every rule of the roster and the search family. */
export function players(reveal = false): Player[] {
  return [...ruleRoster(reveal).map(rulePlayer), ...(['whole', 'twice', 'one-step', 'A', 'AD', 'AF'] as Search[]).map(searchPlayer)];
}

/** How a search player chooses its cards. */
export function searchChooser(s: Search): Chooser {
  const only = (...types: ActionType[]) => lookaheadChooser({ ...DEFAULT_LOOKAHEAD, restrictTo: types });
  switch (s) {
    case 'whole': return lookaheadChooser(DEFAULT_LOOKAHEAD);
    // A rung above production: doubled samples and one more pass.
    case 'twice': return lookaheadChooser({ ...DEFAULT_LOOKAHEAD, samples: DEFAULT_LOOKAHEAD.samples * 2, passes: DEFAULT_LOOKAHEAD.passes + 1 });
    // What the search seeds from: the engine's card scoring alone, no lookahead.
    case 'one-step': return (engine, actor) => { const i = selectAction(engine, actor).actionIdx; return i >= 0 ? i : null; };
    case 'A': return only(ActionType.Atac);
    case 'AD': return only(ActionType.Atac, ActionType.Defensa);
    case 'AF': return only(ActionType.Atac, ActionType.Focus);
  }
}

/** Is every letter of `types` among `allowed`: may a player held to `allowed` be this one? */
export const within = (types: string, allowed: string): boolean => [...types].every(t => allowed.includes(t));
