/**
 * `@pimpampum/simulator/testing` — A SMALL SYNTHETIC SET, so the simulator
 * and the balance measurement are verified without the content they judge:
 * every card is plain dice, the only handler is a heal, and control kits
 * (kit recipes) are installed into it for the length of a test.
 */
import {
  ActionType, type ActionDefinition, type Character, createCharacter, DiceRoll, EffectRegistry,
  EquipmentSlot, type EquipmentDefinition, random, type EffectHandler,
} from '@pimpampum/rules';
import { actionPrint } from './cache.js';
import { isExplicitParty, type CharacterBuildSpec, type GameSet, type PartySpec, type SubjectKit } from './gameset.js';

function card(kit: string, i: number, name: string, type: ActionType, dice: string, over: Partial<ActionDefinition> = {}): ActionDefinition {
  return { id: `${kit}-${i}`, name, skillId: kit, unlockLevel: i, actionType: type, dice: DiceRoll.parse(dice), effects: [], description: '', iconPath: '', ...over };
}
const A = ActionType.Atac, D = ActionType.Defensa, F = ActionType.Focus;

const HEAL = 'syn-heal';
const HANDLERS: Record<string, EffectHandler> = {
  [HEAL]: {
    getTargetRequirement: () => 'ally',
    onResolve(ctx) {
      const amount = ctx.action.dice?.roll() ?? 0;
      for (const t of ctx.targets ?? []) ctx.engine.heal(t, amount);
    },
  },
};

interface Kit { id: string; actions: ActionDefinition[] }

const KITS: Kit[] = [
  { id: 'brawler', actions: [card('brawler', 1, 'Jab', A, '2d6'), card('brawler', 2, 'Guard', D, '2d6'), card('brawler', 3, 'Smash', A, '3d6'), card('brawler', 4, 'Sweep', A, '2d6', { targetCount: 99 })] },
  { id: 'duelist', actions: [card('duelist', 1, 'Thrust', A, '2d6'), card('duelist', 2, 'Parry', D, '3d6'), card('duelist', 3, 'Lunge', A, '4d6')] },
  { id: 'medic', actions: [card('medic', 1, 'Patch', F, '2d4', { effects: [{ type: HEAL }] }), card('medic', 2, 'Cover', D, '2d6')] },
];

/** Every combatant always holds a last-resort card, as in any real set. */
const DESPERATE: ActionDefinition = {
  id: 'syn-desperate', name: 'Desperate', skillId: 'syn', unlockLevel: 0, actionType: A,
  dice: new DiceRoll(1, 4), lastResort: true, effects: [], description: '', iconPath: '',
};
const LEATHER: EquipmentDefinition = { id: 'syn-leather', name: 'Leather', slot: EquipmentSlot.Armor, passiveArmor: 1, rollBonuses: [], iconPath: '', description: '' };

const kits = new Map(KITS.map(k => [k.id, k]));
const PLAYER_PV = 12;

const actionsAt = (kitId: string, level: number): ActionDefinition[] => kits.get(kitId)?.actions.filter(a => a.unlockLevel <= level) ?? [];

function buildCharacter(spec: CharacterBuildSpec): Character {
  return createCharacter({
    name: spec.name, classCss: 'syn', pv: spec.pv, skills: spec.skills,
    actions: [...Object.entries(spec.skills).flatMap(([id, level]) => actionsAt(id, level)), DESPERATE],
    equipment: (spec.equipment ?? []).map(id => (id === LEATHER.id ? LEATHER : undefined)).filter((e): e is EquipmentDefinition => !!e),
    category: spec.category ?? 'player',
  });
}

function hero(name: string, kitId: string, level?: number): CharacterBuildSpec {
  const kit = kits.get(kitId);
  if (!kit) throw new Error(`synthetic set: no kit '${kitId}'`);
  return { name, pv: PLAYER_PV, skills: { [kitId]: Math.max(1, Math.min(kit.actions.length, level ?? kit.actions.length)) }, equipment: [LEATHER.id], category: 'player' };
}

function buildParty(spec: PartySpec): Character[] {
  if (isExplicitParty(spec)) return spec.characters.map(buildCharacter);
  return Array.from({ length: Math.max(1, spec.count) }, (_, i) => {
    const kit = KITS[Math.floor(random() * KITS.length)];
    return buildCharacter({ ...hero(`${spec.prefix ?? 'Heroi '}${i + 1}`, kit.id, typeof spec.levels === 'number' ? spec.levels : spec.levels[0]), pv: spec.pv ?? PLAYER_PV });
  });
}

function registry(): EffectRegistry {
  const r = new EffectRegistry();
  for (const [type, h] of Object.entries(HANDLERS)) r.register(type, h);
  return r;
}

export const SYNTHETIC: GameSet = {
  id: 'synthetic',
  registry,
  buildParty,
  hero,
  mainKits: ['brawler', 'duelist', 'medic'],
  unlockedActions: actionsAt,
  installKit(subject: SubjectKit) {
    const kit: Kit = { id: subject.id, actions: subject.actions };
    kits.set(kit.id, kit);
    return () => { kits.delete(kit.id); };
  },
  print() {
    const handlers = Object.entries(HANDLERS).map(([t, h]) => `${t}:${Object.values(h).map(f => String(f)).join(';')}`);
    return ['synthetic', ...[...kits.values()].map(k => `${k.id}:${k.actions.map(actionPrint).join('|')}`), ...handlers].join('\n');
  },
};
