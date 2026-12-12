# Goals

The one list of what is still to do. **The owner** writes and orders it, on
walks; **the goals night run** (`scripts/night/`) works it while the owner sleeps and
opens at most one pull request a morning. Delete an item when it is done.
Findings go into the doc they change (`rules.md`, `intentions.md`,
`ARCHITECTURE.md`) or the commit message, never into a growing log.

Since 2026-11-28 the measurement is the balance package: the six lights of
`intentions.md`, read on 4v4 fights at levels 3, 6 and 10 (`pnpm balance`).
Every number measured before that day came from instruments that are gone
(the cells, the kit gate, the strategy pool, the round table, the referee);
git keeps them.

## Night goals, in order

The night takes the FIRST goal it has not finished, and works only on it. Each
goal states its done-check: something the night can run and read on its own.

1. **Discovery: players the pool does not have yet** (the owner, 2026-11-28:
   "the discovery we can have as an scheduled task for claude"). A light can
   only be as right as the pool: a kit whose best strategy nobody wrote down
   reads weaker than it is, and "dumb play loses" can only be as strict as the
   smart players tried. Each night, write one or a few new rules in
   `simulator/src/players.ts` (`ruleRoster`), at tiers 1 to 3 where the pool
   is thinnest, from what the last report says wins; keep a rule only if,
   played on fresh 4v4 fights against the current best player of its tier on
   the elements set, it is clearly ahead (its whole error bar past zero).
   *Done when:* a night tries at least three candidates and none is kept; it
   stays first until then, and is checked again after any rules or card change.
2. **The cost of a full measurement.** A level of the elements set at full
   size takes tens of minutes, nearly all of it the search players at four a
   side. *Done when:* `pnpm balance` (three levels) finishes in under 30
   minutes on this machine, its numbers unchanged within their error bars
   (cheaper search settings for the pool's search players, fewer of them in
   the wide wave, or smaller chunks for slow bouts).

## Decisions for the owner

- D1. **The first reading of the elements set** (2026-11-28, `pnpm balance`):
  which red lines to accept into `sets/elements/test/known.ts` for now, and
  which to work on. All of them are in `known.ts` for now, so the test is
  green; `pnpm --filter @pimpampum/set-elements balance --saved` prints them.
  Level 10 is the deepest red: the middle fight is over in one round, so
  reading earns nothing. Doubling hero PV there (2026-11-28, a reverted
  experiment) only made it two rounds, with reading still at +6 ±14 Elo and
  defenses adding nothing (−1 ±15): the level-10 blows get past guards, so
  more PV alone does not answer it.
- D2. **The bars of the six lights** are "for now" (the owner, 2026-11-28);
  two the assistant flagged as taste: light 4's half of the hand, and the
  3-round floor on fight length (a requirement the owner did not state).
- D3. **Upgrading a card instead of taking the next one** (the owner's idea,
  2026-11-28). The rating can take it (a hand becomes the members of a side),
  at the cost of many more fights; the useless-card and carries lights would
  read builds. Not started.
- D4. Contingencies from the agent playtests (2026-11-02): hero-vs-hero fights
  at level 10 end on the first reveal; damage that ignores defense (Tempesta
  d'espurnes) makes defending pointless; nothing answers a fast card; a 1v2 is
  hopeless; whether Mantell de flames should burn a Tempesta caster.
- D5. Rulings for `rules.md`, when a redesigned card needs them: the wall rule
  (every card in a holding wall pays its payoff), what "apunta" means for an
  area attack, the end-of-round order.
- D6. Interim defaults: a vanished aim retargets; no slow keyword; Cop
  desesperat is a normal card.
- D7. Armour's price now that speed is gone (default: keep).
- D8. The web app playing the elements set (19 web files import set-fantasy).
- D9. Three choices inside the wall rule (2026-11-13, kept under the
  one-card rule), the assistant's until ruled: the odd point of a shared
  breach goes to the lowest roller; each member of a broken wall takes its own
  armour off its share; an absorbing guard (Berserk's) takes a broken wall's
  damage alone.
- D10. **A defense blocks one attack card** (the owner, 2026-12-12) is in
  the rules and the engine, NOT yet measured: `pnpm balance` before and after
  is the first thing to read (the elements set's `known.ts` was read under
  attacks adding up). The assistant's interim calls, until ruled:
  a defense that no card aimed at when it resolved blocks the first card to
  reach it; a standing wall (Mur de pedra, a dome) and a guard already rolled
  block the first card that reaches them each round; the pool's rule players
  take that same default (a rule reads nothing it does not name), only the
  search's players choose (`pickBlockedCard`); a blocker blocks the blocked
  enemy's card. Cards to look at again under the rule: Remolí (its text says
  "every hero whose blow it holds"), Búnquer and Forma de pop (one defense
  over the party: now one single-target card per body, every area attack), Ràfega desviadora (a turned blow
  can no longer be blocked), the artificer's gadgets (marked as blows from no
  card). The web app has no prompt for a human's block choice yet: a human
  seat's defense blocks the first card to reach it. The audit of every defense
  card's bonus on a hold is still to do.

## Decided, to implement

- **Every card is redesigned** (2026-11-01): the player kits (same skills, 10 cards each), the enemies, the gold cards and the item cards, each from a design doc the user writes (CLAUDE.md, "The user designs each kit"). Pilot: the firebender, from the user's concept doc ("Maestre del foc — conceptes de cartes", https://claude.ai/artifact/2doahvh6T7Rwr3t6YsgkQb).
- **Old cards until their kit is redesigned:** mechanical changes only (no design or balance edits).

## Work, in order

- W1. [M] The fantasy set's balance test reads nothing useful until its kits are redesigned (C1): run `pnpm --filter @pimpampum/set-fantasy balance` once, list what it finds in its `known.ts` with that reason, and come back after each redesigned kit.
- W2. [S] A hero's PV is derived per level, never fixed (intentions.md). The elements table is pinned (2026-11-14, derived on instruments that are gone); when the six lights say a level's fights are too long or too short, derive it again on the balance measurement. The fantasy set's table waits for its redesign.
- W3. [S] `sets/fantasy/test/encounter-speed.test.ts` is red in the fast tier, on `main` too (7–60 s a solve against a 3 s bar, measured 2026-11-28): retune the bar or the test fights with the fantasy redesign (C1).
- W4. [L] Creatures onto the dice ladder (the user, 2026-11-02; revised 2026-11-03): creature cards rolled by the card's level like the players', and the encounter balancer solving each group's level and PV — count stays the DM's input.
- W5. [M] The AI under-plays the Focus stuns (Trampa de gel, Remolí) and Esquerda though they are often the best play: the balance measurement shows where the search plays a kit below its best player; a fix gets a generic puzzle in `ai/test/puzzles.test.ts`, and is never aimed at a dumb strategy's score.
- W6. [M] The benders, finished card by card with the user (DESIGN.md has each table).
- W7. [M–L] The round as a first-class value (one prompt loop, no public `roundPrepared`, no seat remapping).
- W8. [S] Card legality from one rules source.
- W9. [S] Check the web app in a real browser.
- W10. [M–L] 4v4 rounds from 12 s toward 5 s in the web app.
- W11. [S] `skillLevelBonus` in the rules is used by nothing since the calibration copies went: delete it with its test.

## Waits for the card migration (real cards are frozen)

- C1. Redesign kit by kit, firebender first: the user's design doc → mechanics and dice on the ramp (`intentions.md`) → implement, statuses from the rules' kinds (`applyKind`) or priced bespoke → `/analyze` and tuning → one fresh `card-taste` read → the results into the user's doc. Along the way: the `harm`/`bodyOut` marks onto `harmful`, the duplicated `status-behaviors.ts` into `sets/shared`, delete the enemy-block machinery, and the unpriced statuses listed in `sets/shared/test/status-pricing.test.ts`.
- C5. Elements questions: the unagi as boss or creature (needs a cards-per-round seam), the Cop i fuga ★ text, the shirshu and the puppeteer alone.
- C6. The 80 gold cards, redesigned with the rest (`sets/shared/DESIGN.md`).
- C7. Toc de la mort's rule, re-decided after the redesign.
