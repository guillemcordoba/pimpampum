# Architecture & measured findings

Reference detail that does **not** need to be in context for every prompt.
`CLAUDE.md` holds the rules an agent must always obey; this file holds the
"why", the exhaustive catalogues and the measurements behind the numbers.
Read the relevant section before touching the subsystem it describes.

---

## Package layout, file by file

```
packages/                         # each layer only looks DOWN (declare only layers below; pnpm refuses the rest)
├── rules/                        # @pimpampum/rules — how a fight resolves. No AI, no content
│   ├── src/
│   │   ├── index.ts              # Public API
│   │   ├── dice.ts               # DiceRoll, diceDistribution/expectedExcess (exact totals, floors included)
│   │   ├── rng.ts                # random(), seededRng, withSeed — the only randomness
│   │   ├── types.ts              # ActionType, ActionDefinition, EquipmentDefinition, TargetRequirement
│   │   ├── resolution.ts         # resolveAttack (margin), resolveDamage, checkSkillUp
│   │   ├── fatigue.ts            # FATIGUE_MAX_LEVEL, level names, the −1/level roll penalty
│   │   ├── effects.ts            # EffectRegistry, EffectHandler, EffectContext, EngineApi, AttackModifiers
│   │   ├── status.ts             # StatusBehavior, StatusRef, StatusHookContext
│   │   ├── character.ts          # Character, createCharacter
│   │   ├── combat.ts             # CombatEngine — the step-by-step state machine (takes an INJECTED chooser)
│   │   ├── snapshot.ts           # a state as plain data and back (CombatEngine.snapshot / restore)
│   │   ├── policy.ts             # the policy SEAM: AIView, legality (availableActionIndices), firstLegalChooser
│   │   ├── display.ts            # ACTION_TYPE_*, STAT_ICONS, RULES_SUMMARY
│   │   └── testing.ts            # @pimpampum/rules/testing — content-free fixtures for every package's tests
│   └── test/                     # resolution oracles, properties (fast-check), metamorphic relations, seams, flow
├── ai/                           # @pimpampum/ai — the search that plays a side
│   ├── src/                      # aiPolicy(), policy.ts (depth 0), lookahead.ts (depth ≥1, positionScore)
│   └── test/                     # legality, purity, no side effects, known-answer positions, evaluator symmetry
├── encounter-balancer/           # @pimpampum/encounter-balancer — picks creature PV for a target win rate
│   ├── src/index.ts              # simulateEncounter/solveEncounter over EncounterContent<P>
│   └── test/                     # the solver's contract (fast) + calibration on held-out dice (slow)
├── simulator/                    # @pimpampum/simulator — plays thousands of fights, in parallel, cached
│   ├── src/
│   │   ├── gameset.ts            # the GameSet contract + useSet/theSet/theRegistry; party types (browser-safe)
│   │   ├── players.ts            # the POOL: complete strategies (type, card, target), each one's tier and card types computed from what it reads
│   │   ├── recipes.ts            # kit recipes: control kits as data, rebuilt in a child process
│   │   ├── bouts.ts              # fight(): bouts in child processes on the lanes, cached per chunk
│   │   ├── fightlog.ts           # one fight played and logged: who won, rounds, per card plays and kills with no answer
│   │   ├── cache.ts              # fingerprinted cache (the set's print + the source of rules, ai, simulator)
│   │   ├── lanes.ts              # the machine's ONE lane budget (lock files in $XDG_RUNTIME_DIR), inLanes
│   │   ├── isolate.ts            # isolated(): run a long job in a child process
│   │   ├── games.ts              # flag(), fights() (every script's sample size), SMOKE
│   │   ├── report.ts             # pct/stderr/share
│   │   └── testing.ts            # @pimpampum/simulator/testing — SYNTHETIC, a small set of plain dice
│   └── test/                     # a strategy's tier from its rule
├── balance/                      # @pimpampum/balance — is the game balanced
│   ├── src/
│   │   ├── rating.ts             # the plain sum (Bradley-Terry with summed sides): the baseline, with error bars
│   │   ├── net.ts                # the rating: a network rates a whole side and what it counters (TensorFlow.js, WebAssembly)
│   │   ├── measurement.ts        # measure(): the pool, the kits, the cards at one level; rateKit(): one changed kit, fast
│   │   └── lights.ts             # the six lights of intentions.md, their bars, the report
│   └── test/                     # the rating on drawn data (fast); control games for every light (slow)
├── sets/shared/                  # @pimpampum/set-shared — content SHARED by several sets (depends on rules only)
│   ├── src/
│   │   ├── index.ts              # browser-safe root: everything below, plus COMMON_SKILLS
│   │   ├── types.ts              # SkillDefinition, action(), d(), ICON_PREFIX (each set's players/types.ts re-exports them)
│   │   ├── effects/              # helpers.ts (re-exported likewise) + COMMON_EFFECTS: weapon_damage, counter, empower, fatigue_cost
│   │   ├── equipment.ts          # WEAPONS (bastó, espasa lleugera, destral, gran destral), needsWeapon, weaponFor
│   │   ├── ladder.ts             # the dice ladder (a knob)
│   │   └── skills/               # shared kits a set fields by listing them in its catalogue: esgrima.ts (id mestre-armes), acrobacia.ts, artifex.ts, mestre-del-xi.ts
│   └── test/                     # the shared kits; every set's statuses price themselves (status-pricing)
├── sets/fantasy/                 # @pimpampum/set-fantasy — THE CONTENT
│   ├── src/
│   │   ├── index.ts              # browser-safe root: players + enemies + encounters + createRegistry
│   │   ├── registry.ts           # createRegistry(): EVERY handler, player and enemy
│   │   ├── encounters.ts         # the encounter balancer bound to this set (solveEncounter(pool, party, target)…)
│   │   ├── players/              # skills/ (one file per kit), effects/ (generic only), equipment, potions, party, build
│   │   ├── enemies/              # creatures/ (one file per creature), catalog, factory
│   │   └── simulation/           # @pimpampum/set-fantasy/simulation — the FANTASY GameSet (Node-only)
│   ├── scripts/                  # balance-report, rate-kit, play (hand-play)
│   └── test/                     # cards (exact), balance (the six lights, with known.ts), the encounter balancer, armour
├── sets/elements/                # @pimpampum/set-elements — as fantasy
└── web/                          # @pimpampum/web — Vue 3 SPA
    └── src/
        ├── composables/          # useGame.ts, party.ts, combatTracker.ts, pendingEncounter.ts, useActionDisplay.ts
        ├── components/party/     # PartyRoster.vue (compact) + HeroEditor.vue (modal builder)
        ├── components/cards/     # PrintableCard.vue, CharacterSheet.vue, …
        └── views/                # one per route

scripts/fingerprint.mts           # one hash of 300 seeded fights in both sets (`pnpm fingerprint`)
scripts/night/                    # the night runs
```

---

## The rules' seams (the full hook list)

A status gets ALL its mechanics from a `StatusBehavior` attached to the status
instance by whoever sets it (`setStatus(key, value, turns, data, BEHAVIOR)` —
no registration). The engine invokes behaviour hooks at fixed seams:

**Query hooks** — `fast` (grants or strips the fast step for a card the holder plays; a strip beats a grant), `rollMode` (advantage/disadvantage rolls the
whole pool twice), `modifyOutgoingDamage`, `modifyIncomingDamage`,
`modifyContestTotal` (clutch adjust of a contested total seeing both sides;
content-side save contests route through `EngineApi.adjustContestTotal`),
`clampPvLoss`, `attackRollAgainstHolder`, `attackRollOfHolder` (added to every
attack total the holder rolls, main pass and extra blows: Entumit's −3),
`defensePenaltyAgainst`,
`preventsGuard`, `blocksActionType` (never locks a `lastResort` card),
`untargetable`, `ignoresConcealment`, `preventsGuardBypass`, `absorbsGuard`,
`cardSwapCharges`/`spendCardSwapCharge`, `adjustActionWeight`, `positionValue`,
`skipsRound`, `plainCards`.

**`positionValue` (2026-09-20)** deserves its own note: it is what a status is
WORTH to its holder, in the same unit as `positionScore`'s PV term, and it
exists because the lookahead's leaf evaluator could only see PV, bodies and
fatigue. Anything that did not immediately move one of those — a wall not yet
breached, an enemy who cannot act, a set-up being held, rot that has not ticked
— scored exactly zero, so the search never chose it. Measured: eleven cards
across six kits under 3% of the turns they were legal, nearly all of them
control, prevention or set-up. Keep estimates CONSERVATIVE; a status that
over-values itself gets played to the exclusion of everything else, which is
the same failure in the other direction (a first pass at double the value had
Presó de terra correlating with losing).

**Engine hooks** — `onAttackAction`, `redirectAttackTarget`,
`attackTargetsOnly` (taunts: narrows an attack's target pool, area attacks
included), `opensGuardTo` (an opening: that attacker's blow on the holder is
undefendable; may consume itself), `onEnemyAttackAction` (hazards/traps),
`attackRepeats`, `standingGuard`/`onStandingGuardBroken` (persistent walls),
`onTargeted`/`onAllyTargeted`, `guardsBlow`, `afterBlow`, `beforeHolderAction` (below),
`onRoundStart`, `onRoundEnd` (dots/regen tick here), `onPvLost`.

**The duel seams (2026-10-13, for Esgrima; tests in
`engine/test/seams-duel.test.ts`)** — `defensePenaltyAgainst`,
`attackTargetsOnly` and `opensGuardTo` above; a `Guard` may carry a
`fixedTotal` (a defense already rolled — the same total contests every attack
it covers) and `onlyAgainst` (it covers one attacker's blows only);
`EffectHandler.aimsAtReveal`/`onAimed`/`presetAttackRoll` (a card aimed and
rolled at the reveal, whose attack later uses that roll);
`performExtraAttack` takes `ignoreDefense` and returns `{hit, damage}`, and
honours `opensGuardTo`/`defensePenaltyAgainst` like a normal attack;
`EquipmentDefinition.bonusRequires` (an item's `attackBonus`/`rollBonuses`
count only at a skill level — `Character.getWeaponAttackBonus()` is the one
read of the wielded weapon). A `lastResort` card is never locked by
`blocksActionType` (rules.md: Cop desesperat enters when every card is
consumed or BLOCKED).

**The acrobat seams (2026-10-14, for Acrobàcia; tests in
`engine/test/seams-acrobat.test.ts`)** — `attackTargetsExcluded` (the
holder's attacks cannot reach these characters: they leave every attack pool,
area attacks included, before `attackTargetsOnly` narrows it; its extra
attacks miss them; their block no longer forces its blows; with nobody left
the blow lands on nobody); `onAllyTargeted` (an enemy attack, normal or extra,
is about to resolve against one of the holder's allies — before the defenses
are gathered, so a guard pushed there covers that very blow and joins any
wall); `EffectHandler.onAttackResolved` (once per attack action, after every
target and pass, with the final target list); REVEAL OPTIONS —
`revealOptions`/`aiRevealOption`/`onRevealOption`: a card whose player picks
one of several labels when the cards are revealed, before anything resolves; a
human seat gets a `StepResult` `{kind:'choice'}` answered with
`setResolveChoice(i)`, every other seat (and a prompt answered with nothing,
which is how searches answer it) takes the card's own `aiRevealOption` hint.
`performExtraAttack` now also honours `attackRollAgainstHolder` (a mark or a
body on the ground counts against follow-up blows and ripostes too) and
returns the `recipient` who took the blow.
Added 2026-10-14 for Trampolí de mans (tests in `engine/test/seams.test.ts`,
beside `delayPendingAction`): `EngineApi.advancePendingAction(target)`, the
counterpart of `delayPendingAction` — the target's still-pending action
resolves NEXT, right after the one now resolving, and joins that one's step
(simultaneous with it: a body it fells in that step still acts); false
when it already acted or was cancelled. `StatusBehavior.onHolderAttackHit(ctx,
target, damage, action)` — every blow of the holder that hit, with its damage
after armour (0 when the armour took it) and its card, after the card's own
`onAttackHit`. `AIContext.plan` — the revealed queue (`pendingSummary()`),
EMPTY while cards are chosen (the table chooses simultaneously) and filled
from the reveal on, so an `aiTargetPriority` can aim by what the others play.

**The artificer seams (2026-10-14, for Artífex; tests in
`engine/test/seams-artificer.test.ts`)** — every blow now carries a
`BlowInfo` `{id, attacker, targets}`: the targets of one pass of an area
attack share an `id` (one roll), every other pass and every extra attack gets
a new one, and `targets` is the pass's whole list (so a status can tell an
area attack from a single blow). `onAllyTargeted` receives it and may return
`true`: the blow passes over that ally entirely — no roll, no damage (a hook
that yanks the ally out); `onTargeted` is the same hook for the HOLDER itself
(a trap at its feet), asked before its allies are; `afterBlow` runs on every
living member of the target's side once a blow announced there has resolved,
whatever it did (take back a guard raised for that one blow); `guardsBlow`
lets a status on the target's side return the guards that contest a blow
INSTEAD of every guard, wall and block on the target (a construct standing in
front of the whole party — not asked for undefendable blows nor for a target
that cannot be guarded); `beforeHolderAction` runs just before the holder's
card resolves (alive, not cancelled, not an already-interrupted Focus) —
damage dealt there interrupts a Focus and a fall there cancels the card, but
an earlier hit in the card's own step still does not;
`EngineApi.performAreaAttack` is an extra attack over several targets with
ONE roll, each defending separately. A content guard whose card is copied
with `skillId: ''` teaches nobody when its contest is close (Artífex's gadget
defenses — a gadget's roll is not a character's).

**The pressure-point seams (2026-10-14, for Mestre del xi; tests in
`engine/test/seams-xi.test.ts`)** — `skipsRound` (the holder plays no card
this round, not even Cop desesperat; asked as the round begins, AFTER the
`onRoundStart` hooks, so a sleeper who wakes there plays — a status, unlike
`skipTurns`, so it can price itself); `plainCards` (the holder's cards
resolve plain: every effect dispatch reads its effects through
`effectsOf(actor, def)`, which is empty, the target requirement falls back to
the card type's own and the count to one — only type, fast and dice count);
`onPvLost(ctx, amount, source)` (after any PV loss > 0, armour and clamps
applied, for the statuses of the one who lost it: a sleeper wakes, a curse
counts wounds or PV); `AttackModifiers.damageMult` (per
target, before armour; 0 = a blow that decides whom it beats and hurts nobody);
and the target requirement `'fallen_ally'` (the actor's fallen allies only —
the web's target picker offers just those).

**Efecte negatiu** (rules.md) is a content convention, not a seam
(`packages/sets/shared/src/effects/harm.ts`): every status or modifier an
enemy card leaves carries `harm: 1` in its data (`CombatModifier.data` is an
inert payload like `StatusEntry.data`), lost actions are `skipTurns`, and a
status that takes the body out of the fight (the unagi's swallow) carries
`bodyOut: 1` instead. `clearHarm(c)` is the one cleanse.

**The round cap** (2026-11-01) — `ROUND_CAP` (40) is the engine's default
`maxRounds` and the only cap any simulation uses. A fight stopped there is
UNRESOLVED (`CombatResult.capped`), not a draw: measurement reports it as a
stall and leaves it out of winrates (a mutual wipe is a draw: ½), and the AI
scores a board at the cap like any other, so it never plays toward it.

**The status vocabulary** (2026-11-01, `engine/src/status-kinds.ts`) —
generic, parameterised status KINDS that carry their rules and their price:
damage and heal over time, a delayed blow, a primed attack, a card-type lock,
a ward, a standing wall, untargetable, unguardable, taunted, redirected.
Content applies one under its own key (`applyKind(target, kind, key, value,
turns, data)`) instead of writing hooks, and the evaluator sees it; a snapshot
names kinds itself (`kind:<name>`). Prices take the board
(`positionValue(ref, board)`, `PriceBoard`): untargetable, for one, is worth
nothing while someone else on its side can still be hit, since the blows only
move there (2026-11-02, puzzle (k)). And `fieldValue` prices the
engine fields statuses don't hold (turns to lose, roll modifiers) beside
them. `StatusBehavior.harmful` says a kind is bad for its holder; the cleanse
strips one an enemy applied. A one-of-a-kind behaviour must price itself
(`sets/shared/test/status-pricing.test.ts`, with today's unpriced ones listed).

**One contest for every blow** (2026-11-01, rulings in `rules.md`) — the
engine contests a `Blow`: who strikes, the roll, the skill and roll bonus, a
label, and the card it comes from when there is one. A card's attack is a blow
with its card, so the card's effects fire; an extra blow
(`performExtraAttack`/`performAreaAttack`: counters, strikes again, rams) is a
blow with no card: roll bonuses, fatigue, armour and statuses apply and no
card's own effects run, and no defense meets it unless it is part of the
played card (`opts.ofCard`), when it meets the defenses blocking that card. A number for `dice` is a
total thrown on, contested as it is; `opts.roll` is dice already rolled. What a
blow meets is a list of `Defense`s: each guard (with its defense card) and each
standing wall the target holds (`standingGuard` returns who defends with what;
no card; a breach lands on the holder), summed into a wall when there are two
or more. A defense blocks one attack card (rules.md, 2026-12-12): the engine
keeps, by covered body, each defense's one roll of the round and the card it
blocks (`RoundWall`). The card is chosen when the defense resolves, among the
enemy cards aimed at the body (`CombatEngineOptions.blockChooser`; the AI's is
`pickBlockedCard`; with none, the first card whose blow arrives), and a blow
meets only the defenses blocking its card (`Blow.meetsAs`), each whole — save
an area blow (`BlowInfo.targets` over one body), which meets every defense on
the body and is never offered as a choice
(`blockedCardsOn` lets a policy read the choices). A wall that breaks shares
the damage (`breachShared`). (The candidate rules measured against it, Envoltat among them, were options here until 2026-11-28 and are gone; git keeps them.) `EngineApi.contestRoll` is every other roll a
character makes (a filter, a save, a self-hit), with the same terms.

**State as data** (2026-10-31) — `CombatEngine.snapshot(refOf)` turns a state into
plain, structured-cloneable data and `CombatEngine.restore(snap, registry, deref)`
rebuilds it (`rules/src/snapshot.ts`): what `clone()` copies, for where objects
cannot go (a worker thread). Cards and items travel by value, once each, so
identity survives; characters by seat. Whatever holds functions (status
behaviours) the CONTENT names (`refOf`) and finds again (`deref`), so the engine
still never knows a status.

**Combat history** — `EngineApi.history` records every RESOLVED action as an
`ActionEvent` `{round, actor, action, targets}` (targets = the final list after
redirects; interrupted focuses excluded). Content queries it: the generic
`flanking` effect makes an attack undefendable when an ally already attacked
that target this round.

### How an action resolves

1. `prepareRound()` — advance round, apply stun/skip.
2. `planActions(humanSelections)` — build the pending queue (humans supply
   action ids, IN COMMIT ORDER; AI fills the rest via the action chooser),
   **shuffle it, put the humans back in commit order on their slots, then sort
   by `orderKey(type, fast)`** — the fast step (fast Defense, fast Attack, fast
   Focus) then Defense, Attack, Focus; equal keys are one step. Returns
   `RevealedAction[]`. Between plan and resolve, `flowSwapRefs()`/`flowSwap()`
   let card-swap statuses replace a revealed card (no card uses the seam since 2026-11-03). **Every
   attack aims here** (AI seats now, humans prompted before anything resolves),
   as does any card whose effect `aimsAtReveal`; `onAimed` runs once they
   have targets, and the aims are visible in `pendingSummary()`/`plannedThisRound()`.
3. `resolveNextAction()` — returns `{kind:'target'|'resolved'|'done'}`. On
   `'target'` the UI prompts and calls `setResolveTarget(targets)`. Before the
   first card resolves, a human seat whose `aimsAtReveal` card named no target
   is prompted for it first; then a human seat whose card offers
   `revealOptions` gets a `'choice'` prompt (`setResolveChoice`). Then a card
   whose effect decides its type at the reveal (`revealAs`) moves to that type's
   step. A step resolves simultaneously for who falls (per-step alive/interrupt
   snapshots). Defenses choose whom they guard when they resolve — after every
   aim. Blocked
   attackers have every chosen slot forced onto their blocker. Attacks roll once
   per pass; each target defends against that roll; `attackRepeats` statuses
   grant extra full passes (re-rolled).
4. `finishRound()` — postRound effect hooks, status `onRoundEnd` (dots/regen
   tick), `advanceTurn`.
5. Harnesses and tests drive all of this via `runRound()` / `runCombat(stats)`.

### Effect handler catalogue

Handlers implement: `modifyAttack`, `onAttackHit`, `onAttackMiss`, `onDefend`,
`onBlockFail`, `onResolve`, `postRound`, `getTargetRequirement`, `aiWeight`,
`onCombatStart`, `canPlay`, `onPlay`, `resolveAs`, `onReveal`, `aimsAtReveal`,
`onAimed`, `presetAttackRoll`, `onAttackResolved`, `revealOptions`, `aiRevealOption`,
`onRevealOption`, `aiTargetPriority` (a hint like `aiWeight`: which ally the
AI's heuristic aims a non-enemy card at, instead of the lowest PV fraction —
Desbloquejar el cos wants the ally its cleanse is worth most to; Trampolí de
mans the ally whose Atac is still to come). They touch the engine only through
`EngineApi`.

Generic parameterised handlers (`packages/sets/fantasy/src/players/effects`, plus
`weapon_damage`, `counter`, `empower` and `fatigue_cost` in `packages/sets/shared/src/effects`, authoritative
list in `EFFECT_TYPES`): `weapon_damage`, `piercing`, `bonus_damage`,
`extra_dice`, `pack`, `crossfire`, `reckless`, `frenzy`, `lifedrain`,
`debuff_on_hit`, `poison_on_hit`, `stun_on_hit`, `mark_on_hit`,
`silence_on_hit`, `second_attack`, `self_stun`, `undefendable_on_hit`,
`buff_on_hit`, `skill_bonus_from`, `spell_leech_on_hit`, `self_damage`,
`double_wound`, `counter`, `retaliate_wound`, `debuff_on_block`,
`dot_on_block`, `heal_on_block`,
`buff_on_block`, `buff_on_block_fail`, `self_armor`, `heal`, `skill_mod`,
`stun`, `evasion`, `nimble_escape`, `mark_target`, `weapon_buff`,
`wound_wounded`, `regen`, `dot`, `wild_shape`, `summon`, `sacrifice`,
`detonate`, `cleanse`, `flanking`.

Skill-specific handlers (`enter_rage`, Esgrima's `treacherous_feint`…`cut_after_cut`,
Acrobàcia's `sweep`…`suicide_dive`, Artífex's `boomerang`…`mechanical_boa`,
Mestre del xi's `numbing_strike`…`sleep_storm`,
`charge_cost`, `adrenaline`, `condemn`/`reap`, `carve_rune`,
`shadow_melt`/`shadow_bind`, `seismic_sense`/`earth_wall`/`bury`,
`pressure_gain`/`eruption`) live on their skill's `SkillDefinition.effects`; the
`StatusBehavior` consts they attach (`FURIA_ESTAT`, `FLUX`, `PROVOCAT`, `ESCORPI`, `PUNT_FEBLE`,
`A_TERRA`, `TRAMPOLI`, `RESCAT`, `CAVALCAT`, `BUMERANG`…`BOA` (the gadgets),
`ENTUMIT`, `APAGAT`, `BLOQUEIG_MUTU`, `TOC_*`, `ADORMIT`, `ENCEGAT`,
`CAMP_MINAT`, `CONDEMNAT`, `PUTREFACCIO`, `ADRENALINA`,
`RUNA_FULLA/CONFUSIO/ESCUT`, `FOS`, `LLIGAT`, `SENTIT`, `MUR`, `ENTERRAT`,
`RIU_DE_LAVA`…) are defined alongside them in the same file.

---

## Mechanics detail

### The roll (2026-11-01)

**A roll is the card's dice plus its roll bonuses, minus fatigue — no level.**
A level only gates which cards a character knows (`unlockLevel`); it enters no
roll, in a fight or out of one (`rules.md`). A stronger character is stronger
through more cards and the later, stronger cards the ordinal unlocks, so an
enemy's level is a danger dial only as far as its kit ramps.

History: mestratge added `level − the card's unlock level` (until 2026-09-20),
then every roll added the full level (until 2026-11-01). Both were dropped by
design decision.
**This re-based every
balance number in the repo**, by more on high-level fights than low ones.

**Defense.** At resolution — after every attack has aimed — the defender picks
**itself or one ally** (guard: attacks on that ally also resolve against the
defender's defense; penetrating damage hits the **defender**, not the ally).
There is no generic enemy block since 2026-10-28; a defense whose own effect asks
for an `'enemy'` target still blocks it (the blocked enemy's attacks are forced
onto the blocker; full-coverage AoE unaffected) — kept for the interim cards
awaiting redesign.

Defenses covering the same attack **sum** (*defensa conjunta*): 2+ blockers on
the same enemy, or 2+ guards on the same target (the target's own self-defense
included), form a wall that contests with the **sum** of their defense rolls; a
breach damages the lowest individual roller (the weak link), and on a close
breach (≤ `SKILL_UP_MARGIN`) **all** wall members learn. Extra attacks
(counters) respect walls too. Either way the defender **always also defends
themselves**, rolling their defense dice separately against each incoming
attack. Engine: `Character.guards` + `Character.blockers`, round-scoped,
resolved in round order; `TargetRequirement 'defense'` is the guard prompt (allies, self included).

**Swarmed** (2026-10-29): with n attacks aimed at a body this round (its
pending attacks' targets, AoE included), every defense covering it — a lone
guard or each wall member — rolls n times and keeps the worst
(`contestAttackOnTarget`'s `defenseRolls`). One defense still covers every
attack. Extra attacks thrown by effects are not aimed attacks and roll
normally. Picked by the exact referee (since retired) over seven other rules (the retired NEXT-STEPS.md §56.4–5).

**Every defense card pays off when it blocks** (`intentions.md`: the premium is
what keeps Protect ahead of Aggro). The rider rides `onDefend`, which fires once
per blocked attack for a guard and for every member of a joint wall:
`counter` (riposte, `weapon: true` adds the wielded weapon's flat bonus),
`retaliate_wound` (flat `amount` or rolled `dice`, ignores armour),
`debuff_on_block`, `dot_on_block`, `heal_on_block`, `buff_on_block`;
`onBlockFail` is the mirror seam for cards that pay when the blow gets through
(`buff_on_block_fail`, Berserk's `rage_from_pain`).

**Mur de pedra has LIFE** (`cards/standing-wall.ts`). The wall rolls its `life`
dice when it goes up (its own knob, separate from the dice it defends with —
2d10 of life behind a 4d6 guard) and stores the result in `data.life`; a breach no longer
shatters it — `onStandingGuardBroken` flags `data.breaching` and the status's
own `modifyIncomingDamage` charges that damage to the wall, passing only the
excess to the protected and clearing the status when the stone runs out.

**Focus interrupts.** Cancelled if the actor takes DAMAGE before it resolves; a
hit fully absorbed by armour does NOT interrupt (rule changed 2026-07-18).

**A step** resolves simultaneously (per-step alive/interrupt snapshots) — an
attacker felled earlier in its own step still strikes (fixed 2026-09-23 for
speed ties: a hazard check had made them first-come-first-served); inside a step
people resolve in commit order and AI seats at random (the queue is shuffled
before the sort, so no seat holds priority — this fixed a measured seat bias).

**Fatigue.** `Character.fatigue` is a LEVEL 0-5 (`fatigue.ts`: Fresc, Cansat,
Fatigat, Extenuat, Exhaust, Esgotat), set by the DM — `setFatigue()` from a
`CharacterBuildSpec.fatigue` / `DrawnPartySpec.fatigue`, never by the engine.
The whole mechanic is one line: `getRollBonus()` adds `fatigueRollPenalty()`
(−1 per level), and every attack, defense, extra-attack and heal roll already
routes through it. Cards cost none; `rest()` (a 4h+ rest) clears it. Measured
2026-09-13 (two one-off experiments, since deleted): one
level ≈ one difficulty tier, one-sided penalties SHORTEN fights, symmetric ones
double them — so enemies never carry fatigue (see `intentions.md`). The
balancer prices the party at its fatigue level like any other party input.
The cards the old budget priced above 1 are listed in the retired NEXT-STEPS.md §11 and
carry no cost at all until that is decided. Nobody is ever
action-less: every combatant holds **Cop desesperat** (universal, 1d4 slow
attack, 1 PV self-damage hit or miss — `sets/fantasy/src/players/desperation.ts`), playable
ONLY when nothing else is (the generic `ActionDefinition.lastResort` flag).

**Equipment** (simplified 2026-07-19 to three slots, one item each — no
body-part inventory, no main/off/two-hand). An item gives passive armour, roll bonuses, a **weapon attack modifier** (`attackBonus`;
present = the item is a weapon: bastó +0, espasa lleugera +1 (and +1 to Defensa
rolls, both only at Esgrima 2+ — `bonusRequires`), destral +2, gran destral +4;
shared by every set in `set-common/src/equipment.ts`) and/or
**granted action cards** while equipped (`grantsActions`, `unlockLevel: 0` —
e.g. the shield grants the «Escut de fusta» 2d4 defense card). Weapon-tagged
actions (the `weapon_damage` effect) roll their OWN dice plus the wielded
modifier and REQUIRE a weapon.

**Armour is a small bounded lever** (`intentions.md`: ≤15% of outcome). Only two
armours, cuir (+1) and ferro (+2), worn one at a time. Flat per-hit armour
negates small hits, so keeping it small is what stops it hard-countering
many-small-hits swarms (2026-07-19: it had been secretly assumed to be +2.5, and
was worth +75pp vs hordes).

---

## The encounter balancer (v3, SIMULATED — `simulate.ts`, 2026-08-01)

The balancer does not predict difficulty from constants, it **plays the
encounter**. A full 4v6 combat runs in ~0.8 ms, so a few hundred real combats
price a fight exactly — for the real party, the real armour, the real counts and
the real cards. v2's chain of fitted scalars (a measured `threat` per body, a
count exponent β, a party-strength exponent α, an armour factor, a logistic) is
deleted.

**How a solve works.** It brackets the PV scale by bisection (geometric,
progressive sample sizes), then **fits** the crossing rather than trusting the
last bracket: every evaluation the search made is kept, and a games-weighted
least-squares line through `logit(winrate)` vs scale is inverted at the target.
Bisection alone decides each step from a ±4pp sample, so near the crossing it
decides on noise and its answer random-walks — measured at up to ±4.6pp of
placement error on a lone basilisk, down to ≤1.4pp with the fit. The reported
winrate is then measured over `SOLVE_REPORT_GAMES` (1000, ±1.7pp) because that
one number is what the GM trusts. Below 12 PV a body's integer rounding is worth
more than the noise, so the neighbouring integers are tried too — but ONLY
there: doing it at 43 PV picks lucky samples and added ~10pp of error. A solve
costs ~1-4 s.

### Duration is a constraint, not a report (2026-08-03)

PV is the solver's only lever, and PV buys **durability, not danger**. So when
a composition cannot threaten the party per round, the only way to reach a hard
winrate is to turn the enemies into sponges. Measured over 100 GM-shaped
requests, unconstrained solving produced a median 12-round fight, single-creature
encounters averaging 19 rounds and 235 PV per body, and a peak of **one wolf with
432 PV over 29 rounds**.

Worse, the difficulty those numbers reported was not the creature's. Under the
daily fatigue budget of the time (max 20, since replaced by the DM-assigned
level), a 29-round fight ran past it, after which the only playable card was
Cop desesperat — 1d4, and **2 PV of self-damage per swing**, on a 26 PV hero (1 on 12 before the dice ladder).
Re-measuring with the fatigue ceiling lifted:

| solved encounter | asked | with fatigue | without |
|---|---|---|---|
| 1× wolf @432 PV | 50% | 48% | **100%** |
| 1× spined devil @415 PV | 50% | 52% | **100%** |
| 6× wolf @63 PV | 50% | 51% | 86% |
| 3× basilisk @10 PV (short) | 50% | 54% | 54% |

The sponge fights were never 50/50: the party wins them outright and was being
dragged to a coin flip by exhausting itself. The short-fight control does not
move, which is what makes this causal. (The budget is gone now, so this
particular artifact cannot recur — but a 29-round fight is still not the fight
the number promises, so the duration constraint stays.)

So `solveEncounter` holds `maxAvgRounds` (default `DEFAULT_MAX_AVG_ROUNDS = 6`)
as a hard constraint. Rounds rise monotonically with PV, so the budget is a
ceiling on scale: after solving for winrate, if the fight is too long the solver
bisects **down** to the largest scale that fits and returns that, setting
`durationCapped`. The winrate then comes out EASIER than requested, and honestly
so — the fix is a different composition, never more hit points. The duration
bisection runs on the search seed, so common random numbers still hold.

Consequence worth knowing: within 6 rounds, plain melee bodies cannot be made
dangerous to a competent party at all — every solo creature solves to ~100%
player win. The compositions that still reach a 50% fight are the ones with real
per-round threat (3× basilisk at 10 PV / 3.5 rounds; 6× goblin shaman at 10 PV /
4 rounds). That is a content signal, not a solver defect.

**Invariants — do not break these.**
- Every candidate in a solve shares one seed (COMMON RANDOM NUMBERS, via the
  engine's `withSeed`). This is what makes bisecting a stochastic function
  stable.
- The reported winrate is an INDEPENDENT measurement, never the sample the
  search steered on. Selecting the best of several noisy candidates and
  reporting that sample is winner's curse, ~4pp optimistic.
- `stderr` is inflated ×1.25 over binomial ONLY for a **drawn** party, because
  the redraw per game is what makes games non-iid (measured on the basilisk:
  4.4pp observed vs 3.5pp predicted). An **explicit** party is the same
  characters every game, so it quotes the honest binomial figure.
- PV is an integer lever, so some targets are genuinely unreachable; the solver
  reports what it achieved (`clamped`).

**Speed: a solve must answer in under 3 s** (`sets/fantasy/test/encounter-speed.test.ts`,
four realistic requests on an explicit four-hero party). A GM iterates three or
four times per encounter, so the creator has to feel instant. How it gets there:

- The search is a **generator**, `solveSteps`: it yields each simulation it
  needs as a `SimRequest` and is resumed with the result. `solveEncounter`
  drives it synchronously; `solveEncounterAsync` drives it over a
  `ChunkRunner`, which plays the chunks wherever it likes (the web app's worker
  pool, a test's `worker_threads` pool).
- A simulation is split into **seeded chunks** of `CHUNK_GAMES` fights
  (`chunkJobs` → `playChunk` → `mergeChunks`). Each chunk's seed derives from
  the simulation's seed and the chunk's index, so the serial and parallel
  answers are IDENTICAL (the speed test asserts it) and common random numbers
  still hold.
- Accept/reject checks **stop early** (`aboveTargetAt`, `fitsBudgetAt`): they
  play in blocks and stop once the answer is several standard errors clear of
  the threshold. Only close calls pay the full sample.
- The real-depth refinement asks **one question per step** (`judgeAt`): too
  long, above target or below. Rounds rise with PV, so a clearly-too-long fight
  stops the climb at once instead of the winrate search climbing past the
  budget and the duration walk bisecting back down from the bottom.
- Its bracket **moves** when the answer lies outside it (`VERIFY_MOVES`): the
  depth-0 answer is only a guess at where depth 1 crosses, and bisecting
  inside a bracket that misses the crossing pins to its edge and reports a miss.
- Every seeded real-depth chunk is **played at most once per solve**
  (`decideChunk`): two midpoints can round to the same PV per body.
- Depth-1 fights are ~97% of a solve, so the solve's speed is the AI's speed;
  the engine's roll-bonus sum allocates nothing per call for that reason.

**The AI defines difficulty.** Every number is the winrate of AI play, so AI
quality is balance quality. The balancer plays the one AI at `aiDepth` 1 (see
The AI, below).

**`bulk`** is how much flesh a creature is relative to a 70 kg human:
`bulk = ∛(kg / 70)`, taken from the weight it has in the fantasies it comes from
(goblin 20 kg → 0.66, stone golem 907 kg → 2.35, a Rowling basilisk 3.2 t →
3.57). The solver searches ONE scale and every body gets `scale × bulk`, so a
goblin beside a basilisk is no longer equally durable. It **redistributes only**:
a single-species encounter solves to the same PV whatever its bulk, so bulk can
never make a creature secretly harder. The cube root is deliberate — raw mass
spans 82× and would leave mixed fights as one boss plus confetti.

**API.** `solveEncounter(pool, party, targetWinrate)` takes the composition the
GM wants and solves the PV that hits the target; `generateEncounter` is the
single-creature convenience; `simulateEncounter` scores any composition;
`buildSolvedEncounter` instantiates the result.

### The AI

**There is exactly one AI, with a depth knob.** It lives in the engine
(`ai.ts` + `lookahead.ts`), carries no learned weights and no per-card table, so
adding a card never requires retraining anything — the property an instrument
that prices encounters has to have.

`CombatEngineOptions.aiDepth` is the knob:

- **Depth 0** — score the cards as they stand. Attacks are weighted by
  **expected PV removed** (projected margin damage blended over
  defended/undefended outcomes and armour); content adds its own judgement
  through per-effect `aiWeight` hints and `StatusBehavior.adjustActionWeight`.
  Choice is weighted sampling sharpened by `aiSharpness` (weights^τ, default 2).
  Fast (~4 ms/combat) and blind to what the rest of the round commits.
- **Depth 1** — play the round forward and score the position it leaves
  (`positionScore`: PV differential, bodies standing, fatigue level — hand-written,
  readable weights), SETTLED at the start of the next round (`tempo`: round-start
  effects land, stunned bodies are known, and each side's next-round blows are
  priced — a stun, a delayed blow or a raised ally pay off there; NEXT-STEPS
  §52). Those blows are raw and uncapped: capped at the other side's health, a
  stun or a kill against a horde whose blows already exceeded the party's was
  worth nothing (GOALS.md B16, 2026-11-02). The team is solved JOINTLY by
  iterated best response, which is the only way a defense can be valued next
  to the focus it protects. ~6× the cost, and it beats
  depth 0 head-to-head **70/30** (2026-08-08).
  Production is six rollouts per card, two passes, no pruning (`DEFAULT_LOOKAHEAD`).
  **The model of the other side is FICTITIOUS PLAY with a READ**
  (`fictitiousPlay`, 3 iterations, prior 0.25; 2026-11-03): before
  our team is solved, the opponents' team is solved against the model of us,
  ours against the mix of their answers and the depth-0 odds, three times,
  our answer last. Inside the rollouts the opponents draw from
  that mix (`opponentModel()` exposes it). Fictitious play models a
  rational opponent, and keeps expecting guards from a side that only attacks:
  production against spam fell from 99.7% to 92.8% with it. A READ of the
  opponent (each seat's mix leaning toward the card types it had played this
  fight, the model counting as two plays) brought that back to 99.6% and was
  removed on 2026-11-14 (the user: the AI is never tuned against the dumb
  strategies, CLAUDE.md): it changed nothing against the AI itself (51.5% /
  50.5% / 50.7% ±2 without it against with it, levels 3 / 6 / 10, 600 mirror
  fights each) and existed to lower spam's score (37.8% / 43.5% / 40.4% with
  it, 48.5% / 49.2% / 40.3% without). Until fictitious play the opponents played the depth-0 heuristic, which attacked ~80% of
  the time where the real AI defended half of it: the search planned against
  an enemy that never guards, defended, and never played the cards that pay
  off against a guard — the whole game measured turtled. Puzzle (l)
  guards the case. The opponents' first answer is solved
  against the old model of us: the depth-0 odds, with a card that trails its
  best by about a side's health cut (`opponentSearch`: a foe does not walk
  into a lethal blow it could hide from; the retired NEXT-STEPS.md §52.5). One
  `DecisionMemo` per decision keeps every rollout value by plan and sample and
  every seat's odds, so nothing is computed twice (§52.4).
  Candidates are compared on PAIRED rollouts, and each rollout gives every seat
  its own random stream (`CombatEngine.seatStreamSeed`): on the one shared
  stream, a card that rolls a different number of dice shifts every later roll
  of the round, and the pairing silently stops pairing (the retired NEXT-STEPS.md §29).
- **Depth ≥2** — measured at ~500× depth 1. Offline study only.

`LookaheadOptions.restrictTo` limits the AI to a subset of card types. It is
how the pool's search players held to some card types are built (`simulator` players.ts).


**The balancer prices at depth 1** (`BALANCER_DEPTH` in `simulate.ts`), and the
web app's enemies run at depth 1 too, so a fight plays out at the strength it
was priced for. **The AI's play strength IS the unit of difficulty**: price
against a party that blunders and the encounter feels trivial at a table that
doesn't.

`Character.aiControlled` decides who the engine plays: false for the web app's
human seats (they get prompted for cards and targets), true for enemies (set by
`createEnemyFrom`) and for simulated player teams (`setAIControlled`).
**Targets** are chosen at resolution time (`pickResolveTargets`), seeing what a
human sees after the reveal: take lethal kills, interrupt enemies whose slower
focus is still pending, prefer dangerous and wounded targets, avoid active
guards. Defenses use a guard-vs-block heuristic (guard wounded allies, else
block the scariest enemy whose attack is still pending, else self-guard).
At depth ≥ 1 that rule is only the starting pick: a single-target choice is
**searched** (`searchTargets`) by playing the rest of the round out for each
candidate on paired rollouts (`targetSamples`, 2), and a candidate must beat
the rule's pick outright. Inside rollouts the rule alone aims. Multi-target
choices keep the rule.
Calibration counts draws as ½.

**Deleted 2026-08-08, deliberately:** the distilled lean policy
(`enemies/ai-policy.ts` + its generated `CARD_BIAS`), the learned value model
and its self-play training pipeline (`simulator/ai/`, `train-ai.ts`,
`distil-ai.ts`), and the Aggro/Power/Protect strategy biases. The lean policy
was measured playing no better than random card selection while pricing every
encounter in the game; the strategies were a thumb on the scale pushing
characters toward a card TYPE regardless of position. A creature now differs
from another because its CARDS differ.

## The simulator (`@pimpampum/simulator`, 2026-11-28)

It plays fights, thousands at a time, and remembers them. It knows no set:
a set implements `GameSet` (how to build its heroes, which kits it has and
what each unlocks, its print) and is installed with `useSet`.

**The pool of players** (`players.ts`). A player is a COMPLETE policy: which
card type, which card of that type, which target. Nobody borrows the search
unless it is the search (the owner, 2026-11-28: "the ai search is shared??
shouldnt be"). Each player's TIER is computed from what its rule reads, never
declared and never read off results, which depend on the rules being judged:

| tier | reads | examples |
|---|---|---|
| 0 | nothing | a fixed type per seat, a script by round, fixed odds |
| 1 | its own side | defend when under 35% PV; guard the weakest ally |
| 2 | the table | hit the enemy with least PV; attack when an enemy is low |
| 3 | the opponent's plays | answer last round's plan with its counter; guard whoever is aimed at |
| 4 | everything, and simulates ahead | the search (whole, twice the budget, one step, held to some card types) |

The card types a player may play are read off its rule the same way, so "the
whole hand beats attacks alone" is a comparison between players, too.

**Bouts** (`bouts.ts`). A bout is two corners; a corner is its heroes (a kit
at a level each, cards taken out of or put into the hand) and a player. They
run in child processes on the machine's lanes, in chunks; each chunk is cached
on the set's print, the recipes and the bouts themselves, and a cached chunk
costs no child. A control rule (`reveal`: one corner's cards are shown before
the other chooses) exists for the control games.

**The fight log** (`fightlog.ts`). Per fight: who won, rounds, whether it hit
the cap, and per card how often it was played and how often it felled a fresh
hero that had no answer (fast; through its own guard; or with no roll a guard
could contest; a knockout a slow Focus set up had an answer).

**Kit recipes** (`recipes.ts`). Control kits as data, in a small vocabulary
(plain dice; aim, boost, bane, duo, riposte, blast, lure, nothing), so a child
process can rebuild them.

## The balance measurement (`@pimpampum/balance`, 2026-11-28)

What it answers is the six requirements of `intentions.md`, nothing else.

**One level, three bodies of fights** (`measure()`), four heroes a side, all
at that level:

1. **The pool.** Both corners field the same drawn kits; each is played by a
   pool player. A wide wave (everyone against everyone, randomly paired) finds
   the contenders: the best players at each tier and with each hand. The
   finals set the contenders against each other on fresh fights; the verdicts
   are read there, the best picked on half the finals and read on the other
   half. Read: what each tier adds over the one under it; the best win rate a
   player held to reading nothing can guarantee against one free to read (a
   small game solved on the finals' table); what defenses and Focus add to
   attacks; how long fights between the leading players run.
2. **The kits.** Each corner its own drawn kits and one of the contenders.
   The rating is fitted on who won. Read: each kit under the best contender
   for it, against the field under the same player; the best is chosen with a
   rating fitted on half the fights and read with one fitted on the other.
3. **The cards.** The search plays both corners; each card is left out of a
   hand one time in four. Read: what holding each card is worth (the plain
   sum, uncentred: zero means it adds nothing), and each card's share of what
   its hand is worth.

And over all three: each card's kills with no answer.

**The rating** (`net.ts`). A side is fed as counts (one slot a kit, a player,
a card). Its rating is the plain sum of its members' numbers plus a hidden
layer on the counts (parts that work together); four more outputs give it a
position, and a quarter turn between two positions says what counters what
(swapping sides flips it; a side against itself gets nothing). Lin et al.,
the neural rating and counter tables, with the positions left unsnapped. The
hidden layer's shrinkage is picked on a tenth of the fights held back. On
TensorFlow.js with the WebAssembly backend: no native build. Sides go in as
counts and one matrix product, because a lookup by index was forty times
slower to train through and has no gradient in the WebAssembly backend.

Chosen on 2026-11-28 by predicting 4v4 fights it had not seen (60,000 fights
a level, each side four drawn kits and one of 68 players; gain over the
plain sum in thousandths of a nat a fight):

| model | level 3 | level 6 | level 10 |
|---|---|---|---|
| this network | +72 ±7 | +52 ±6 | +56 ±5 |
| the same, positions snapped to 27 categories | +61 | +46 | +49 |
| plain sum + kit-under-player + mElo | +57 | +43 | +45 |
| mElo, 8 dimensions | +38 | +38 | +37 |
| online Elo | −5 | −6 | −9 |
| Elo-RCC online | −16 to −26 | −15 | −4 |

On control games the plain sum wins on a ladder, mElo and this network on a
cycle between kits, only the networks where two kits are strong together.
These are `balance/test/rating.test.ts` (on drawn data) and the network must
never predict worse than the plain sum.

**Rapid iteration** (`rateKit()`): fresh fights with the changed kit in
them, and only its own numbers in the last full rating re-fitted (a rating is
saved by each set's `balance-report`). On 2026-11-28, from about a thousand
fights it already predicted better than mElo fitted on everything; it never
fully catches a full retrain. Checked on the elements set the same day, each tweak reverted after:
re-rating an unchanged kit reads what the full measurement read (73.0% then
73.2%, 46.1% then 44.9%); Ventada stripped of its speed and push moved the
airbender from 73% to 60% and Ventada from carrying to useless; the
artifex's Bumerang at 4d6 moved the kit from 46% to 77% and made it carry,
crowding four cards into uselessness; the firebender's Mantell de flames
emptied lost the kit nothing at level 3 (Bola de foc doubled in worth in its
place).

**The lights** (`lights.ts`). Each reads one property of the measurement and
names what tripped it; a light is red only when its whole error bar is past
its bar. The bars are the owner's "go with these for now" (2026-11-28). A kit is judged by its distance from the mean of all kits, not from 50%: each is read under the player that suits it best, so all read a little above even. A
set's balance test fails on a red line not listed in its `test/known.ts`, and
on a listed line that no longer trips.

**The control games** (`balance/test/controls-*.slow.test.ts`), each built
so its answer is known: attacking simply wins (smart-beats-dumb red); no
choice exists (red); whom to hit is on the table (reading the table pays);
one corner's cards shown first in a triangle of card types (reading the
opponent pays, the whole hand pays); kits two rungs apart (balanced red on
both ends, green in the middle); a card that does nothing (useless); one card
that is the whole hand (carries); guards only (battles not short); a fast
blow that fells a fresh hero (an unanswerable kill). A control that needs an
argument is not a control.

What the elements set showed on its first 4v4 run of this kind (2026-11-28,
the tier test): reading pays at every level, but only the search pays at
level 10, where fights last two rounds; Focus adds nothing measurable at
levels 3 and 6.

---

## Web app detail

Vue 3 + Vue Router SPA. Combat uses the engine's **step-by-step** API via
`composables/useGame.ts`: setup → card-selection → reveal (with Estat-de-flux
card swaps) → resolving (one action at a time, with mid-resolution target
prompts) → victory. `TargetSelector.vue` supports the defense **dual prompt**
(ally to guard OR enemy to block).

`composables/useActionDisplay.ts` converts actions/equipment to printable-card
props: contest dice under the crossed-swords icon (Atac) or shield icon
(Defensa), an auto-appended "Necessita arma equipada." on weapon cards, and
corner stats for resource costs (càrregues,
pressió). An item whose only mechanics are one granted card renders AS that card
(the shield).

### Routes

`/` (home), `/skills` (printable skill cards), `/objects` (equipment cards),
`/enemies` (creatures + their cards), `/fitxa` (printable character sheet),
`/rules`, plus **two top-level tabs** for fights: **«Grups de jugadors»**
(`/combats/jugadors`) and **«Creador de combats»** (`/combats/creador`).

There is no sub-tab strip and no «Combat contra la IA» tab. The AI fight is not
a destination of its own — it is something the creator *starts* — so it lights
the creator's tab and leaving it returns there. `CombatsView.vue` survives only
as the layout host that hands its height down to the active section (which is
what lets those screens size to the window rather than the viewport); the
`/combats` route tree is kept so existing URLs and redirects still resolve.

- `/combats/creador` — the encounter creator (Jugadors | Enemics | Encontre
  columns). The Jugadors column is the stored party, not abstract knobs.
  Difficulty sits at the top of the Encontre column, above the answer it aims
  at. Each species carries **how many** and at **what level** — level is a LORE
  input (a green scout vs a war-leader), not something the solver optimises. The
  result panel reads back the two numbers the GM tunes against: measured winrate
  and average rounds, with a warning past 6 rounds. The solve runs on a pool of Web Workers
  (`composables/chunkPool.ts`, one per core up to 8, each playing chunks via
  `workers/chunk-worker.ts`); a newer request makes an in-flight solve stale. Two start buttons: **Combat
  contra la IA** and **Combat contra els jugadors**.
- `/combats/jugadors` — the parties, not the fights. Combats are filed under the
  party that fought them, so this is one level up. Each row shows the heroes,
  how many combats and when they last played, plus a way to create a party.
- `/combats/jugadors/grup/:partyId` — one party's page: **its heroes (edited in
  place, the same `<PartyRoster>`) beside its combat history**, with rename and
  delete for the party itself. Opening it **makes that party active**, so the
  creator immediately prices against the table you were just looking at.
  `sense-grup` is the catch-all for combats saved before they were filed, or
  whose party has since been deleted — they stay reachable instead of stranded
  in localStorage, and that view shows no roster. The roster is gated on the
  party actually existing, not merely on the id differing from `sense-grup`, or
  an unknown id would show whichever party happened to be active. A literal
  `grup/` segment keeps this clear of `jugadors/:id`; tracker URLs predate the
  screen and are read aloud at tables, so they do not move.
- `/combats/jugadors/:id` — one combat: a focused screen with its own sticky bar
  and a `← Combats` link back to **its party's** page.
- `/combats/ia` — field the party against an enemy roster and play in browser.
  Arriving from the creator's «Combat contra la IA» the setup screen is
  **skipped**: the creator settled both sides, so `useGame` starts the fight
  immediately (`if (handoff && canStart()) startCombat()`). The setup screen
  still appears when the party is empty, which is where that gets fixed.

`/combats/jugadors/:id/pantalla` (the players' read-only screen) is declared
top-level with `meta.bare` so it gets no chrome at all despite the nested-looking
path. The old `/combat`, `/encounters` and `/tracker/:id` paths redirect into the
new ones.

**Height, not viewport math.** The creator and the AI-combat setup screen fill
the height their host hands down (`main` → `CombatsView` → section) and scroll
only *inside* their columns; nothing measures `100vh` any more (`SetupScreen`'s
old `calc(100vh - 7rem)` broke the moment anything was added above it — which is
precisely what happened, twice). Below 760px each releases the cap
(`height: auto`) and the page scrolls normally.

### The party (entered once, used everywhere)

The GM's players are **one stored thing**, not a form re-filled per screen.
`composables/party.ts` keeps a keyed list of named parties in localStorage under
`pimpampum.party.<id>` (the key scan IS the index, as in `combatTracker.ts`),
with the active one pointed at by `pimpampum.activeParty` — a separate key, or
the prefix scan would swallow it. The store is a **module-level singleton**, so a
hero edited in the creator is already edited in the AI setup.

On the very first visit it seeds a default 4-hero party so the creator works
before anything is typed; everything in it is meant to be overwritten. That seed
fires **once ever**, guarded by `pimpampum.partySeeded` — without the flag,
deleting every party and reloading would conjure the default back, which reads
as the delete having silently failed. **Having no party at all is a valid
state**: `active` is null, and every screen that shows a roster offers to create
one. Deleting a party does NOT delete its combats (they live in
`combatTracker.ts` and are the table's history); they resurface under
«Combats sense grup», and the confirm dialog says so.

**PV is edited inline on the roster row**, not in the modal — it changes every
session and opening the whole character builder to nudge a number was the
cumbersome part. Everything else about a hero (skills, gear, potions) still goes
through `HeroEditor`.

A hero is a `HeroSpec` (name, classCss, iconPath, PV, `skills{id:level}`,
equipment, potions) — the same shape `buildCharacter` takes, converted by
`heroBuildSpec()`. That is what makes the whole thing work: the creator hands
`{ characters: heroes.map(heroBuildSpec) }` to the balancer as an explicit
`PartySpec`, and `useGame` builds the fight from the very same specs, so **the
fight played is the fight priced**.

`components/party/PartyRoster.vue` (party picker + compact hero list +
add/edit/remove) is mounted in BOTH the creator's Jugadors column and the
AI-combat setup's left panel. The full character builder is
`components/party/HeroEditor.vue`, a **modal** — the roster has to fit a narrow
column, so the builder cannot live inline. `useGame` has no
`addPlayer`/`removePlayer`: `playerSpecs` is a computed over the store, and the
handoff from the creator (`pendingEncounter.ts`) carries only the enemies.

### Combat tracker (running a fight at a real table)

**Combat contra els jugadors** mints a random id and opens `/combats/jugadors/:id`
— the GM's screen for a fight played with real dice and printed cards. It shows,
per creature, the **names** of the cards that creature's level unlocks (plus the
cards its gear grants) as a checklist, since the GM plays from the printed deck,
and a **PV tracker per body** (bar, ±1 steppers, editable number). ONLY the
enemies are tracked — the players keep their own sheets at the table — and there
is no round counter.

**Both levels of enemy name are editable.** Each body is renameable, and each
group carries an optional `TrackedGroup.name` the GM sets on the panel heading —
«Els guàrdies del pont» rather than «Goblin», which matters when two groups of
the same creature are in one fight. It is an **override, not a copy**: blank
falls back to the creature's own name through `groupName()`, so renaming a
creature in the catalog still shows through on old sessions. `sessionLabel()`
uses `groupName()`, so the combats list reads back the GM's names. Both inputs
carry a standing dotted underline and a faint fill — the body-name field used to
be fully transparent until hover, which is why nobody could tell it was
editable.

**A body's display name is DERIVED, never stored.** `TrackedBody.name` is
optional and holds only a name the GM typed themselves; absent means "follow the
group", and every screen resolves it through the single `bodyName(group, index)`
helper. That is what makes the GM's tracker and the players' screen incapable of
disagreeing.

The first cut stored the derived name on each body and pushed a group rename
down into the ones "still matching the default". That is exactly the bug class
to avoid: any body whose stored string had drifted from the expected default was
silently skipped, so a rename half-propagated and the players' screen kept the
old name. `loadTrackerSession` now migrates old sessions by deleting body names
that equal the default under either the creature's name or the group's current
name — anything that does not look auto-generated was typed by the GM and is
kept.

The GM's PV steppers are **±5 as well as ±1** (`PvTracker`): one margin
routinely removes 5-8 PV, and clicking − six times per hit is the slow way to
run a table. The ±5 pair is styled as the secondary action so ±1 stays the
default target. The players' screen passes `readonly`, so it shows no steppers
at all.

State lives in `composables/combatTracker.ts`: one `TrackerSession` per id in
localStorage under `pimpampum.tracker.<id>`, written on every edit, so a refresh
never loses a fight. `listTrackerSessions()` key-scans the prefix (no separate
index to drift); `listTrackerSessionsFor(partyId)` narrows to one table.

A session carries `partyId` + a `partyName` snapshot (the name AT THE TIME, so a
renamed or deleted party still reads sensibly). Both are **optional** and the
storage `VERSION` was deliberately NOT bumped: bumping it makes
`loadTrackerSession` reject every existing session, which would delete fights in
progress. Sessions without a `partyId` surface under `sense-grup` instead.

`/combats/jugadors/:id/pantalla` is the same session **read-only** for a second
screen the players watch: `meta.bare` skips the app chrome, and it follows the
GM's tab through the `storage` event (same browser only — there is no backend).
The GM's `revealPV` switch decides what it shows: PV bars with numbers when on,
and when off **only the damage each enemy has taken**, which never leaks how much
it can still absorb.

### Card design / theming

Printable cards are 63×88mm (`components/cards/PrintableCard.vue`, parchment
style in `assets/cards.css`). Each card has a class CSS theme keyed by
`SkillDefinition.classCss` (one `--class-<name>` colour var in `assets/style.css`
plus `.portrait.<name>`/`.mini-card.<name>` rules there, and `.print-card.<name>`
rules in `assets/cards.css` — grep `--class-` for the current set), and an
action-type header colour (`atac-fisic`, `defensa`, `focus`). Icons come from
`packages/web/public/icons/` (game-icons.net, CC BY 3.0), served at `/icons/`.
