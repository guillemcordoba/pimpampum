/**
 * THE CONTRACT A CONTENT SET IMPLEMENTS SO ITS FIGHTS CAN BE SIMULATED.
 *
 * The simulator and the balance measurement take their content as a
 * parameter: a set says how to build its heroes, which kits it has and what
 * each unlocks, and how to give its print to the cache. Neither ever imports
 * a set, so a second set (elements beside fantasy) gets the same instrument
 * rather than a copy of it.
 *
 * This module has no Node imports: a set's browser-facing content takes its
 * party types from here.
 */
import type { ActionDefinition, Character, EffectHandler, EffectRegistry } from '@pimpampum/rules';

/**
 * A PARTY: the real table built identically every game (EXPLICIT), or "this
 * many players, about this strong", drawn per game (DRAWN).
 */
export type PartySpec = DrawnPartySpec | ExplicitPartySpec;

export interface DrawnPartySpec {
  count: number;
  /** Total skill levels per player: one number for everyone, or each their own (a short list repeats its last). */
  levels: number | number[];
  /** Passive armour per player, broadcast the same way. */
  armor?: number | number[];
  /** PV per player; the set's own when omitted. */
  pv?: number;
  fatigue?: number | number[];
  prefix?: string;
  characters?: undefined;
}

export interface ExplicitPartySpec { characters: CharacterBuildSpec[] }

export function isExplicitParty(spec: PartySpec): spec is ExplicitPartySpec {
  return Array.isArray(spec.characters);
}

/** One character, described well enough to be rebuilt identically every game. */
export interface CharacterBuildSpec {
  name: string;
  pv: number;
  /** skillId → level (= how many of the kit's actions this character knows). */
  skills: Record<string, number>;
  /** Explicit action ids; all the levels unlock when omitted. */
  actions?: string[];
  equipment?: string[];
  potions?: string[];
  fatigue?: number;
  classCss?: string;
  iconPath?: string;
  category?: 'player' | 'enemy';
}

/** A kit given as data (a control kit, a kit recipe): what `installKit` puts in a set for a while. */
export interface SubjectKit {
  id: string;
  actions: ActionDefinition[];
  effects?: Record<string, EffectHandler>;
}

export interface GameSet {
  id: string;
  /** Every handler the set's cards need. */
  registry(): EffectRegistry;
  buildParty(spec: PartySpec): Character[];
  /** A benchmark hero of `kitId` at `level` (its full kit when omitted), equipped and on the set's own PV. */
  hero(name: string, kitId: string, level?: number): CharacterBuildSpec;
  /** The kits the balance measurement draws heroes from. */
  mainKits: string[];
  unlockedActions(kitId: string, level: number): ActionDefinition[];
  /** Make a kit given as data resolvable by id, until the returned function is called. */
  installKit(kit: SubjectKit): () => void;
  /** Everything about the set that changes a fight, as text: what the cache keys on. */
  print(): string;
}

let current: GameSet | null = null;
const registries = new Map<string, EffectRegistry>();

export function useSet(set: GameSet): void {
  current = set;
}

export function theSet(): GameSet {
  if (!current) throw new Error('@pimpampum/simulator: no GameSet installed. Call useSet(...) before simulating.');
  return current;
}

/** The installed set's registry, built once per set. */
export function theRegistry(): EffectRegistry {
  const set = theSet();
  let r = registries.get(set.id);
  if (!r) { r = set.registry(); registries.set(set.id, r); }
  return r;
}
