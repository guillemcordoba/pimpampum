/** Where a level's last full measurement is kept (its rating among it): beside the simulator's cache, as derived data. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const measurementFile = (set: string, level: number): string => path.join(process.env.SIM_CACHE_DIR || path.join(REPO, '.sim-cache'), 'measurements', `${set}-L${level}.json`);
