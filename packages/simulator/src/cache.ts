/**
 * CACHING FIGHTS. A body of fights is identical across runs unless the
 * content or the code it depends on changed, which is exactly what a cache key
 * is for. The key is a fingerprint of the set (its own print) and of the rules
 * and the instrument (their source): re-running with nothing changed is free,
 * and any change to how a fight resolves or is measured invalidates
 * everything.
 *
 * CORRECTNESS OVER HIT RATE. A stale cached number is far worse than a slow
 * run. If you are ever unsure, delete the directory: it is pure derived data.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActionDefinition } from '@pimpampum/rules';
import { theSet } from './gameset.js';
import { locked, offLane, tryLock, unlock } from './lanes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CACHE_DIR = path.resolve(HERE, '../../.sim-cache');
/** `SIM_CACHE_DIR` points the cache elsewhere — a test run uses a fresh
 *  empty one, so it never reads an old number yet its warm workers (which
 *  inherit the environment) still share their results with it. Read per call,
 *  like `SIM_NO_CACHE`. */
const cacheDir = (): string => process.env.SIM_CACHE_DIR || DEFAULT_CACHE_DIR;
/** The repo root, from `packages/simulator/{src,dist}`. Once one level too high, the fingerprint hashed "missing" markers and no rules change invalidated a cached number for weeks. */
const REPO = path.resolve(HERE, '../../..');

/** Disable with `SIM_NO_CACHE=1` when you suspect the cache rather than the game.
 *  Read on every call, not once at import: a test setup file that sets it after
 *  its imports have been hoisted must still be obeyed. */
const enabled = (): boolean => process.env.SIM_NO_CACHE !== '1';

function sha(...parts: string[]): string {
  const h = crypto.createHash('sha1');
  for (const p of parts) h.update(p);
  return h.digest('hex').slice(0, 16);
}

/**
 * Everything about a card that changes how a fight goes.
 *
 * Deliberately includes `effects`, serialised whole: a handler's PARAMS are
 * where most balance edits land, and a fingerprint that missed them would hand
 * back numbers for the card as it used to be — the worst failure this module
 * could have.
 */
export function actionPrint(a: ActionDefinition): string {
  // EVERY FIELD BUT THE PRESENTATION ONES, by exclusion rather than by list.
  // A hand-picked list read `dice.bonus` — a field `DiceRoll` does not have
  // (it is `modifier`) — so 2d6 and 2d6+2 printed the same, and it simply
  // lacked `targetCount`, `rollPerTarget`, `isConsumable` and
  // `canReviveTarget`: turning a single-target card into a sweep served the
  // old card's cached numbers. Excluding what cannot change a fight means a
  // field added to the definition tomorrow is fingerprinted without anyone
  // remembering to.
  const { name: _n, description: _d, iconPath: _i, ...rest } = a;
  return JSON.stringify(rest, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y)))
      : v);
}

/**
 * A fingerprint of THE RULES AND THE INSTRUMENT, from their source.
 *
 * Card fingerprints cannot see a change to how a contest resolves, how the AI
 * chooses, how a cell is played or how a shape is solved — and every one of
 * those moves every number in the cache. Hashing the source is blunt and it is
 * right: an edit to any of them invalidates the lot, which is what should
 * happen.
 *
 * Everything that decides a measured fight except the content (which the set
 * prints) is listed here. When the AI once moved to its own package and was
 * left off this list, an AI change served numbers measured with the old AI.
 */
// Not balance: it only composes bouts, and a bout's result is the bout, the set and these packages.
export const FINGERPRINTED = ['rules', 'ai', 'simulator'];

/** Every source file the fingerprint hashes, repo-relative, per package. */
export function fingerprintedSources(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const pkg of FINGERPRINTED) {
    const files: string[] = [];
    const walk = (d: string): void => {
      if (!fs.existsSync(d)) return;
      for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name.endsWith('.ts')) files.push(path.relative(REPO, full));
      }
    };
    walk(path.join(REPO, 'packages', pkg, 'src'));
    // LOUD, never a placeholder: a package the walk cannot find makes the
    // fingerprint a constant, and a constant fingerprint serves every old
    // number as if the rules had never changed.
    if (!files.length) throw new Error(`simulator/cache: no source found for '${pkg}' under ${REPO}/packages — the cache fingerprint would be blind to it.`);
    out[pkg] = files;
  }
  return out;
}

let enginePrintCache: string | null = null;
export function enginePrint(): string {
  if (enginePrintCache) return enginePrintCache;
  const parts: string[] = [];
  for (const [pkg, files] of Object.entries(fingerprintedSources())) {
    parts.push(pkg);
    for (const f of files) parts.push(f, fs.readFileSync(path.join(REPO, f), 'utf8'));
  }
  enginePrintCache = sha(...parts);
  return enginePrintCache;
}

/**
 * Build a cache key from the engine, the SET, and whatever the caller says it
 * depends on.
 *
 * The set id is not optional. Two sets ask structurally identical questions —
 * "the neutral baseline of company row 0 on shape 0" — and without the id in
 * the key the second set to run would be served the first set's answer.
 */
export function key(...parts: string[]): string {
  return sha(enginePrint(), theSet().id, ...parts);
}

/**
 * Read a cached value, or compute and store it.
 *
 * `namespace` keeps unrelated kinds of value apart so a bug in one cannot serve
 * the other.
 */
export function cached<T>(namespace: string, k: string, compute: () => T): T {
  if (!enabled()) return compute();
  const file = path.join(cacheDir(), namespace, `${k}.json`);
  let claim: string | null = null;
  for (;;) {
    const hit = stored<T>(file);
    if (hit) return hit.value;
    const asked = claimOn(file);
    if (asked.state === 'theirs') {
      sleepThrough(asked.claim);
      continue;
    }
    if (asked.state === 'mine') claim = asked.claim;
    break;
  }
  try {
    // Between the miss and the claim, a process that held it may have finished.
    const theirs = claim && stored<T>(file);
    if (theirs) return theirs.value;
    if (claim) claimed.add(claim);
    const value = compute();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Whole or absent: another process may be waiting to read it.
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(value));
      fs.renameSync(tmp, file);
    } catch {
      // An unwritable cache is a performance problem, never a correctness one.
    }
    return value;
  } finally {
    if (claim) {
      claimed.delete(claim);
      try { unlock(claim); } catch { /* it dies with this process */ }
    }
  }
}

/** A corrupt entry is not worth a crash: it reads as missing, and is recomputed and overwritten. */
/** What the cache already holds under `k`, without computing anything: a parent
 *  that farms work out to children asks first, and spawns none for a hit. */
export function peek<T>(namespace: string, k: string): { value: T } | null {
  return enabled() ? stored<T>(path.join(cacheDir(), namespace, `${k}.json`)) : null;
}

function stored<T>(file: string): { value: T } | null {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) as T };
  } catch {
    return null;
  }
}

/**
 * ONE PROCESS COMPUTES AN ENTRY; THE OTHERS WAIT FOR ITS FILE.
 *
 * Several processes measuring at once (a set's balance test and its report)
 * may ask for the same fights. Now the first to miss an entry claims it (a lock file, lanes.ts) and
 * the others sleep until the claim is gone, then read what it wrote; a claimer
 * that died leaves a claim nobody honours.
 *
 * `none`: this process computes unclaimed — it is already computing this very
 * entry further up its own stack, or claims cannot be written at all.
 */
type Claim = { state: 'mine' | 'theirs'; claim: string } | { state: 'none' };

/** The claims this process holds: the entries it is in the middle of computing. */
const claimed = new Set<string>();
/** Beside the lanes, not in the cache: a reboot clears it, and with it every
 *  claim whose dead owner's pid a new process could be wearing. */
const claimsDir = (): string => path.join(process.env.XDG_RUNTIME_DIR ?? os.tmpdir(), 'pimpampum-claims');

function claimOn(file: string): Claim {
  const claim = path.join(claimsDir(), sha(path.resolve(file)));
  if (claimed.has(claim)) return { state: 'none' };
  try {
    fs.mkdirSync(claimsDir(), { recursive: true });
    return { state: tryLock(claim) ? 'mine' : 'theirs', claim };
  } catch {
    return { state: 'none' };
  }
}

const napping = new Int32Array(new SharedArrayBuffer(4));

/**
 * Sleep until the claim's owner is done, WITHOUT THIS PROCESS'S LANE: four
 * kit suites that open on the same calibration had three workers in four
 * asleep on a sibling's claim, each on a lane (2026-11-12: a load of 9 on 24
 * lanes). Except in the middle of an entry of its own: a process that waited
 * for a lane with a claim in hand could be waited on by the lane's holder.
 */
function sleepThrough(claim: string): void {
  const asleep = (): void => {
    for (let nap = 20; locked(claim); nap = Math.min(1000, nap * 2)) Atomics.wait(napping, 0, 0, nap);
  };
  if (claimed.size === 0) offLane(asleep);
  else asleep();
}
