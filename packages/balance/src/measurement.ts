/**
 * THE MEASUREMENT of a set at one level: three bodies of same-level fights,
 * and what is read off them. The six lights (`lights.ts`) only read this.
 *
 *  1. THE POOL. Both corners field the same drawn kits; each is played by a
 *     pool player (`players.ts`). A wide wave (everyone against everyone,
 *     randomly paired) finds the CONTENDERS: the best players at each tier
 *     and with each hand. The finals then set the contenders against each
 *     other, both ways round, on fresh fights. Most of the wide wave is
 *     blowouts against weak players, which cannot tell two good ones apart;
 *     and a player picked for doing well on some fights does too well on
 *     them. Read on the finals: does reading more beat reading less, does the
 *     whole hand beat attacks alone, how long a fight between good players
 *     runs.
 *  2. THE KITS. Each corner draws its own kits and one of the contenders; the
 *     rating (`net.ts`) is fitted on who won. Read: each kit's strength under
 *     its best contender.
 *  3. THE CARDS. The search plays both corners; each card is left out of a
 *     hand one time in four. Read: what a side gains by holding each card
 *     (the plain sum; zero means it adds nothing).
 *
 * And, over every fight of the three: how often each card felled a fresh
 * hero that had no answer.
 */
import { fight, fightLength, kitFromRecipe, playerOf, players, searchPlayer, theSet, within, type Bout, type BoutLog, type Fighter, type KitRecipe, type Player, type SetRef } from '@pimpampum/simulator';
import { fitNet, loadNet, type NetFit, type SavedNet } from './net.js';
import { ELO, fitSum, seeded, sigmoid, type Game, type SumFit } from './rating.js';

/** The card types a player may be held to, least to most. */
export const HANDS = [
  { name: 'attacks only', allowed: 'A' }, { name: 'attacks and defenses', allowed: 'AD' },
  { name: 'attacks and Focus', allowed: 'AF' }, { name: 'all three', allowed: 'ADF' },
] as const;

/** What a tier reads, in words. */
export const READS = ['nothing', 'its own side', 'the table', 'the opponent\'s plays', 'everything, and simulates ahead'] as const;
/** The highest tier a person at the table can play: the search is left out of "does thinking pay for a player". */
export const PLAYABLE_TIER = 3;

export interface MeasureOptions {
  set: SetRef;
  level: number;
  /** The kits drawn from. */
  kits: readonly string[];
  /** Heroes a corner (default 4). */
  size?: number;
  /** The wide wave's fights; the other bodies are sized from it (default 20,000). */
  fights?: number;
  /** A hero of a kit: control games field theirs on a PV of their own. */
  hero?: (kit: string) => Fighter;
  recipes?: readonly KitRecipe[];
  /** A control rule: one corner's cards are shown before the other chooses. */
  reveal?: boolean;
  /** Fresh corners for each side in the pool's fights (default: both field the same kits). */
  ownKits?: boolean;
  /** Which of the three bodies to play (default all). */
  parts?: readonly ('pool' | 'kits' | 'cards')[];
  seed?: number;
}

/** A gap between two players of the finals, in Elo, with its standard error. */
export interface Gap { from: string; to: string; gain: number; se: number }

export interface PoolReading {
  /** The best player at each tier or below, by key, and their labels. */
  champion: string[];
  label: Record<string, string>;
  /** What each tier adds over the one under it, and the climb from tier 0 to `PLAYABLE_TIER` and to the top. */
  step: Gap[];
  playable: Gap;
  whole: Gap;
  /** The best win rate a player held to tier 0 can guarantee against one free to play any playable tier; and its standard error. Half means the restriction costs nothing. */
  guarantee: { held: number; se: number };
  /** The best player with each of `HANDS`, and what each hand adds over attacks alone. */
  hand: string[];
  handGain: Gap[];
  /** Fights between the leading players: the middle round count and the share that never ended. */
  length: { median: number; stalls: number; fights: number };
}

export interface KitReading { kit: string; best: string; winRate: number; se: number; underSearch: number }
export interface CardReading { card: string; name: string; kit: string; unlock: number; worth: number; se: number }
export interface KillReading { card: string; plays: number; unanswered: number }

export interface Measurement {
  level: number;
  size: number;
  pool?: PoolReading;
  kits?: KitReading[];
  cards?: CardReading[];
  kills: KillReading[];
  fights: number;
  /** The rating fitted on the kits' fights, and the players it was fitted with: what `rateKit` re-fits one kit of. */
  rating?: { model: SavedNet; players: string[] };
}

const FINALS_SHARE = 0.03;

function drawer(seed: number) {
  const rand = seeded(seed);
  return { rand, pick: <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] };
}

function addKills(into: Map<string, [number, number]>, logs: readonly BoutLog[]): void {
  for (const l of logs) for (const [id, [plays, unanswered]] of Object.entries(l.cards)) {
    const t = into.get(id) ?? [0, 0];
    t[0] += plays; t[1] += unanswered;
    into.set(id, t);
  }
}

/** The value, to the row player, of the game whose rows are `rows` of `win` and whose columns are `cols`: the best win rate the rows can guarantee. */
export function guaranteed(win: readonly (readonly number[])[], rows: readonly number[], cols: readonly number[]): number {
  if (!rows.length || !cols.length) return 0.5;
  // Both sides hedge on what the other's average play has cost them; the averages close on the game's value.
  const x = new Array<number>(rows.length).fill(0), y = new Array<number>(cols.length).fill(0);
  const sx = new Array<number>(rows.length).fill(0), sy = new Array<number>(cols.length).fill(0);
  let px = rows.map(() => 1 / rows.length), py = cols.map(() => 1 / cols.length);
  const T = 4000;
  for (let t = 1; t <= T; t++) {
    const eta = 4 / Math.sqrt(t);
    rows.forEach((r, i) => { sx[i] += cols.reduce((u, c, j) => u + win[r][c] * py[j], 0); });
    cols.forEach((c, j) => { sy[j] -= rows.reduce((u, r, i) => u + win[r][c] * px[i], 0); });
    const soft = (s: number[]) => { const top = Math.max(...s.map(v => v * eta)); const e = s.map(v => Math.exp(v * eta - top)); const z = e.reduce((a, b) => a + b, 0); return e.map(v => v / z); };
    px = soft(sx); py = soft(sy);
    px.forEach((v, i) => { x[i] += v / T; }); py.forEach((v, j) => { y[j] += v / T; });
  }
  // The rows' average play against the column that answers it best.
  return Math.min(...cols.map(c => rows.reduce((u, r, i) => u + win[r][c] * x[i], 0)));
}

async function readPool(o: Required<Pick<MeasureOptions, 'set' | 'level' | 'kits' | 'size' | 'fights' | 'hero' | 'seed'>> & MeasureOptions, kills: Map<string, [number, number]>): Promise<{ reading: PoolReading; contenders: Player[]; fights: number }> {
  const pool = players(!!o.reveal);
  const { rand, pick } = drawer(o.seed);
  const corner = (): Fighter[] => Array.from({ length: o.size }, () => o.hero(pick(o.kits)));
  const bout = (x: Player, y: Player, seed: number): Bout => {
    const a = corner(), b = o.ownKits ? corner() : a;
    return { a: { heroes: a, player: x.key }, b: { heroes: b, player: y.key }, seed, ...(o.reveal ? { reveal: true } : {}) };
  };
  const opts = { set: o.set, recipes: o.recipes, chunk: 60 };
  const asGame = (b: Bout, l: BoutLog): Game => ({ a: [b.a.player], b: [b.b.player], s: l.s });

  // The wide wave.
  const wide = Array.from({ length: o.fights }, (_, i) => { const x = pick(pool); let y = pick(pool); while (y === x) y = pick(pool); return bout(x, y, o.seed * 1_000_000 + i); });
  const wideLogs = await fight(wide, opts);
  addKills(kills, wideLogs);
  const all = fitSum(wide.map((b, i) => asGame(b, wideLogs[i])), { members: pool.map(p => p.key) });
  const top = (pred: (p: Player) => boolean, k: number) => pool.filter(pred).sort((x, y) => all.rating[y.key] - all.rating[x.key]).slice(0, k);
  const contenders = [...new Set([...[0, 1, 2, 3, 4].flatMap(t => top(p => p.tier === t, 3)), ...HANDS.flatMap(h => top(p => within(p.types, h.allowed), 3))])];

  // The finals: every pair of contenders, both ways round.
  const each = Math.max(2, 2 * Math.round(o.fights * FINALS_SHARE / 2));
  const finals: Bout[] = [];
  for (const x of contenders) for (const y of contenders) if (x !== y) for (let k = 0; k < each / 2; k++) finals.push(bout(x, y, (o.seed + 500) * 1_000_000 + finals.length));
  const finalLogs = await fight(finals, { ...opts, chunk: 30 });
  addKills(kills, finalLogs);
  const games = finals.map((b, i) => asGame(b, finalLogs[i]));
  const keys = contenders.map(p => p.key);
  // Who is best is picked on half the finals and how far ahead it is read on the other half.
  const pickOn = fitSum(games.filter((_, i) => i % 2 === 0), { members: keys }), readOn = fitSum(games.filter((_, i) => i % 2 === 1), { members: keys });
  const bestOf = (pred: (p: Player) => boolean): string => contenders.filter(pred).sort((x, y) => pickOn.rating[y.key] - pickOn.rating[x.key])[0].key;
  const gap = (from: string, to: string): Gap => (from === to ? { from, to, gain: 0, se: 0 } : { from, to, gain: readOn.rating[to] - readOn.rating[from], se: readOn.seOf({ [to]: 1, [from]: -1 }) });
  const champion = [0, 1, 2, 3, 4].map(t => bestOf(p => p.tier <= t));
  const hand = HANDS.map(h => bestOf(p => within(p.types, h.allowed)));

  // The restricted player: held to tier 0, against one free to play anything a person can.
  const at = new Map(keys.map((k, i) => [k, i]));
  const tally = keys.map(() => keys.map(() => ({ s: 0, n: 0 })));
  games.forEach(g => { const i = at.get(g.a[0])!, j = at.get(g.b[0])!; tally[i][j].s += g.s; tally[i][j].n++; tally[j][i].s += 1 - g.s; tally[j][i].n++; });
  const winOf = (jitter: () => number) => tally.map((row, i) => row.map((c, j) => (i === j || !c.n ? 0.5 : Math.min(1, Math.max(0, c.s / c.n + jitter() * Math.sqrt(Math.max(0.01, (c.s / c.n) * (1 - c.s / c.n)) / c.n))))));
  const idxOf = (pred: (p: Player) => boolean) => contenders.map((p, i) => (pred(p) ? i : -1)).filter(i => i >= 0);
  const rows = idxOf(p => p.tier === 0), cols = idxOf(p => p.tier <= PLAYABLE_TIER);
  const held = guaranteed(winOf(() => 0), rows, cols);
  // Its error bar: the same reading on the table with each cell moved by its own sampling noise.
  const normal = () => rand() + rand() + rand() + rand() - 2;
  const again = Array.from({ length: 12 }, () => guaranteed(winOf(normal), rows, cols));
  const mean = again.reduce((a, b) => a + b, 0) / again.length;

  const leaders = new Set([...keys].sort((x, y) => readOn.rating[y] - readOn.rating[x]).slice(0, 6));
  const between = finalLogs.filter((_, i) => leaders.has(finals[i].a.player) && leaders.has(finals[i].b.player));
  return {
    reading: {
      champion, label: Object.fromEntries(contenders.map(p => [p.key, p.label])),
      step: [1, 2, 3, 4].map(t => gap(champion[t - 1], champion[t])), playable: gap(champion[0], champion[PLAYABLE_TIER]), whole: gap(champion[0], champion[4]),
      guarantee: { held, se: Math.sqrt(again.reduce((t, v) => t + (v - mean) ** 2, 0) / again.length) },
      hand, handGain: HANDS.map((_, h) => gap(hand[0], hand[h])),
      length: { ...fightLength(between), fights: between.length },
    },
    contenders, fights: wide.length + finals.length,
  };
}

/**
 * How strong a kit is under each player, by a fitted rating: "a corner with
 * this kit and drawn partners, played by this player, against a drawn
 * corner", averaged over the same drawn partners and opponents for every kit.
 */
function kitStrength(net: NetFit, kits: readonly string[], size: number, seed: number): (kit: string, p: Player) => number {
  const { pick } = drawer(seed);
  const field = Array.from({ length: 150 }, () => Array.from({ length: size }, () => pick(kits)));
  const partners = Array.from({ length: 40 }, () => Array.from({ length: size - 1 }, () => pick(kits)));
  // The same player on both sides: the kit is compared with the field, with play held equal.
  return (kit, p) => {
    const ps = net.predictMany(partners.flatMap(ps => field.map(f => ({ a: [kit, ...ps, p.key], b: [...f, p.key] }))));
    return ps.reduce((x, y) => x + y, 0) / ps.length;
  };
}

/**
 * Each kit under the best player for it. The best is chosen with `pickNet` and read with `readNet`: fitted on
 * different halves of the fights, a player picked for looking best on some fights does not flatter itself on them.
 */
function readStrength(pickNet: NetFit, readNet: NetFit, sum: SumFit | null, kits: readonly string[], among: readonly Player[], size: number, seed: number, only?: string): KitReading[] {
  const pickUnder = kitStrength(pickNet, kits, size, seed), under = kitStrength(readNet, kits, size, seed);
  const search = among.find(p => p.search === 'whole') ?? among.find(p => p.tier === 4) ?? among[0];
  return (only ? [only] : kits).map(kit => {
    const picked = among.map(p => pickUnder(kit, p)), best = picked.indexOf(Math.max(...picked));
    const by = among.map((p, i) => (i === best ? under(kit, p) : 0));
    // The rating's own error bar is not known; the plain sum's stands in for it. Every side holds the same
    // number of kits, so a kit's number alone is not pinned down, only its distance from the others: the
    // bar is read on that distance, then carried over to a win rate.
    const away: Record<string, number> = Object.fromEntries(kits.map(k => [k, k === kit ? 1 - 1 / kits.length : -1 / kits.length]));
    const se = sum ? by[best] * (1 - by[best]) * (sum.seOf(away) / ELO) : NaN;
    return { kit, best: among[best].label, winRate: by[best], se, underSearch: under(kit, search) };
  });
}

/** Each corner its own drawn kits and one of the players; corner a holds the kit `with_` when it is given. */
function kitBouts(o: Required<Pick<MeasureOptions, 'level' | 'kits' | 'size' | 'hero'>>, among: readonly Player[], n: number, seed: number, with_?: string): { bouts: Bout[]; games: (logs: readonly BoutLog[]) => Game[] } {
  const { pick } = drawer(seed);
  const corner = (forced?: string) => ({ kits: [...(forced ? [forced] : []), ...Array.from({ length: o.size - (forced ? 1 : 0) }, () => pick(o.kits))], player: pick(among) });
  const drawn = Array.from({ length: n }, () => ({ a: corner(with_), b: corner() }));
  return {
    bouts: drawn.map((d, i) => ({ a: { heroes: d.a.kits.map(o.hero), player: d.a.player.key }, b: { heroes: d.b.kits.map(o.hero), player: d.b.player.key }, seed: seed * 1_000_000 + i })),
    games: logs => drawn.map((d, i) => ({ a: [...d.a.kits, d.a.player.key], b: [...d.b.kits, d.b.player.key], s: logs[i].s })),
  };
}

async function readKits(o: Required<Pick<MeasureOptions, 'set' | 'level' | 'kits' | 'size' | 'fights' | 'hero' | 'seed'>> & MeasureOptions, among: readonly Player[], kills: Map<string, [number, number]>): Promise<{ reading: KitReading[]; fights: number; saved: SavedNet }> {
  const { bouts, games: asGames } = kitBouts(o, among, Math.round(o.fights * 0.8), o.seed + 1);
  const logs = await fight(bouts, { set: o.set, recipes: o.recipes, chunk: 30 });
  addKills(kills, logs);
  const games = asGames(logs);
  const members = [...o.kits, ...among.map(p => p.key)];
  const half = (k: number) => games.filter((_, i) => i % 2 === k);
  const [pickNet, readNet] = [await fitNet(half(0), { members }), await fitNet(half(1), { members })];
  const net = await fitNet(games, { members }), sum = fitSum(half(1), { members });
  return { reading: readStrength(pickNet, readNet, sum, o.kits, among, o.size, o.seed + 3), fights: bouts.length, saved: net.save() };
}

async function readCards(o: Required<Pick<MeasureOptions, 'set' | 'level' | 'kits' | 'size' | 'fights' | 'hero' | 'seed'>> & MeasureOptions, kills: Map<string, [number, number]>): Promise<{ reading: CardReading[]; fights: number }> {
  const { rand, pick } = drawer(o.seed + 2);
  const search = searchPlayer('whole').key;
  const cardsOf = (kit: string) => theSet().unlockedActions(kit, o.hero(kit).level).filter(a => !a.lastResort);
  const one = () => {
    const kit = pick(o.kits), cards = cardsOf(kit).map(a => a.id);
    let out = cards.filter(() => rand() < 0.25);
    if (out.length === cards.length) out = out.slice(1);
    return { fighter: { ...o.hero(kit), drop: out }, members: [`kit:${kit}`, ...cards.filter(c => !out.includes(c))] };
  };
  const corner = () => Array.from({ length: o.size }, one);
  const drawn = Array.from({ length: Math.round(o.fights * 0.8) }, () => ({ a: corner(), b: corner() }));
  const bouts: Bout[] = drawn.map((d, i) => ({ a: { heroes: d.a.map(h => h.fighter), player: search }, b: { heroes: d.b.map(h => h.fighter), player: search }, seed: (o.seed + 2) * 1_000_000 + i }));
  const logs = await fight(bouts, { set: o.set, recipes: o.recipes, chunk: 30 });
  addKills(kills, logs);
  const fit = fitSum(drawn.map((d, i) => ({ a: d.a.flatMap(h => h.members), b: d.b.flatMap(h => h.members), s: logs[i].s })), { centre: false, ridge: 1e-2 });
  return {
    reading: o.kits.flatMap(kit => cardsOf(kit).map(a => ({ card: a.id, name: a.name, kit, unlock: a.unlockLevel, worth: fit.rating[a.id] ?? 0, se: fit.se[a.id] ?? Infinity }))),
    fights: bouts.length,
  };
}

/** Measure the installed set at one level. */
export async function measure(options: MeasureOptions): Promise<Measurement> {
  const o = {
    size: 4, fights: 20_000, seed: 100 + options.level, hero: (kit: string): Fighter => ({ kit, level: options.level }),
    ...options,
  };
  const parts = options.parts ?? ['pool', 'kits', 'cards'];
  const kills = new Map<string, [number, number]>();
  const out: Measurement = { level: o.level, size: o.size, kills: [], fights: 0 };
  let contenders: Player[] = players().filter(p => p.tier === 4);
  // Recipe kits are installed where the fights are played (the children); this process asks the set which
  // cards they hold, so it needs them too, or a control kit reads as a kit with no cards.
  const uninstall = (o.recipes ?? []).map(r => theSet().installKit(kitFromRecipe(r)));
  try {
  if (parts.includes('pool')) {
    const pool = await readPool(o, kills);
    out.pool = pool.reading; contenders = pool.contenders; out.fights += pool.fights;
  }
  if (parts.includes('kits')) {
    const k = await readKits(o, contenders, kills);
    out.kits = k.reading; out.fights += k.fights; out.rating = { model: k.saved, players: contenders.map(p => p.key) };
  }
  if (parts.includes('cards')) { const c = await readCards(o, kills); out.cards = c.reading; out.fights += c.fights; }
  } finally {
    for (const off of uninstall) off();
  }
  out.kills = [...kills].map(([card, [plays, unanswered]]) => ({ card, plays, unanswered })).sort((x, y) => y.unanswered / Math.max(1, y.plays) - x.unanswered / Math.max(1, x.plays));
  return out;
}

/** A win rate as Elo points against an even fight. */
export const asElo = (p: number): number => ELO * Math.log(Math.max(1e-6, p) / Math.max(1e-6, 1 - p));
export const asWinRate = (elo: number): number => sigmoid(elo / ELO);

export interface RateKitOptions {
  set: SetRef;
  level: number;
  kits: readonly string[];
  /** The kit that changed. */
  kit: string;
  /** The rating and players of the last full measurement at this level (`Measurement.rating`). */
  rating: { model: SavedNet; players: string[] };
  size?: number;
  /** Fresh fights with the kit in them (default 1,500: about where re-fitting one kit stops improving). */
  fights?: number;
  hero?: (kit: string) => Fighter;
  recipes?: readonly KitRecipe[];
  seed?: number;
}

/**
 * RAPID ITERATION: how strong a changed kit is now, without measuring the set
 * again. Fights with the kit in them are played, and only the kit's own
 * numbers in the rating are re-fitted; everything else stays as the last full
 * measurement left it. On 2026-11-28 a frozen re-fit from about a thousand
 * fights already predicted better than mElo fitted on everything; it never
 * fully catches a full retrain, so a full measurement still follows a run of
 * changes.
 */
export async function rateKit(options: RateKitOptions): Promise<{ before: KitReading; after: KitReading; fights: number }> {
  const o = { size: 4, fights: 1500, seed: 900 + options.level, hero: (kit: string): Fighter => ({ kit, level: options.level }), ...options };
  const among = o.rating.players.map(playerOf);
  const { bouts, games } = kitBouts(o, among, o.fights, o.seed, o.kit);
  const logs = await fight(bouts, { set: o.set, recipes: o.recipes, chunk: 30 });
  const old = await loadNet(o.rating.model);
  const now = await old.refit(o.kit, games(logs));
  return {
    before: readStrength(old, old, null, o.kits, among, o.size, o.seed + 3, o.kit)[0],
    after: readStrength(now, now, null, o.kits, among, o.size, o.seed + 3, o.kit)[0],
    fights: bouts.length,
  };
}
