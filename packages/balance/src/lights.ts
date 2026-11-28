/**
 * THE SIX LIGHTS — what the game must be, each read off the measurement and
 * each naming what tripped it (the owner, 2026-11-28; `intentions.md`):
 *
 *   1. smart strategies beat dumb strategies
 *   2. classes are balanced
 *   3. cards are not completely useless
 *   4. no single card carries its kit
 *   5. battles are short
 *   6. nobody dies to what they could not stop
 *
 * How the game gets there (the strategy triangle, the dice ladder, PV) is not
 * here: those are knobs, and a knob tested as a requirement makes the
 * measurement circular.
 *
 * A light is red only when its whole error bar is past its bar. The bars are
 * the owner's "go with these for now" of 2026-11-28: provisional.
 */
import { HANDS, PLAYABLE_TIER, READS, asElo, type Measurement } from './measurement.js';

export const BARS = {
  /** 1. The best player a person can follow over the best that reads nothing; the whole hand over attacks alone; each of defenses and Focus added to attacks (Elo). */
  readingPays: 50, handPays: 50, typePays: 25,
  /** 2. A kit under its best player against the field. */
  kitFloor: 0.35, kitCeiling: 0.65,
  /** 3. What holding a card is worth at the first measured level that has it (Elo). */
  cardWorth: 15,
  /** 4. The best card's share of what its kit's hand is worth, up to this level; past it a finisher carrying the hand is the design. */
  carryShare: 0.5, carryUntilLevel: 6,
  /** 5. The middle fight between leading players, in rounds, and fights that never end. */
  minRounds: 3, maxRounds: 6, maxStalls: 0.02,
  /** 6. The share of a card's plays that fell a fresh hero with no answer. */
  unanswered: 0.1, minPlays: 200,
} as const;

export type LightId = 'smart-beats-dumb' | 'balanced' | 'no-useless-card' | 'no-card-carries' | 'short-battles' | 'no-unanswerable-kill';

export interface Light {
  id: LightId;
  name: string;
  /** null: the measurement did not play the fights this light reads. */
  green: boolean | null;
  /** What tripped it, each with a key a set can list as known (`<level> <light> <what>`). */
  tripped: { key: string; text: string }[];
  /** What it read, whether or not anything tripped. */
  read: string[];
}

const pm = (x: number, se: number) => `${x >= 0 ? '+' : ''}${x.toFixed(0)} ±${(2 * se).toFixed(0)}`;
/** A gap between two players; the same player twice: nothing found adds anything. */
const gapText = (g: { from: string; to: string; gain: number; se: number }) => (g.from === g.to ? 'adds nothing' : `${pm(g.gain, g.se)} Elo`);
const share = (p: number) => `${Math.round(100 * p)} in 100`;
/** Is `x` clearly under `bar`: its whole error bar below it? */
const under = (x: number, se: number, bar: number) => x + 2 * se < bar;
const over = (x: number, se: number, bar: number) => x - 2 * se > bar;

export function lights(m: Measurement): Light[] {
  const L = `L${m.level}`;
  const out: Light[] = [];
  const light = (id: LightId, name: string, played: boolean, tripped: Light['tripped'], read: string[]) => out.push({ id, name, green: played ? tripped.length === 0 : null, tripped, read });

  // 1. Smart beats dumb.
  {
    const tripped: Light['tripped'] = [], read: string[] = [];
    const p = m.pool;
    if (p) {
      read.push(`the best player a person can follow over the best that reads nothing: ${pm(p.playable.gain, p.playable.se)} Elo (${p.label[p.playable.to]} over ${p.label[p.playable.from]})`);
      read.push(`the whole hand over attacks only: ${gapText(p.handGain[3])}; defenses added: ${gapText(p.handGain[1])}; Focus added: ${gapText(p.handGain[2])}`);
      read.push(`a player held to reading nothing, against one free to read: wins ${share(p.guarantee.held)} at best (±${Math.round(200 * p.guarantee.se)})`);
      read.push(`the whole hand over attacks only: ${pm(p.handGain[3].gain, p.handGain[3].se)} Elo; defenses added: ${pm(p.handGain[1].gain, p.handGain[1].se)}; Focus added: ${pm(p.handGain[2].gain, p.handGain[2].se)}`);
      if (under(p.playable.gain, p.playable.se, BARS.readingPays)) tripped.push({ key: `${L} smart reading`, text: `reading the fight earns ${pm(p.playable.gain, p.playable.se)} Elo over reading nothing (the bar is ${BARS.readingPays}); the best blind player is "${p.label[p.playable.from]}"` });
      // The same question asked the other way: 50 Elo is about 57 wins in 100, so a blind player who can still guarantee 43 loses too little.
      const barRate = 1 - 1 / (1 + 10 ** (-BARS.readingPays / 400));
      if (over(p.guarantee.held, p.guarantee.se, barRate)) tripped.push({ key: `${L} smart guarantee`, text: `a player who reads nothing can guarantee ${share(p.guarantee.held)} against one who reads (the bar is ${share(barRate)})` });
      if (under(p.handGain[3].gain, p.handGain[3].se, BARS.handPays)) tripped.push({ key: `${L} smart hand`, text: `the whole hand over attacks alone: ${gapText(p.handGain[3])} (the bar is ${BARS.handPays})` });
      for (const [h, word] of [[1, 'defenses'], [2, 'Focus']] as const) {
        if (under(p.handGain[h].gain, p.handGain[h].se, BARS.typePays)) tripped.push({ key: `${L} smart ${word}`, text: `adding ${word} to attacks: ${gapText(p.handGain[h])} (the bar is ${BARS.typePays}); the best with ${HANDS[h].name} is "${p.label[p.hand[h]]}"` });
      }
    }
    light('smart-beats-dumb', 'Smart strategies beat dumb strategies', !!p, tripped, read);
  }

  // 2. Balanced.
  {
    const tripped: Light['tripped'] = [], read: string[] = [];
    // Each kit is read under the player that suits it best, so every kit reads a little above even (2026-11-28:
    // four control kits averaged 56%). Balance is between kits: each is judged by its distance from their mean.
    const kits = m.kits ?? [];
    const mean = kits.reduce((t, k) => t + k.winRate, 0) / Math.max(1, kits.length);
    for (const k of kits) {
      const rel = k.winRate - mean + 0.5;
      read.push(`${k.kit}: wins ${share(k.winRate)} (${share(rel)} against the kits' mean) under its best player (${k.best}), ${pm(asElo(k.winRate), asElo(k.winRate + k.se) - asElo(k.winRate))} Elo; ${share(k.underSearch)} under the search`);
      if (over(rel, k.se, BARS.kitCeiling)) tripped.push({ key: `${L} balanced ${k.kit}`, text: `${k.kit} wins ${share(rel)} against the field, measured from the kits' mean, under its best player (${k.best}); the ceiling is ${share(BARS.kitCeiling)}` });
      if (under(rel, k.se, BARS.kitFloor)) tripped.push({ key: `${L} balanced ${k.kit}`, text: `${k.kit} wins ${share(rel)} against the field, measured from the kits' mean, even under its best player (${k.best}); the floor is ${share(BARS.kitFloor)}` });
    }
    light('balanced', 'Classes are balanced', !!m.kits, tripped, read);
  }

  // 3 and 4. Cards.
  {
    const useless: Light['tripped'] = [], carries: Light['tripped'] = [], readUseless: string[] = [], readCarry: string[] = [];
    const byKit = new Map<string, NonNullable<Measurement['cards']>>();
    for (const c of m.cards ?? []) byKit.set(c.kit, [...(byKit.get(c.kit) ?? []), c]);
    for (const [kit, cards] of byKit) {
      for (const c of cards) {
        if (over(-c.worth, c.se, 0)) useless.push({ key: `${L} card ${c.card} hurts`, text: `${kit}: holding ${c.name} costs its side ${pm(c.worth, c.se)} Elo` });
        else if (c.unlock >= m.level - 3 && under(c.worth, c.se, BARS.cardWorth)) useless.push({ key: `${L} card ${c.card} useless`, text: `${kit}: ${c.name} (level ${c.unlock}) is worth ${pm(c.worth, c.se)} Elo in the hand (the bar is ${BARS.cardWorth})` });
      }
      const sorted = [...cards].sort((x, y) => y.worth - x.worth), best = sorted[0];
      const total = cards.reduce((t, c) => t + Math.max(0, c.worth), 0), rest = total - Math.max(0, best.worth);
      readUseless.push(`${kit}: ${sorted.map(c => `${c.name} ${c.worth.toFixed(0)}`).join(', ')} (±${(2 * best.se).toFixed(0)})`);
      if (total > 0) readCarry.push(`${kit}: ${best.name} is ${share(Math.max(0, best.worth) / total)} of what the hand is worth`);
      // Past half: the best card is clearly worth more than every other card of the hand together.
      const restSe = Math.sqrt(cards.filter(c => c !== best && c.worth > 0).reduce((t, c) => t + c.se ** 2, 0));
      if (m.level <= BARS.carryUntilLevel && total > 0 && best.worth - rest > 2 * Math.hypot(best.se, restSe) && best.worth / total > BARS.carryShare) {
        carries.push({ key: `${L} carries ${kit}`, text: `${kit}: ${best.name} is ${share(best.worth / total)} of what the hand is worth (${best.worth.toFixed(0)} Elo of ${total.toFixed(0)}); the bar is ${share(BARS.carryShare)}` });
      }
    }
    light('no-useless-card', 'Cards are not completely useless', !!m.cards, useless, readUseless);
    light('no-card-carries', 'No single card carries its kit', !!m.cards, carries, m.level <= BARS.carryUntilLevel ? readCarry : [`not judged past level ${BARS.carryUntilLevel}: a finisher carrying the hand is the design`, ...readCarry]);
  }

  // 5. Short battles.
  {
    const tripped: Light['tripped'] = [], read: string[] = [];
    const len = m.pool?.length;
    if (len) {
      read.push(`between the leading players: the middle fight runs ${len.median} rounds, ${share(len.stalls)} never end (${len.fights} fights)`);
      if (len.median > BARS.maxRounds) tripped.push({ key: `${L} length long`, text: `the middle fight between leading players runs ${len.median} rounds (at most ${BARS.maxRounds})` });
      if (len.median < BARS.minRounds) tripped.push({ key: `${L} length short`, text: `the middle fight between leading players is over in ${len.median} rounds (at least ${BARS.minRounds}): too soon for a read to matter` });
      const stallSe = Math.sqrt(Math.max(0.0001, len.stalls * (1 - len.stalls)) / Math.max(1, len.fights));
      if (over(len.stalls, stallSe, BARS.maxStalls)) tripped.push({ key: `${L} length stalls`, text: `${share(len.stalls)} of fights between leading players never end (at most ${share(BARS.maxStalls)})` });
    }
    light('short-battles', 'Battles are short', !!len, tripped, read);
  }

  // 6. No unanswerable kill.
  {
    const tripped: Light['tripped'] = [], read: string[] = [];
    for (const k of m.kills) {
      if (k.plays < BARS.minPlays) continue;
      const rate = k.unanswered / k.plays, se = Math.sqrt(Math.max(0.0001, rate * (1 - rate)) / k.plays);
      if (rate > 0.02) read.push(`${k.card}: ${share(rate)} of ${k.plays} plays felled a fresh hero that had no answer`);
      if (over(rate, se, BARS.unanswered)) tripped.push({ key: `${L} unanswerable ${k.card}`, text: `${k.card} fells a fresh hero with no answer on ${share(rate)} of its plays (at most ${share(BARS.unanswered)})` });
    }
    light('no-unanswerable-kill', 'Nobody dies to what they could not stop', m.kills.length > 0, tripped, read.slice(0, 8));
  }
  return out;
}

/** The lights of a measurement, as lines to print. */
export function report(m: Measurement, known: Readonly<Record<string, string>> = {}): string {
  const lines = [`level ${m.level}, ${m.size} a side, ${m.fights} fights`];
  for (const l of lights(m)) {
    const fresh = l.tripped.filter(t => !(t.key in known));
    lines.push(`  ${l.green === null ? '·  not measured' : l.green ? 'GREEN' : fresh.length ? 'RED  ' : 'known'}  ${l.name}`);
    for (const t of l.tripped) lines.push(`         ${t.key in known ? 'known' : 'RED  '}  ${t.text}${t.key in known ? `  [${known[t.key]}]` : `  {${t.key}}`}`);
    for (const r of l.read) lines.push(`           ${r}`);
  }
  return lines.join('\n');
}
