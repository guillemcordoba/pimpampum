/**
 * Verified on the synthetic set and on kit recipes, never on the content it
 * judges; and on a cache of its own, so a test never reads an old number.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import { useSet } from '@pimpampum/simulator';
import { SYNTHETIC } from '@pimpampum/simulator/testing';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'simulator-cache-'));
process.env.SIM_CACHE_DIR = dir;
delete process.env.SIM_NO_CACHE;
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
useSet(SYNTHETIC);
