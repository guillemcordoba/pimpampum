/**
 * THE BEHAVIOUR FINGERPRINT — one short hash of a fixed batch of seeded fights
 * in every set: hero mirrors at depth 1 and depth 0, and parties against every
 * creature, each played by the real AI. Everything the log records (every
 * roll, card, hit, death) and every fighter's end state go into the hash.
 *
 * A pure refactor leaves it unchanged; any change to what the game does moves
 * it, even one random draw taken in a different order. The simplify night run
 * (`scripts/night/simplify.md`) refuses to open a pull request that moves it.
 *
 *   pnpm fingerprint                          # rebuilds, then prints the hash
 *   tsx scripts/fingerprint.mts --per-fight    # one digest per fight, to diff two runs
 *   tsx scripts/fingerprint.mts --twice        # fails unless two runs agree
 *
 * The batch IS the fingerprint: a different number of fights is a different
 * hash (`--fights` changes it, for a quick look only).
 */
import { createHash } from 'node:crypto';
import { CombatEngine, setAIControlled, withSeed, type Character, type EffectRegistry } from '@pimpampum/rules';
import { aiPolicy } from '@pimpampum/ai';
import * as fantasy from '@pimpampum/set-fantasy';
import * as elements from '@pimpampum/set-elements';

const flag = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };

type Root = typeof fantasy;
/** Each set, and how it draws a party: the fantasy set on its fixed PV, the elements set on each hero's own. */
const SETS: { id: string; root: Root; pv?: number }[] = [
  { id: 'fantasy', root: fantasy, pv: fantasy.PLAYER_PV },
  { id: 'elements', root: elements as unknown as Root },
];
const FIGHTS_PER_SET = Number(flag('--fights') ?? 150);
const BUDGETS = [3, 6, 10];
const MAX_ROUNDS = 12;

const digest = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 12);

function play(registry: EffectRegistry, a: Character[], b: Character[], depth: number): string {
  setAIControlled(a);
  setAIControlled(b);
  const engine = new CombatEngine(a, b, { registry, maxRounds: MAX_ROUNDS, ...aiPolicy({ depth }) });
  const result = engine.runCombat();
  // Not everything a fight changes is logged (a skill learned from a close loss is not), so each fighter's end state goes in too.
  const ends = [...a, ...b].map(c => ({
    name: c.name, pv: c.currentPV, fatigue: c.fatigue, skills: [...c.skills],
    statuses: [...c.statuses].map(([key, s]) => [key, s.value, s.remaining]),
  }));
  return JSON.stringify({ winner: result.winner, log: engine.logEntries, ends });
}

function fight(set: (typeof SETS)[number], registry: EffectRegistry, seed: number): string {
  const team = (prefix: string, size: number, budget: number) => set.root.buildReferenceParty({ count: size, levels: budget, armor: [0, 1, 2], pv: set.pv, prefix });
  return withSeed(seed, () => {
    const budget = BUDGETS[seed % BUDGETS.length];
    const size = 1 + (seed % 3);
    switch (seed % 3) {
      case 0: return play(registry, team('A', size, budget), team('B', size, budget), 1);
      case 1: return play(registry, team('A', size, budget), team('B', size, budget), 0);
      default: {
        const creature = set.root.ENEMY_DEFINITIONS[seed % set.root.ENEMY_DEFINITIONS.length];
        const bodies = Array.from({ length: size }, (_, i) =>
          set.root.createEnemy(creature.id, { pv: 8 + 4 * size + (seed % 7), level: budget, name: `${creature.id} ${i + 1}` })!);
        return play(registry, team('A', size, budget), bodies, 1);
      }
    }
  });
}

function run(): { hash: string; perSet: string[]; perFight: string[] } {
  const perSet: string[] = [];
  const perFight: string[] = [];
  for (const set of SETS) {
    const registry = set.root.createRegistry();
    const digests: string[] = [];
    for (let seed = 1; seed <= FIGHTS_PER_SET; seed++) {
      const d = digest(fight(set, registry, seed));
      digests.push(d);
      perFight.push(`${set.id} ${seed} ${d}`);
    }
    perSet.push(`${set.id} ${digest(digests.join())}`);
  }
  return { hash: digest(perSet.join()), perSet, perFight };
}

const started = Date.now();
const first = run();
if (process.argv.includes('--per-fight')) console.log(first.perFight.join('\n'));
console.log(first.perSet.join('\n'));
if (process.argv.includes('--twice')) {
  const second = run();
  if (second.hash !== first.hash) {
    const diverged = first.perFight.find((line, i) => line !== second.perFight[i]);
    console.error(`NOT DETERMINISTIC: ${first.hash} then ${second.hash}; first divergence: ${diverged}`);
    process.exit(1);
  }
}
console.log(`fingerprint ${first.hash}  (${FIGHTS_PER_SET * SETS.length} fights, ${((Date.now() - started) / 1000).toFixed(1)} s)`);
