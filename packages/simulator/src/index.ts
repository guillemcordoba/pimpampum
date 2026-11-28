/**
 * `@pimpampum/simulator` — plays thousands of fights in parallel and caches
 * them: the contract a content set implements, the pool of players (complete
 * strategies, each sorted by what it reads), kit recipes for control games,
 * and the fight runner. Knows no set; takes one with `useSet`.
 */
export * from './gameset.js';
export * from './players.js';
export * from './recipes.js';
export * from './bouts.js';
export * from './fightlog.js';
export { actionPrint, cached, peek, key } from './cache.js';
export { flag, fights, SMOKE } from './games.js';
export { inLanes, lanes } from './lanes.js';
export { isolated } from './isolate.js';
export { pct, stderr, share } from './report.js';
