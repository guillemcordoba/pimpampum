import { defineProject } from 'vitest/config';
import { tiers } from '../../vitest.shared.js';

export default defineProject(tiers('simulator', { setupFiles: ['./test/setup.ts'] }));
