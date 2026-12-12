# Pim Pam Pum

A tabletop RPG combat system, written in Catalan. **Skill-based**: one base stat (PV) plus skills whose level N means the character knows the skill's first N actions. **No classes**: players build characters from skills and levels. Combat is a **dice contest**: each card carries its own dice, one contested roll decides everything, and **damage is the margin** minus passive armour. **Fatigue** is a DM-assigned level (0-5), −1 on every roll.

pnpm monorepo, layered — each package only looks DOWN (pnpm refuses an import a package has not declared; declare only layers below):

| package | what it is | depends on |
|---|---|---|
| `rules` | how a fight resolves. No AI, no content. `@pimpampum/rules/testing`: content-free fixtures for tests | — |
| `ai` | the search that plays a side (`aiPolicy`: depth-0 heuristic + depth-1 lookahead) | rules |
| `encounter-balancer` | picks creature PV so an encounter hits a target win rate, by simulating it; content-agnostic (`EncounterContent`) | rules, ai |
| `simulator` | plays thousands of fights in parallel and caches them: the set contract (`GameSet`), the pool of players (complete strategies, each sorted by what it reads), kit recipes for control games, the fight runner. `./testing`: a small synthetic set | rules, ai |
| `balance` | is the game balanced: the rating (a network that rates a whole side and what it counters, over the plain sum it must beat), the measurement, and the six lights of `intentions.md` | rules, ai, simulator |
| `sets/shared` | content several sets use: the `action()`/`d()` builders, effect helpers, `COMMON_EFFECTS`, shared skills (Esgrima, id `mestre-armes`) | rules |
| `sets/fantasy` | THE CONTENT: players, enemies, the bound encounter balancer; `./simulation` is its `GameSet`; its own balance test and scripts | rules, ai, simulator, encounter-balancer, set-shared (balance in tests and scripts) |
| `sets/elements` | a second set, *Els Quatre Elements* (its `DESIGN.md`) | as `sets/fantasy` |
| `web` | Vue 3 SPA | rules, ai, set-fantasy, encounter-balancer |

At the root: `scripts/fingerprint.mts` (300 seeded fights, one hash) and `scripts/night/`.

## Where the truth lives

| | |
|---|---|
| `rules.md` | The mechanics, in prose (Catalan). **Read before changing combat logic.** |
| `intentions.md` | **What the game must be** (the six requirements, the only things a test fails on) and **the knobs** (triangle, dice ladder, PV, fatigue: how it gets there). |
| `ARCHITECTURE.md` | The rules' seams, the effect-handler catalogue, the AI, the simulator, the balance measurement, the encounter balancer, the web. **Read the relevant section before touching a subsystem.** |
| `GOALS.md` | Everything still to do: the night goals (in order, each with its done-check), the decisions waiting for the owner. Delete an item when it is done. |
| An action's `description` | What that card does. If the implementation disagrees, **the description wins** and the handler is fixed. |

## The night runs

The owner sets goals and judges taste; the grinding happens at night (`scripts/night/README.md`). At 00:00 the **simplify** run makes one pure refactor, refused unless `pnpm fingerprint` is unchanged; at 01:00 the **goals** run works the first unfinished goal in `GOALS.md`. Each is a Remote Control session in tmux, reachable from the phone; each leaves at most one pull request with a five-line description, or a comment on the `Night log` issue. The owner approves or not in the morning. Standing instructions: `scripts/night/simplify.md` and `goals.md`.

## Non-negotiables

- **The rules never know about content.** They never name a card or a skill and never interpret `StatusEntry.data`; effects dispatch through an `EffectRegistry`. **A new card must never require a rules edit**: if no seam fits, add a *generic, parameterised* seam and keep the content in the set.
- **Statuses price themselves.** The AI's evaluator sees PV, bodies, fatigue and what each status says it is worth (`StatusBehavior.positionValue`), nothing else. Statuses come from the rules' vocabulary of kinds that price themselves (`rules/src/status-kinds.ts`, `applyKind`); a card that needs something no kind covers may bring its own `StatusBehavior`, which must price itself (`sets/shared/test/status-pricing.test.ts`). A card the AI never plays is usually an unpriced status, not a weak card.
- **Requirements are outcomes, never knobs** (the owner, 2026-11-28). Only the six requirements of `intentions.md` fail a test. The triangle, the ladder and PV are how the game gets there: printed, tuned, never asserted. A new requirement is added one at a time, on the owner's word.
- **A strategy's smartness is what it reads, never what it scores.** A player of the pool is a complete policy (type, card, target); its tier is computed from its code. Nobody borrows the search unless it IS the search; the AI is one pool member like any other.
- **The AI is never tuned against the dumb strategies.** A dumb strategy that scores high is a finding about the cards, the PV or the rules; an AI setting moved to lower its score hides the answer (the owner, 2026-11-14).
- **Every measure is proved on control games first**: kits or rules built so the answer is known, on which it must say the known thing (`balance/test/controls-*.slow.test.ts`). Real content can never tell a broken game from a broken light.
- **Co-location.** A skill's handlers and the `StatusBehavior`s they attach live in the skill's own file (`SkillDefinition.effects`). `players/effects/` holds only generic handlers reused by several skills; what several SETS share lives in `sets/shared`.
- **One registry per set**: `createRegistry()` registers every handler, player and enemy.
- **Measurement never names a set.** `simulator`, `balance` and `encounter-balancer` take their content as a parameter (`GameSet`, `EncounterContent`); `useSet(ELEMENTS)` installs it once per process.
- **Design lore-first.** Design a card from its skill's fantasy, ignoring existing mechanics and implementation effort; then build whatever handlers or seams it needs (the registry pattern still governs the code).
- **The user designs each kit** in a design doc (an artifact / Claude Doc). The main session adds mechanics and dice on the ramp (`intentions.md`), implements, measures (`/analyze`) and tunes numbers and small mechanics; a fresh `card-taste` (`.claude/agents/`) then reads only the final cards, and its notes are suggestions for the user. Results go back INTO the user's doc: a tab with each card's dice and text, the measurements and every change. A card that needs a rework gets a comment there for the user — never an improvised redesign. (`card-designer` stays available when asked.)
- **Card descriptions are brief and mechanical**: only what deviates from a vanilla action ("Afecta tots els enemics.", "Ignora l'armadura."); never what the card already shows (dice, the fast badge, a cost), no flavour.
- **A content change is experimental until simulated** (`/analyze`); present the results and flag conflicts with `intentions.md`.

## Core mechanics (a summary — `rules.md` is the truth)

- **The dice ladder**: 1d4 is the unit; a level-L card averages about L + 1.5 (1d4 at level 1 … 3d6+1 at level 10), a defense holds ~78% against its level's attack, effects are paid in dice (`sets/shared/src/ladder.ts`). A knob, not a requirement.
- **PV** is the only base stat, and a hero's is never fixed: a base plus what each level in each class adds — bulky classes more, fragile ones less (each set's `heroPV(skills)`, pinned). A creature's PV and level are the encounter's two levers; the encounter balancer solves their PV (`solveEncounter(pool, party, targetWinrate)`, by simulating the real fight). Difficulty and the party are INPUTS — an explicit party is the real table, a drawn one (`players/party.ts`) a representative sample.
- **Heroes start at level 3** in their main skill: an attack, a defense and a Focus in hand from the first fight.
- **An action** belongs to a skill, has a type (Atac / Defensa / Focus), dice, and rarely the **fast** keyword. It costs no fatigue unless its text says so.
- **The roll** = the card's dice + roll bonuses − fatigue. **A level enters no roll** (2026-11-01), in combat or out: it only gates which cards a character knows.
- **Attack**: one contested roll against the defenses blocking its card; ties hold for the defense; damage = margin − armour; an undefended target takes the whole total. AoE: one roll, each target meets it with all its defenses summed.
- **Defense** guards ONE body, the defender or one ally, chosen when it resolves: guarding an ally leaves the defender open (2026-11-02). **A defense blocks ONE attack card** (2026-12-12): when it resolves it also picks which of the cards aimed at its body it blocks (`blockChooser`; unchosen, the first card to reach it). It rolls once, and every blow of that card on that body meets the whole roll; other cards' blows pass it as if open. Defenses blocking the same card sum into a wall; a wall that breaks shares the damage. An area attack rolls once, and each body meets it with ALL its defenses summed, whatever card each blocks. A blow from no card (counter, returned blow, a status's strike) meets no defense; an extra blow that is part of the card says so (`ExtraAttackOptions.ofCard`). Every defense card pays off when it holds.
- **Focus**: usually slow; cancelled if the actor takes damage first (armour-absorbed hits don't count).
- **Priority, no speed**: a fast step (Defense → Attack → Focus), then Defense → Attack → Focus. Attacks aim at the reveal. Inside a step people resolve in commit order, AI seats at random. `ActionDefinition.fast` and `StatusBehavior.fast` are the only order seams.
- **Skill level-up**: the loser of a contested roll by ≤ `SKILL_UP_MARGIN` (2) learns the skill's next action; a tie counts as the attacker losing by 0; undefended hits never teach.
- **Fatigue**: levels 0-5, −1 per level on every roll; the rules never raise it, only a card's text or the DM; enemies never carry it; it persists until `Character.rest()`. Everyone always holds **Cop desesperat**.
- **Out of combat**: 1d20 + the action's dice against a DM difficulty (5–25), meet-or-beat; no skill rolls the bare d20; failing by ≤ 2 levels the skill, from zero too.
- **Equipment**: armor / weapon / shield slots. Weapons give a flat `attackBonus`; armour is a small lever (cuir +1, ferro +2).

## Measurement rules

- **Fights are 4v4, every hero at the same level**, measured at levels 3, 6 and 10 (the owner, 2026-11-28).
- **Randomness is seeded**: draw through the rules' `random()`, never `Math.random()`, so every run repeats.
- **Every fight is handed an explicit policy**: the rules have no default player.
- **A win rate is printed with its error bar**, and a light goes red only when its whole error bar is past its bar.
- **Anything picked as best is picked on half the fights and read on the other half**: the maximum of noisy readings flatters itself.
- **A script reads its sample size through the simulator's `fights()`** and runs at `FIGHTS=2` (`pnpm test:smoke`).
- **A set's content entry stays browser-safe**: no Node imports; from the simulator only `@pimpampum/simulator/gameset` types. The web app imports it.
- **A one-off experiment is deleted** once its conclusion is written down, dated, in the doc it changes (`rules.md`, `intentions.md`, `ARCHITECTURE.md`) or the commit message. Only a standing question earns a permanent script.
- **A claim that can go stale must be executable** (assert it), computed at print time, or dated in a doc — never a measured number in a comment.

## Adding content

- **Skill** → `packages/sets/<set>/src/players/skills/<skill>.ts` (`SkillDefinition`, `action()`/`d()`), listed in `ALL_SKILLS` (`players/catalog.ts`). The set's balance measurement fields every listed main kit.
- **Enemy** → `src/enemies/creatures/<enemy>.ts` exporting an `EnemyDefinition` (name, icon, bulk, its skills), listed in `enemies/catalog.ts`.
- **Equipment** → an `EquipmentDefinition` in `ALL_EQUIPMENT`.

```ts
import { buildCharacter, createEnemy, createRegistry, heroPV } from '@pimpampum/set-fantasy';
import { aiPolicy } from '@pimpampum/ai';

const registry = createRegistry();        // every handler: player AND enemy
const hero = buildCharacter({
  name: 'Aragorn', classCss: 'mestre-armes', pv: heroPV({ 'mestre-armes': 4, metge: 2 }),
  skills: { 'mestre-armes': 4, metge: 2 },   // knows the first 4 / first 2 actions
  equipment: ['armadura-de-cuir', 'destral'],
});
const goblin = createEnemy('goblin', { pv: 16, level: 3 })!;
const engine = new CombatEngine([hero], [goblin], { registry, ...aiPolicy({ depth: 1 }) });   // no silent default policy
```

## Building & running

```bash
pnpm build                                          # every package, topologically
pnpm test                                           # build, then the FAST tier of every package (seconds)
pnpm test:slow                                      # build, then the slow tier (*.slow.test.ts: control games, each set's balance)
pnpm test:smoke                                     # does every slow file still EXECUTE (FIGHTS=2, SIM_SMOKE=1)
pnpm balance                                        # the elements set's six lights at levels 3, 6, 10
pnpm --filter @pimpampum/set-elements balance --level 6     # one level
pnpm --filter @pimpampum/set-elements rate-kit --kit firebender --level 6   # one changed kit, against the last full measurement
pnpm fingerprint                                    # one hash of 300 seeded fights; a pure refactor leaves it unchanged
pnpm dev                                            # rules tsc --watch + web dev server
```

Tests live in each package's `test/` (never `src/`), import their own package from `../src`, and are typechecked by its `tsconfig.test.json`. Anything that measures for more than a minute runs in a child process (`isolated()`): a test worker blocked that long fails on an RPC timeout. Consumers import the built `dist/` of workspace packages, so build dependencies before their dependents (`pnpm test` does). Fights are cached in `.sim-cache/` (pure derived data: delete it whenever in doubt). NixOS dev shell via `flake.nix`; TypeScript strict, ES2022, ESNext modules.
