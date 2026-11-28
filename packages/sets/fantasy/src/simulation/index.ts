/**
 * THE FANTASY SET, as the simulator sees it: how to build its heroes, which
 * kits it has, and its print for the cache. The one place that knows both the
 * content and the simulator, so neither has to know the other.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actionPrint, type CharacterBuildSpec, type GameSet, type SubjectKit } from '@pimpampum/simulator';
import {
  ALL_SKILLS, buildReferenceParty, COMPLEMENTARY_SKILLS, createRegistry, getSkill, PLAYER_PV, registerSkill, standardGear,
  type SkillDefinition, unlockedActions, unregisterSkill,
} from '../index.js';

/** A hero of `skillId` at `level` (its full kit when omitted): the set's PV, and the gear its cards need. */
function hero(name: string, skillId: string, level?: number): CharacterBuildSpec {
  const s = getSkill(skillId);
  if (!s) throw new Error(`set-fantasy/simulation: unknown skill '${skillId}'`);
  const at = Math.max(1, Math.min(s.actions.length, level ?? s.actions.length));
  return {
    name, classCss: s.classCss, iconPath: s.iconPath, category: 'player',
    pv: PLAYER_PV, equipment: standardGear([s], 1), skills: { [s.id]: at },
  };
}

/** A kit given as data, dressed as a skill: the display fields are presentation, filled with placeholders. */
const asSkill = (kit: SubjectKit): SkillDefinition => ({
  id: kit.id, displayName: kit.id, classCss: 'objecte', category: 'player',
  description: 'control', iconPath: '', actions: kit.actions, effects: kit.effects ?? {},
});

/**
 * The code the cards run, not only their data: a card's data names a handler,
 * it cannot say what the handler does. So the print hashes every source file
 * of this set and of the shared one, and any edit to either re-measures.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCES = [path.resolve(HERE, '../../src'), path.resolve(HERE, '../../../shared/src')];
let sourcePrint: string | null = null;
function sources(): string {
  if (sourcePrint) return sourcePrint;
  const h = crypto.createHash('sha1');
  const walk = (root: string, dir: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(root, full);
      // Relative paths: the same content prints the same in every clone and worktree.
      else if (e.name.endsWith('.ts')) { h.update(path.relative(root, full)); h.update(fs.readFileSync(full, 'utf8')); }
    }
  };
  for (const root of SOURCES) walk(root, root);
  sourcePrint = h.digest('hex').slice(0, 16);
  return sourcePrint;
}

export const FANTASY: GameSet = {
  id: 'fantasy',
  registry: createRegistry,
  buildParty: buildReferenceParty,
  hero,
  // A complementary kit (a healer, runes) is not a hero on its own.
  mainKits: ALL_SKILLS.filter(s => !COMPLEMENTARY_SKILLS.has(s.id)).map(s => s.id),
  unlockedActions,
  installKit(kit) {
    const def = asSkill(kit);
    registerSkill(def, false);
    return () => unregisterSkill(def);
  },
  print() {
    return ['fantasy', sources(), ...ALL_SKILLS.map(s => `${s.id}:${s.actions.map(actionPrint).join('|')}`)].join('\n');
  },
};

/** Where a child process finds this set (`SetRef`). */
export const FANTASY_REF = { module: fileURLToPath(import.meta.url), export: 'FANTASY' };
