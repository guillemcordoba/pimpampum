/**
 * BOUTS — the body of fights every rating and every count is read from (the
 * owner, 2026-11-28: one big measurement, then "a bunch of semaphore like
 * tests that fail if some property of that big measurement fails").
 *
 * A bout is two corners; a corner is its heroes (a kit at a level each, with
 * cards taken out of or put into the hand) and the pool player (`players.ts`)
 * who plays them. Every hero in a bout is at the same level, four a side by
 * default (the owner, that day: "it should be 4v4 fights normally"; "we
 * should measure combats between players at the same level").
 *
 * What comes back of each bout: who won (who won is what a rating is fitted
 * on), how long it ran, and for each card how often it was played and how
 * often it felled a fresh hero that had no answer (`dynamics.ts`).
 *
 * Bouts are played in child processes on the machine's lanes, in chunks, and
 * each chunk is cached on the content it plays.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ActionInstance, setAIControlled, withSeed, type ActionDefinition, type Character, type CombatEngine } from '@pimpampum/rules';
import { aiPolicy, DEFAULT_LOOKAHEAD } from '@pimpampum/ai';
import { cached, key, peek } from './cache.js';
import { playFight } from './fightlog.js';
import { theRegistry, theSet, useSet, type GameSet } from './gameset.js';
import { isolated } from './isolate.js';
import { inLanes } from './lanes.js';
import { kindsPlayed, playerOf, ruleChooser, ruleTargets, searchChooser, type Aim, type Chooser, type Shown } from './players.js';
import { kitFromRecipe, type KitRecipe } from './recipes.js';

export interface Fighter {
  kit: string; level: number;
  /** PV of its own (control heroes); the set's for its kit and level when left out. */
  pv?: number;
  /** Card ids taken out of the hand, and recipe cards put into it. */
  drop?: string[];
  add?: string[];
}

/** One side: its heroes and the pool player (by key) who plays them. */
export interface Corner { heroes: Fighter[]; player: string }

/** `reveal`: a control rule. Corner b's cards are chosen first and shown to corner a before it chooses. */
export interface Bout { a: Corner; b: Corner; seed: number; reveal?: boolean }

export interface BoutLog {
  /** Corner a's score: 1 won, 0 lost, a half for a mutual wipe or a fight that never ended. */
  s: number;
  rounds: number;
  capped: boolean;
  /** Card id → [times played, fresh heroes it felled that had no answer]. */
  cards: Record<string, [number, number]>;
}

/** Where a child process finds the set to install: a module and the name it exports the set under. */
export interface SetRef { module: string; export: string }

interface BoutJob { set: SetRef; recipes: KitRecipe[]; bouts: Bout[]; key: string }

/** How the search aims, for the players that are the search. */
const TARGETS = aiPolicy(DEFAULT_LOOKAHEAD).targetChooser as Aim;
/** Which card the search's defenses block. */
const BLOCK = aiPolicy(DEFAULT_LOOKAHEAD).blockChooser;

function field(corner: Corner, tag: string, extra: ReadonlyMap<string, ActionDefinition>): Character[] {
  const set = theSet();
  const team = set.buildParty({ characters: corner.heroes.map((h, i) => ({ ...set.hero(`${tag}${i + 1}`, h.kit, h.level), ...(h.pv ? { pv: h.pv } : {}) })) });
  corner.heroes.forEach((h, i) => {
    if (h.drop?.length) team[i].actions = team[i].actions.filter(x => !h.drop!.includes(x.def.id));
    for (const id of h.add ?? []) {
      const def = extra.get(id);
      if (!def) throw new Error(`simulator/bouts: no recipe card '${id}' to put in a hand`);
      team[i].actions.push(new ActionInstance(def));
    }
  });
  setAIControlled(team);
  return team;
}

function playBout(bout: Bout, extra: ReadonlyMap<string, ActionDefinition>): BoutLog {
  return withSeed(bout.seed, () => {
    const teams: [Character[], Character[]] = [field(bout.a, 'A', extra), field(bout.b, 'B', extra)];
    const pool = [playerOf(bout.a.player), playerOf(bout.b.player)];
    const seen: Shown = { last: [null, null], now: [null, null] };
    const choosers: Chooser[] = pool.map(p => (p.rule ? ruleChooser(p.rule, seen) : searchChooser(p.search!)));
    const aims: Aim[] = pool.map(p => (p.rule ? ruleTargets(p.rule) : TARGETS));
    let committed: { round: number; picks: Map<Character, number | null> } | null = null;
    const played = playFight(teams, {
      policy: {
        targetChooser: (en, actor, def, req, count, candidates) => aims[actor.team](en as CombatEngine, actor, def, req, count, candidates),
        // Which card a defense blocks: the search's players weigh it; a rule
        // reads nothing it does not name, so its defenses take the first card.
        blockChooser: (en, d, def, body, options) => (pool[d.team].rule ? null : BLOCK(en, d, def, body, options)),
        actionChooser: (en, c) => {
          const engine = en as CombatEngine;
          if (!bout.reveal) return choosers[c.team](engine, c);
          if (!committed || committed.round !== engine.round) {
            const picks = new Map<Character, number | null>();
            for (const x of teams[1]) if (x.isAlive()) picks.set(x, choosers[1](engine, x));
            committed = { round: engine.round, picks };
            seen.now[1] = teams[1].map(x => { const i = picks.get(x); return i === null || i === undefined ? '' : x.actions[i]?.def.actionType[0] ?? ''; }).join('') || null;
          }
          return c.team === 1 && committed.picks.has(c) ? committed.picks.get(c)! : choosers[c.team](engine, c);
        },
      },
      planned: e => { for (const side of [0, 1]) { const k = kindsPlayed(e, side); if (k) seen.last[side] = k; } },
      ended: () => { seen.now = [null, null]; },
    });
    return { s: played.capped || played.winner === null ? 0.5 : played.winner === 0 ? 1 : 0, rounds: played.rounds, capped: played.capped, cards: played.cards };
  });
}

/** The child's half (`isolated`): install the set and the recipes, play the chunk. */
export async function boutJob(job: BoutJob): Promise<BoutLog[]> {
  const url = job.set.module.startsWith('file:') ? job.set.module : `file://${path.resolve(job.set.module)}`;
  useSet((await import(url))[job.set.export] as GameSet);
  return cached('bouts', job.key, () => {
    const registry = theRegistry();
    const kits = job.recipes.map(kitFromRecipe);
    const extra = new Map(kits.flatMap(k => k.actions.map(a => [a.id, a] as const)));
    const uninstall = kits.map(k => {
      const off = theSet().installKit(k);
      for (const [type, handler] of Object.entries(k.effects ?? {})) registry.register(type, handler);
      return off;
    });
    try {
      return job.bouts.map(b => playBout(b, extra));
    } finally {
      for (const k of kits) for (const type of Object.keys(k.effects ?? {})) registry.unregister(type);
      for (const off of uninstall) off();
    }
  });
}

/** The built module, wherever this one is imported from (`src/` in tests). */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SELF = path.join(HERE, path.basename(HERE) === 'dist' ? '.' : '../dist', 'bouts.js');

export interface FightOptions {
  set: SetRef;
  recipes?: readonly KitRecipe[];
  /** Bouts a child plays before it reports: small when a bout is slow (the search at four a side). */
  chunk?: number;
}

/**
 * Play `bouts`; the logs in order. The set must be installed in this process
 * too (`useSet`): the cache key is made here, from the set's own print.
 */
export async function fight(bouts: readonly Bout[], options: FightOptions): Promise<BoutLog[]> {
  const size = options.chunk ?? 60, recipes = [...(options.recipes ?? [])];
  const print = theSet().print();
  const jobs: BoutJob[] = [];
  for (let i = 0; i < bouts.length; i += size) {
    const chunk = bouts.slice(i, i + size);
    jobs.push({ set: options.set, recipes, bouts: chunk, key: key('bouts-v1', print, JSON.stringify(recipes), JSON.stringify(chunk)) });
  }
  // A chunk the cache holds costs no lane and no child.
  const out = jobs.map(job => peek<BoutLog[]>('bouts', job.key)?.value);
  const missing = jobs.map((_, i) => i).filter(i => !out[i]);
  const played = await inLanes(missing.map(i => () => isolated<BoutLog[]>(SELF, 'boutJob', [jobs[i]])));
  missing.forEach((i, k) => { out[i] = played[k]; });
  return out.flatMap(logs => logs!);
}

/** The middle round count of a body of fights, and the share that never ended. */
export function fightLength(logs: readonly BoutLog[]): { median: number; stalls: number } {
  const rounds = logs.map(l => l.rounds).sort((x, y) => x - y);
  return { median: rounds[Math.floor(rounds.length / 2)] ?? 0, stalls: logs.filter(l => l.capped).length / Math.max(1, logs.length) };
}
