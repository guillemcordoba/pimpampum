/**
 * HOW MANY FIGHTS A SCRIPT PLAYS, and why every script must let you say
 * "two": a script nobody can run cheaply is one nobody runs, and one nobody
 * runs breaks in silence. Read the sample size through here, never a
 * hard-coded number; a smoke run turns it down to nothing.
 */

/** The value after a command-line flag (`--level 6`), or undefined. */
export function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** The sample size, from `--fights`, then `FIGHTS`, then the script's own default (sized by the claim it makes, not by what is quick). */
export function fights(fallback: number): number {
  const n = Number(flag('--fights') ?? process.env.FIGHTS ?? fallback);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** A smoke run: does every slow test and script still execute, at a size that measures nothing. */
export const SMOKE = process.env.SIM_SMOKE === '1';
