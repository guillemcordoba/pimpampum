/**
 * WHAT IS KNOWN TO BE RED, and why: a light that trips on one of these keys
 * is printed as known and does not fail the balance test. Every entry is a
 * finding someone has seen and decided to live with for now; it says who and
 * when. A key no longer tripped should be deleted (the test says so).
 */
const FIRST = 'the first 4v4 measurement, 2026-11-28: waiting for the owner (GOALS.md, D1)';

export const KNOWN: Readonly<Record<string, string>> = {
  'L3 balanced airbender': FIRST,
  'L3 card mur-de-pedra hurts': FIRST,
  'L3 card foc-interior useless': FIRST,
  'L3 card rafega-desviadora hurts': FIRST,
  'L3 card escombrada hurts': FIRST,
  'L3 card esquiva-i-traveta useless': FIRST,
  'L3 card pinca-entumidora useless': FIRST,
  'L3 carries earthbender': FIRST,
  'L3 carries airbender': FIRST,
  'L3 carries acrobacia': FIRST,
  'L3 carries artifex': FIRST,
  'L3 carries mestre-del-xi': FIRST,
  'L3 length stalls': FIRST,
  'L6 smart Focus': FIRST,
  'L6 card portes-al-mar useless': FIRST,
  'L6 card armadura-de-terra hurts': FIRST,
  'L6 card esclat-encegador useless': FIRST,
  'L6 card finta-a-contrapeu hurts': FIRST,
  'L6 card brac-mort useless': FIRST,
  'L6 card esquiva-i-traveta hurts': FIRST,
  'L6 card desbloquejar-el-cos useless': FIRST,
  'L6 carries firebender': FIRST,
  'L6 carries airbender': FIRST,
  'L6 carries mestre-del-xi': FIRST,
  'L10 smart reading': FIRST,
  'L10 smart guarantee': FIRST,
  'L10 card llanca-de-gel hurts': FIRST,
  'L10 card mur-de-pedra hurts': FIRST,
  'L10 card incendi useless': FIRST,
  'L10 card llamp useless': FIRST,
  'L10 card anell-de-foc useless': FIRST,
  'L10 card asfixia useless': FIRST,
  'L10 card bardissa-d-acer useless': FIRST,
  'L10 card estocada-fantasma hurts': FIRST,
  'L10 card malabars-a-puntades useless': FIRST,
  'L10 card boa-mecanica useless': FIRST,
  'L10 card toc-de-la-mort useless': FIRST,
  'L10 length short': FIRST,
};
