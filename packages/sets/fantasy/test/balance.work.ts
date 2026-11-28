/**
 * The elements set measured at one level, in a child process (`isolated`): a
 * measurement runs for many minutes, and a test worker blocked that long is
 * failed by the test runner whatever its assertions say.
 */
import { measure, type Measurement } from '@pimpampum/balance';
import { useSet } from '@pimpampum/simulator';
import { FANTASY, FANTASY_REF } from '../src/simulation/index.js';

export async function measureLevel(level: number, fights: number): Promise<Measurement> {
  useSet(FANTASY);
  return measure({ set: FANTASY_REF, level, kits: FANTASY.mainKits, fights });
}
