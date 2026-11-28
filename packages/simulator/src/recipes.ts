/**
 * KIT RECIPES — control kits as data. A measurement is checked on kits whose
 * answer is known from how they are built (a ladder a rung apart, a card that
 * does nothing, three kits that beat each other in a circle). Fights run in
 * child processes, and a kit is code, so what crosses the boundary is a
 * recipe: a list of cards in a small vocabulary, rebuilt on the other side.
 *
 * Deliberately crude. A control whose own answer needs an argument is not a
 * control (playtest `control-kits.ts`).
 */
import { ActionType, DiceRoll, type ActionDefinition, type EffectHandler, type StatusBehavior } from '@pimpampum/rules';
import type { SubjectKit } from './gameset.js';

export interface RecipeCard {
  type: 'A' | 'D' | 'F';
  dice?: string;
  /**
   * aim      a Focus after which the holder's next attack OF THIS KIT adds `fxDice`
   * boost    a Focus after which the holder's attack rolls add the mean of `fxDice` for two rounds, whatever kit the attack is from
   * bane     an attack that adds `fxDice` against a hero of the kit `other` (several: comma-separated)
   * duo      an attack that adds `fxDice` while an ally of the kit `other` stands
   * riposte  a Defense that, when it holds, hits the attacker back for `fxDice`, past any guard
   * blast    a Focus that takes its `dice` off an enemy, past any guard
   * lure     a Focus whose status prices itself at a third of a body a play and does nothing
   * noop     nothing at all
   */
  fx?: 'aim' | 'boost' | 'bane' | 'duo' | 'riposte' | 'blast' | 'lure' | 'noop';
  fxDice?: string;
  other?: string;
  fast?: boolean;
}

export interface KitRecipe { id: string; cards: RecipeCard[] }

const AIMED = 'recipe-aimed';

/** The kit a recipe describes: card `i` is `<id>-<i>` and unlocks at level `i`. */
export function kitFromRecipe(recipe: KitRecipe): SubjectKit {
  const effects: Record<string, EffectHandler> = {};
  const aims = recipe.cards.some(c => c.fx === 'aim');
  if (aims) {
    effects[`${recipe.id}-strike`] = {
      modifyAttack(ctx) {
        const dice = ctx.source.getStatus(AIMED)?.data?.dice as string | undefined;
        if (!dice || !ctx.attackMods) return;
        ctx.attackMods.extraDamageDice.push(DiceRoll.parse(dice));
        ctx.source.clearStatus(AIMED);
      },
    };
  }
  const actions = recipe.cards.map((c, i): ActionDefinition => {
    const own = `${recipe.id}-${i + 1}`;
    const fx: { type: string }[] = [];
    const add = (name: string, handler: EffectHandler) => { effects[`${own}-${name}`] = handler; fx.push({ type: `${own}-${name}` }); };
    if (c.type === 'A' && aims) fx.push({ type: `${recipe.id}-strike` });
    const extra = c.fxDice ? DiceRoll.parse(c.fxDice) : null;
    switch (c.fx) {
      case 'aim': {
        // Priced as the blow's mean share of a body, the currency the evaluator reads.
        const behavior: StatusBehavior = { positionValue: ref => extra!.average() / Math.max(1, ref.holder.maxPV) };
        add('aim', { onResolve(ctx) { ctx.source.setStatus(AIMED, 1, -1, { dice: c.fxDice }, behavior); } });
        break;
      }
      case 'boost': {
        const bonus = Math.round(extra!.average());
        const behavior: StatusBehavior = { attackRollOfHolder: () => bonus, positionValue: ref => bonus / Math.max(1, ref.holder.maxPV) };
        add('boost', { onResolve(ctx) { ctx.source.setStatus(`${own}-boost`, bonus, 2, undefined, behavior); } });
        break;
      }
      case 'bane':
        add('bane', { modifyAttack(ctx) { if (ctx.target && ctx.attackMods && c.other!.split(',').some(k => ctx.target!.getSkillLevel(k) > 0)) ctx.attackMods.extraDamageDice.push(extra!); } });
        break;
      case 'duo':
        add('duo', {
          modifyAttack(ctx) {
            const partner = ctx.engine.alliesOf(ctx.source, true).some(a => a !== ctx.source && a.isAlive() && a.getSkillLevel(c.other!) > 0);
            if (partner && ctx.attackMods) ctx.attackMods.extraDamageDice.push(extra!);
          },
        });
        break;
      case 'riposte':
        add('riposte', { onDefend(ctx) { if (ctx.target?.isAlive()) ctx.engine.performExtraAttack(ctx.source, ctx.target, extra!, { ignoreDefense: true, label: `${ctx.source.name} riposte` }); } });
        break;
      case 'blast':
        add('blast', {
          getTargetRequirement: () => 'enemy',
          onResolve(ctx) {
            const t = ctx.targets[0];
            if (t?.isAlive() && ctx.action.dice) ctx.engine.applyPvLoss(t, ctx.engine.rollDiceFor(ctx.source, ctx.action.dice), ctx.source);
          },
        });
        break;
      case 'lure': {
        // A card the search keeps wanting and should not: its status is worth more each play and does nothing.
        const behavior: StatusBehavior = { positionValue: ref => 0.35 * ref.entry.value };
        add('lure', { onResolve(ctx) { ctx.source.setStatus(`${own}-lure`, ctx.source.getStatusValue(`${own}-lure`) + 1, -1, undefined, behavior); } });
        break;
      }
      default:
    }
    return {
      id: own, name: `${c.type}${i + 1}`, skillId: recipe.id, unlockLevel: i + 1,
      actionType: c.type === 'A' ? ActionType.Atac : c.type === 'D' ? ActionType.Defensa : ActionType.Focus,
      ...(c.dice ? { dice: DiceRoll.parse(c.dice) } : {}), ...(c.fast ? { fast: true } : {}),
      effects: fx, description: '', iconPath: '',
    } as ActionDefinition;
  });
  return { id: recipe.id, actions, effects };
}

/** A card's id in a recipe's kit. */
export const recipeCard = (kit: string, index: number): string => `${kit}-${index}`;
