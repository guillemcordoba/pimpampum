Measure a set's balance and diagnose what is red. Use after any content change (cards, kits, creatures, equipment): a content change is experimental until simulated.

**Argument (optional):** a player kit id (e.g. `/analyze firebender`). With it ($ARGUMENTS), re-rate that kit quickly against the last full measurement; without, measure the whole set.

## Steps

1. Build, and run the fast tier. It must be green before any measurement means anything:
```bash
pnpm test 2>&1 | tail -30
```

2. **One kit changed** (an argument was given): re-rate it against the last full measurement at the level that matters (minutes):
```bash
pnpm --filter @pimpampum/set-elements rate-kit --kit $ARGUMENTS --level 6
```
If it says there is no rating for that level yet, run step 3 for that level first. After a run of changes, do step 3 anyway: a re-fit of one kit never fully catches a full measurement.

3. **The whole set**: the six lights at levels 3, 6 and 10, four heroes a side (tens of minutes; fights are cached by content):
```bash
pnpm --filter @pimpampum/set-elements balance
```
(`--level 6` for one level; `@pimpampum/set-fantasy` for the other set.)

4. Read the report. The six lights are the requirements of `intentions.md` ("What the game must be"):
   1. **Smart beats dumb**: the best strategy a person can follow beats the best that reads nothing; the whole hand beats attacks alone; defenses and Focus each add something.
   2. **Classes are balanced**: each kit, under the best strategy for it, wins between 35 and 65 in 100 against the field.
   3. **No useless card**: a card is worth something in the hand around the level it unlocks, and never costs its side.
   4. **No card carries its kit** (levels 3 to 6).
   5. **Battles are short**: the middle fight between good players runs 3 to 6 rounds; stalls stay rare.
   6. **Nobody dies to what they could not stop.**
   A red line names what tripped it. "known" lines are in the set's `test/known.ts` with who accepted them and when.

5. For each red light, diagnose before proposing: which card, kit or tier, and why (read the card's text and its handler). Explain it as a chain: rule → decision → symptom. Then propose a fix in the order the owner prefers: numbers first (dice, PV, a fatigue cost), a small mechanic second, and anything that changes what a card does goes to the owner as a comment in their design doc, never improvised.

6. The triangle, the dice ladder and PV are knobs, not requirements: change them to make a light green, never test them for their own sake.
