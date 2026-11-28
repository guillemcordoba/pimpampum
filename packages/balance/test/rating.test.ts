/**
 * The rating maths on fights drawn from a model whose answer is known, before
 * any real fight is played: the plain sum recovers a ladder; the network
 * finds a cycle and a synergy the sum cannot hold, and nothing on a ladder.
 */
import { describe, expect, it } from 'vitest';
import { ELO, fitNet, fitSum, heldOutLoss, logLoss, seeded, sigmoid, type Game } from '../src/index.js';

/** 2v2 fights from true numbers (Elo), plus whatever `extra` says a pairing or a side is worth. */
function draw(truth: Record<string, number>, n: number, seed: number, extra: { counter?: (x: string, y: string) => number; together?: (side: string[]) => number } = {}): Game[] {
  const rand = seeded(seed), ms = Object.keys(truth);
  const pick = () => ms[Math.floor(rand() * ms.length)];
  return Array.from({ length: n }, () => {
    const a = [pick(), pick()], b = [pick(), pick()];
    let z = a.reduce((t, m) => t + truth[m], 0) - b.reduce((t, m) => t + truth[m], 0);
    if (extra.counter) for (const x of a) for (const y of b) z += extra.counter(x, y);
    if (extra.together) z += extra.together(a) - extra.together(b);
    return { a, b, s: rand() < sigmoid(z / ELO) ? 1 : 0 };
  });
}

const split = (games: Game[]): [Game[], Game[]] => [games.filter((_, i) => i % 5 !== 0), games.filter((_, i) => i % 5 === 0)];

describe('the plain sum', () => {
  const ladder = { k1: -200, k2: -100, k3: 0, k4: 100, k5: 200, twin: 0 };
  const fit = fitSum(draw(ladder, 6000, 7));

  it('recovers a ladder, inside its own error bars', () => {
    for (const [m, r] of Object.entries(ladder)) expect(Math.abs(fit.rating[m] - r), m).toBeLessThan(4 * fit.se[m] + 5);
  });

  it('rates twins the same, and says how sure it is of a difference', () => {
    const gap = Math.abs(fit.rating.k3 - fit.rating.twin), se = fit.seOf({ k3: 1, twin: -1 });
    expect(gap).toBeLessThan(3 * se);
    expect(se).toBeGreaterThan(0);
    expect(se).toBeLessThan(fit.se.k3 + fit.se.twin);
  });

  it('is not fooled by an uneven schedule', () => {
    // `hard` is as strong as `plain` and only ever meets the two strongest members.
    const rand = seeded(3), truth: Record<string, number> = { weak: -150, plain: 0, hard: 0, strong: 150, top: 250 };
    const others = ['weak', 'plain', 'strong', 'top'];
    const games: Game[] = Array.from({ length: 6000 }, () => {
      const a = rand() < 0.3 ? 'hard' : others[Math.floor(rand() * 4)];
      const b = a === 'hard' ? ['strong', 'top'][Math.floor(rand() * 2)] : others[Math.floor(rand() * 4)];
      return { a: [a], b: [b], s: rand() < sigmoid((truth[a] - truth[b]) / ELO) ? 1 : 0 };
    });
    const f = fitSum(games);
    expect(Math.abs(f.rating.hard - f.rating.plain)).toBeLessThan(3 * f.seOf({ hard: 1, plain: -1 }));
  });
});

describe('the network', () => {
  const quick = { epochs: 15 };

  it('on a ladder predicts unseen fights as well as the plain sum, no worse', async () => {
    const [train, test] = split(draw({ k1: -200, k2: -100, k3: 0, k4: 100, k5: 200 }, 4000, 11));
    const net = await fitNet(train, quick), sum = fitSum(train);
    expect(heldOutLoss(test, net.predictMany(test))).toBeLessThan(logLoss(test, sum.predict) + 0.01);
  });

  it('finds a cycle the plain sum cannot hold', async () => {
    const beats: Record<string, string> = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
    const counter = (x: string, y: string) => (beats[x] === y ? 150 : beats[y] === x ? -150 : 0);
    const [train, test] = split(draw({ rock: 0, paper: 0, scissors: 0, plain: 0 }, 5000, 12, { counter }));
    const net = await fitNet(train, quick), sum = fitSum(train);
    expect(heldOutLoss(test, net.predictMany(test))).toBeLessThan(logLoss(test, sum.predict) - 0.03);
    expect(net.predict({ a: ['rock', 'rock'], b: ['scissors', 'scissors'] })).toBeGreaterThan(0.7);
    expect(net.predict({ a: ['rock', 'rock'], b: ['paper', 'paper'] })).toBeLessThan(0.3);
  });

  it('finds two members that are only strong together', async () => {
    const together = (side: string[]) => (side.includes('x') && side.includes('y') ? 400 : 0);
    const [train, test] = split(draw({ x: 0, y: 0, p: 0, q: 0, r: 0 }, 5000, 13, { together }));
    const net = await fitNet(train, quick), sum = fitSum(train);
    expect(heldOutLoss(test, net.predictMany(test))).toBeLessThan(logLoss(test, sum.predict) - 0.02);
    // Part of what the pair is worth sits in the vectors, which need an opponent to be read; the rating alone must still show it clearly.
    expect(net.rate(['x', 'y']) - net.rate(['x', 'x'])).toBeGreaterThan(40);
  });

  it('re-fits one member with everything else frozen', async () => {
    const truth = { k1: -200, k2: -100, k3: 0, k4: 100, moved: 0 };
    const before = await fitNet(draw(truth, 4000, 14), quick);
    // `moved` got 300 points stronger; only fights with it in them are played again.
    const after = draw({ ...truth, moved: 300 }, 4000, 15).filter(g => g.a.includes('moved') || g.b.includes('moved'));
    const again = await before.refit('moved', after);
    expect(again.rate(['moved', 'k3']) - before.rate(['moved', 'k3'])).toBeGreaterThan(150);
    expect(Math.abs(again.rate(['k1', 'k2']) - before.rate(['k1', 'k2']))).toBeLessThan(1);
  });
});
