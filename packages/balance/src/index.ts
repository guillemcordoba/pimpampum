/**
 * `@pimpampum/balance` — is the game balanced? A body of 4v4 fights from the
 * simulator, one rating fitted on who won (a network that rates a whole side
 * and what it counters, over the plain sum it must beat), and six lights
 * read off them: the six requirements of intentions.md.
 */
export * from './rating.js';
export * from './net.js';
export * from './measurement.js';
export * from './lights.js';
