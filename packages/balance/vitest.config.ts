import { defineProject } from 'vitest/config';
import { tiers } from '../../vitest.shared.js';

export default defineProject(tiers('balance', { setupFiles: ['./test/setup.ts'] }));
