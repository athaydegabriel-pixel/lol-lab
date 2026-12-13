// Feitiços de invocador: valores lidos do arquivo "shared" do jogo de cada patch (CommunityDragon).
import { dataValues, makeSource, evalCalc } from './calc.js';
import { lerpLevel } from './util.js';

/** O que cada feitiço faz no cálculo. Os sem efeito numérico (Flash, Fantasma…) só aparecem na escolha. */
export const SUMMONER_FX = {
  SummonerDot: { effect: 'damage', calc: 'TooltipTrueDamageCalculation', fallback: (L) => 50 + 20 * L, label: 'dano verdadeiro em 5s + Feridas Dolorosas' },
  SummonerBarrier: { effect: 'shield', calc: 'ShieldStrength', fallback: (L) => lerpLevel(100, 460, L), label: 'escudo' },
  SummonerHeal: { effect: 'heal', calc: 'TotalHeal', fallback: (L) => lerpLevel(80, 318, L), label: 'cura' },
  SummonerExhaust: { effect: 'exhaust', dv: 'DamageReduction', fallback: () => 35, label: 'reduz o dano causado pelo alvo' },
};

/** Fonte de fórmulas de um feitiço a partir do shared.bin (ou null se o patch não tiver). */
function spellSource(sharedBin, key) {
  const rec = sharedBin?.[`Shared/Spells/${key}`]?.mSpell;
  if (!rec) return null;
  return makeSource({ name: key, dv: dataValues(rec), calcs: rec.mSpellCalculations || {} });
}

/**
 * Valor numérico de um feitiço para um lado (nível do dono).
 * Retorna { kind, value, grievous, est, note }.
 */
export function summonerValue(key, side, sharedBin) {
  const fx = SUMMONER_FX[key];
  if (!fx) return null;
  const src = spellSource(sharedBin, key);
  const L = side.level;
  let value; let est = false; let note = '';
  if (src) {
    const ctx = { rank: 1, level: Math.min(L, 18), me: side.stats, statNames: side.statNames, stacks: 0, isRanged: side.model.isRanged };
    const r = fx.dv ? { v: Number([].concat(src.dv[fx.dv.toLowerCase()] ?? [])[1] ?? NaN), est: false } : evalCalc(src, fx.calc, ctx);
    value = r.v; est = !!r.est;
  }
  if (!Number.isFinite(value) || value === 0) {
    value = fx.fallback(L); est = true; note = 'valor aproximado: este patch não tem o arquivo do feitiço no CommunityDragon';
  }
  let grievous = 0;
  if (key === 'SummonerDot') {
    const g = src ? [].concat(src.dv.grievousamount ?? [])[1] : undefined;
    grievous = Number.isFinite(g) ? g : 0.4;
  }
  if (fx.effect === 'exhaust') value /= 100;
  return { kind: fx.effect, value, grievous, est, note };
}
