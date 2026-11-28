/**
 * THE PLAIN SUM — every member of a side (a kit, the pool player, a card in a
 * hand) gets one number; a side is the sum of its members; the chance a side
 * wins depends only on the difference of the two sums. Fitted on all the
 * fights at once (a logistic regression: Bradley-Terry with summed teams), so
 * the order of the fights cannot matter and every number has an error bar.
 *
 * It is not the model the measurement reads (that is `net.ts`, which also
 * holds what a sum cannot: parts that work together, sides that counter each
 * other). It is what that model starts from and must never do worse than: on
 * 2026-11-28 a network that silently failed to train was only caught because
 * this simpler fit was predicting better than it.
 *
 * Numbers are in Elo points: 100 is about 64 wins in 100, 200 about 76.
 */

/** One fight as a rating reads it: each side's members (one listed twice counts twice) and side a's score. */
export interface Game { a: string[]; b: string[]; s: number }

export const ELO = 400 / Math.LN10;
export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const clamp = (p: number): number => Math.min(1 - 1e-9, Math.max(1e-9, p));

/** A small seeded generator: orders, splits and starting weights must repeat. */
export function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function membersOf(games: readonly Game[]): string[] {
  return [...new Set(games.flatMap(g => [...g.a, ...g.b]))].sort();
}

/** The mean log loss of a prediction over fights: how surprised it is, lower is better (a coin scores 0.693). */
export function logLoss(games: readonly Game[], predict: (g: Game) => number): number {
  let t = 0;
  for (const g of games) { const p = clamp(predict(g)); t -= g.s * Math.log(p) + (1 - g.s) * Math.log(1 - p); }
  return t / Math.max(1, games.length);
}

function invert(A: number[][]): number[][] {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    if (Math.abs(d) < 1e-12) throw new Error('measure/rating: the fit is singular');
    for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map(row => row.slice(n));
}

export interface SumOptions {
  /** The members, when some may not appear in the fights given. */
  members?: readonly string[];
  /** What pins a number the fights leave free (logit units). */
  ridge?: number;
  /** false: numbers are left where the fit put them, zero meaning "adds nothing" (cards in a hand); default: centred on the members' mean. */
  centre?: boolean;
}

export interface SumFit {
  members: string[];
  /** Each member's number in Elo points, and its standard error. */
  rating: Record<string, number>;
  se: Record<string, number>;
  /** The fitted chance side a wins. */
  predict(g: Pick<Game, 'a' | 'b'>): number;
  /** The standard error (Elo) of a weighted sum of members' numbers: a difference's error bar is not the two bars added. */
  seOf(weights: Record<string, number>): number;
}

export function fitSum(games: readonly Game[], options: SumOptions = {}): SumFit {
  const members = options.members ? [...options.members] : membersOf(games);
  const n = members.length, ridge = options.ridge ?? 1e-3;
  const idx = new Map(members.map((m, i) => [m, i]));
  const rows = games.map(g => {
    const row = new Map<number, number>();
    for (const m of g.a) { const i = idx.get(m); if (i !== undefined) row.set(i, (row.get(i) ?? 0) + 1); }
    for (const m of g.b) { const i = idx.get(m); if (i !== undefined) row.set(i, (row.get(i) ?? 0) - 1); }
    return row;
  });
  const w = new Array<number>(n).fill(0);
  let H: number[][] = [];
  for (let iter = 0; iter < 60; iter++) {
    const grad = new Array<number>(n).fill(0);
    H = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let g = 0; g < games.length; g++) {
      let z = 0;
      for (const [c, v] of rows[g]) z += w[c] * v;
      const p = sigmoid(z), r = games[g].s - p, v2 = p * (1 - p);
      for (const [c, v] of rows[g]) { grad[c] += r * v; for (const [d, u] of rows[g]) H[c][d] += v2 * v * u; }
    }
    for (let c = 0; c < n; c++) { grad[c] -= ridge * w[c]; H[c][c] += ridge; }
    const inv = invert(H);
    let step = 0;
    for (let c = 0; c < n; c++) {
      let d = 0;
      for (let k = 0; k < n; k++) d += inv[c][k] * grad[k];
      // Damped: a member that never lost must not run away in one step.
      d = Math.max(-3, Math.min(3, d));
      w[c] += d;
      step = Math.max(step, Math.abs(d));
    }
    if (step < 1e-7) break;
  }
  const cov = invert(H);
  const centre = options.centre !== false;
  const mean = centre ? w.reduce((a, b) => a + b, 0) / Math.max(1, n) : 0;
  const covMeanRow = (i: number): number => cov[i].reduce((a, b) => a + b, 0) / n;
  const covMean = centre ? Array.from({ length: n }, (_, i) => covMeanRow(i)).reduce((a, b) => a + b, 0) / n : 0;
  const rating: Record<string, number> = {}, se: Record<string, number> = {};
  members.forEach((m, i) => {
    rating[m] = (w[i] - mean) * ELO;
    se[m] = Math.sqrt(Math.max(0, centre ? cov[i][i] - 2 * covMeanRow(i) + covMean : cov[i][i])) * ELO;
  });
  const z = (g: Pick<Game, 'a' | 'b'>): number => {
    let t = 0;
    for (const m of g.a) { const i = idx.get(m); if (i !== undefined) t += w[i]; }
    for (const m of g.b) { const i = idx.get(m); if (i !== undefined) t -= w[i]; }
    return t;
  };
  return {
    members, rating, se,
    predict: g => sigmoid(z(g)),
    seOf: weights => {
      const at = Object.entries(weights).map(([m, v]) => [idx.get(m), v] as const).filter((x): x is readonly [number, number] => x[0] !== undefined);
      let v = 0;
      for (const [i, a] of at) for (const [j, b] of at) v += a * b * cov[i][j];
      return Math.sqrt(Math.max(0, v)) * ELO;
    },
  };
}
