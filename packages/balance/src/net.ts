/**
 * THE RATING — a small network rates a whole side, and gives it a position
 * that says what it counters (Lin et al. 2024, the neural rating table and
 * counter table; the positions are left unsnapped, which predicted best).
 *
 *   a side      → its members as counts (one slot a kit, a pool player, a card)
 *   its rating  = the plain sum of its members' numbers
 *               + a hidden layer on the counts (parts that work together)
 *   its vector  = four more outputs of the same layer
 *   a wins      ~ rating(a) − rating(b) + turn(vector(a), vector(b))
 *
 * `turn` is a quarter turn in each pair of vector slots: swapping the sides
 * flips its sign, and a side against itself gets exactly nothing.
 *
 * Chosen on 2026-11-28 for predicting 4v4 fights it had not seen better than
 * the plain sum, mElo, online Elo and Elo-RCC at levels 3, 6 and 10; the
 * games that prove it can find a cycle and a synergy, and finds nothing on a
 * ladder, are this package's slow tests.
 *
 * On TensorFlow.js with the WebAssembly backend (no native build). A side is
 * fed as COUNTS and one matrix product: a lookup by index is forty times
 * slower to train through in the JavaScript backends, and its gradient does
 * not exist in the WebAssembly one.
 *
 * Two networks from different starting weights give slightly different
 * numbers: `seeds` trains several and averages their predictions.
 */
import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-wasm';
import { ELO, fitSum, logLoss, membersOf, seeded, shuffled, type Game } from './rating.js';

const HIDDEN = 24, DIM = 4, EPOCHS = 40, BATCH = 256, RATE = 0.005;
/** How hard the hidden layer is shrunk: tried in turn, the best on held-back fights kept. */
const SHRINKS = [3e-4, 3e-5, 3e-6];

export interface NetOptions {
  members?: readonly string[];
  /** Networks trained from different starting weights and averaged (default 1). */
  seeds?: number;
  /** Passes over the fights (default 40; tests turn it down). */
  epochs?: number;
}

export interface NetFit {
  members: string[];
  /** The fitted chance side a wins, one fight or many at once. */
  predict(g: Pick<Game, 'a' | 'b'>): number;
  predictMany(gs: readonly Pick<Game, 'a' | 'b'>[]): number[];
  /** A side's rating in Elo points (its counters left out: they need an opponent). */
  rate(side: readonly string[]): number;
  /** The same model with ONE member's own numbers re-fitted on `games` and everything else frozen: a changed kit rated again without a full retrain. */
  refit(member: string, games: readonly Game[]): Promise<NetFit>;
  /** The fitted weights as plain data, to be written to disk and loaded again (`loadNet`). */
  save(): SavedNet;
}

/** A fitted rating as plain data: its members, and each network's weights. */
export interface SavedNet { members: string[]; nets: { lin: number[]; w1: number[]; b1: number[]; w2: number[] }[] }

interface Weights { lin: Float32Array; w1: Float32Array; b1: Float32Array; w2: Float32Array }

let ready: Promise<void> | null = null;
function backend(): Promise<void> {
  ready ??= (async () => { await tf.setBackend('wasm'); await tf.ready(); })();
  return ready;
}

/** Sides as a matrix of counts over the members. */
function counts(sides: readonly (readonly string[])[], idx: ReadonlyMap<string, number>, n: number): tf.Tensor2D {
  const m = new Float32Array(sides.length * n);
  sides.forEach((side, r) => { for (const name of side) { const i = idx.get(name); if (i !== undefined) m[r * n + i]++; } });
  return tf.tensor2d(m, [sides.length, n]);
}

/** The model on a set of variables: each side's rating and vector, and the logit of a fight. */
function model(lin: tf.Tensor, w1: tf.Tensor, b1: tf.Tensor, w2: tf.Tensor) {
  const side = (x: tf.Tensor2D) => {
    const out = tf.tanh(x.matMul(w1 as tf.Tensor2D).add(b1)).matMul(w2 as tf.Tensor2D);
    return { rating: out.slice([0, 0], [-1, 1]).add(x.matMul(lin as tf.Tensor2D)).squeeze([1]), vec: out.slice([0, 1], [-1, DIM]) };
  };
  const logits = (a: tf.Tensor2D, b: tf.Tensor2D): tf.Tensor => {
    const A = side(a), B = side(b);
    const turned = tf.concat([B.vec.slice([0, 1], [-1, 1]), B.vec.slice([0, 0], [-1, 1]).neg(), B.vec.slice([0, 3], [-1, 1]), B.vec.slice([0, 2], [-1, 1]).neg()], 1);
    return A.rating.sub(B.rating).add(A.vec.mul(turned).sum(1));
  };
  return { side, logits };
}

interface Trained { weights: Weights }

/**
 * Train from `start` (or from the plain sum and small random weights).
 * `only`: a member index; then only that member's row of `lin` and of `w1`
 * moves, and nothing is shrunk.
 */
async function train(games: readonly Game[], idx: ReadonlyMap<string, number>, n: number, shrink: number, seed: number, epochs: number, start?: Weights, only?: number): Promise<Trained> {
  await backend();
  const rand = seeded(seed);
  const normal = (size: number, scale: number) => Float32Array.from({ length: size }, () => (rand() + rand() + rand() - 1.5) * scale);
  const init: Weights = start ?? (() => {
    const base = fitSum(games, { members: [...idx.keys()] });
    return {
      lin: Float32Array.from([...idx.keys()], m => base.rating[m] / ELO), w1: normal(n * HIDDEN, 0.3), b1: new Float32Array(HIDDEN),
      // The vector outputs start well away from nothing: the counter is a product of two of them, and at nothing its gradient is nothing too.
      w2: Float32Array.from({ length: HIDDEN * (1 + DIM) }, (_, j) => (rand() + rand() + rand() - 1.5) * (j % (1 + DIM) === 0 ? 0.1 : 0.6)),
    };
  })();
  const vars = {
    lin: tf.variable(tf.tensor2d(init.lin, [n, 1])), w1: tf.variable(tf.tensor2d(init.w1, [n, HIDDEN])),
    b1: tf.variable(tf.tensor1d(init.b1), only === undefined), w2: tf.variable(tf.tensor2d(init.w2, [HIDDEN, 1 + DIM]), only === undefined),
  };
  // Frozen re-fit: the variables are the start plus a change that only one member's row lets through.
  const mask = only === undefined ? null : tf.tensor2d(Float32Array.from({ length: n }, (_, i) => (i === only ? 1 : 0)), [n, 1]);
  const fixed = mask ? { lin: tf.tensor2d(init.lin, [n, 1]), w1: tf.tensor2d(init.w1, [n, HIDDEN]) } : null;
  if (mask) { vars.lin.assign(tf.zeros([n, 1])); vars.w1.assign(tf.zeros([n, HIDDEN])); }
  const linOf = () => (mask ? fixed!.lin.add(vars.lin.mul(mask)) : vars.lin);
  const w1Of = () => (mask ? fixed!.w1.add(vars.w1.mul(mask)) : vars.w1);
  const optimizer = tf.train.adam(RATE);
  const batch = mask ? 64 : BATCH;
  for (let e = 0; e < epochs; e++) {
    const order = shuffled(games, rand);
    for (let at = 0; at < order.length; at += batch) {
      const chunk = order.slice(at, at + batch);
      tf.tidy(() => {
        const a = counts(chunk.map(g => g.a), idx, n), b = counts(chunk.map(g => g.b), idx, n);
        const y = tf.tensor1d(chunk.map(g => g.s));
        optimizer.minimize(() => {
          const fitLoss = tf.losses.sigmoidCrossEntropy(y, model(linOf(), w1Of(), vars.b1, vars.w2).logits(a, b));
          return (mask ? fitLoss : fitLoss.add(tf.addN([vars.w1.square().sum(), vars.w2.square().sum()]).mul(shrink / 2))) as tf.Scalar;
        });
      });
    }
  }
  const weights: Weights = { lin: new Float32Array(0), w1: new Float32Array(0), b1: new Float32Array(0), w2: new Float32Array(0) };
  tf.tidy(() => {
    weights.lin = linOf().dataSync() as Float32Array; weights.w1 = w1Of().dataSync() as Float32Array;
    weights.b1 = vars.b1.dataSync() as Float32Array; weights.w2 = vars.w2.dataSync() as Float32Array;
  });
  tf.dispose([vars.lin, vars.w1, vars.b1, vars.w2, ...(mask ? [mask, fixed!.lin, fixed!.w1] : [])]);
  optimizer.dispose();
  return { weights: { lin: Float32Array.from(weights.lin), w1: Float32Array.from(weights.w1), b1: Float32Array.from(weights.b1), w2: Float32Array.from(weights.w2) } };
}

function fitOf(nets: Weights[], members: string[], idx: ReadonlyMap<string, number>): NetFit {
  const n = members.length;
  // Every tensor made while asking is freed once the answer (plain numbers) is out.
  const run = <T>(fn: (m: ReturnType<typeof model>) => T): T[] => nets.map(w => {
    let out!: T;
    tf.tidy(() => { out = fn(model(tf.tensor2d(w.lin, [n, 1]), tf.tensor2d(w.w1, [n, HIDDEN]), tf.tensor1d(w.b1), tf.tensor2d(w.w2, [HIDDEN, 1 + DIM]))); });
    return out;
  });
  const predictMany = (gs: readonly Pick<Game, 'a' | 'b'>[]): number[] => {
    if (!gs.length) return [];
    const each = run(m => Array.from(tf.sigmoid(m.logits(counts(gs.map(g => g.a), idx, n), counts(gs.map(g => g.b), idx, n))).dataSync()));
    return gs.map((_, i) => each.reduce((t, p) => t + p[i], 0) / each.length);
  };
  return {
    members, predictMany,
    save: () => ({ members, nets: nets.map(w => ({ lin: Array.from(w.lin), w1: Array.from(w.w1), b1: Array.from(w.b1), w2: Array.from(w.w2) })) }),
    predict: g => predictMany([g])[0],
    rate: side => run(m => m.side(counts([side], idx, n)).rating.dataSync()[0]).reduce((t, x) => t + x, 0) / nets.length * ELO,
    refit: async (member, games) => {
      const at = idx.get(member);
      if (at === undefined) throw new Error(`measure/net: no member '${member}' to re-fit`);
      const again: Weights[] = [];
      for (let s = 0; s < nets.length; s++) again.push((await train(games, idx, n, 0, 100 + s, 60, nets[s], at)).weights);
      return fitOf(again, members, idx);
    },
  };
}

/** Fit the rating on `games`. */
export async function fitNet(games: readonly Game[], options: NetOptions = {}): Promise<NetFit> {
  const members = options.members ? [...options.members] : membersOf(games);
  const idx = new Map(members.map((m, i) => [m, i]));
  const n = members.length, epochs = options.epochs ?? EPOCHS;
  // The shrinkage is picked on a tenth of the fights held back, then the network is trained on all of them.
  const order = shuffled(games, seeded(1)), cut = Math.floor(order.length * 0.9);
  const head = order.slice(0, cut), tail = order.slice(cut);
  let shrink = SHRINKS[0], best = Infinity;
  if (tail.length >= 50) {
    for (const s of SHRINKS) {
      const trial = fitOf([(await train(head, idx, n, s, 7, epochs)).weights], members, idx);
      const ps = trial.predictMany(tail);
      const l = heldOutLoss(tail, ps);
      if (l < best) { best = l; shrink = s; }
    }
  }
  const nets: Weights[] = [];
  for (let s = 0; s < (options.seeds ?? 1); s++) nets.push((await train(games, idx, n, shrink, 7 + s, epochs)).weights);
  return fitOf(nets, members, idx);
}

/** A rating fitted earlier, from its saved weights. */
export async function loadNet(saved: SavedNet): Promise<NetFit> {
  await backend();
  const idx = new Map(saved.members.map((m, i) => [m, i]));
  return fitOf(saved.nets.map(w => ({ lin: Float32Array.from(w.lin), w1: Float32Array.from(w.w1), b1: Float32Array.from(w.b1), w2: Float32Array.from(w.w2) })), [...saved.members], idx);
}

/** A model's loss on fights it was not fitted on, from its predictions for all of them at once. */
export function heldOutLoss(games: readonly Game[], predictions: readonly number[]): number {
  let i = 0;
  return logLoss(games, () => predictions[i++]);
}
