// Fichas técnicas no estilo do wiki: ataque básico e cada habilidade (alcance, recarga, custo, projétil...).
import { STAT_ICON, ico } from './icons.js';
import { fmt, pct, esc } from './util.js';

const RES_PT = { Mana: 'mana', Energy: 'energia', Fury: 'fúria', Rage: 'fúria', Heat: 'calor', Ferocity: 'ferocidade', Shield: 'escudo', Courage: 'coragem',
  'Blood Well': 'poço de sangue', Flow: 'fluxo', Grit: 'determinação', None: 'sem custo', 'Sem Custo': 'sem custo' };
export const resourcePT = (partype) => RES_PT[partype] || String(partype || '').toLowerCase();

const join = (arr, d = 0) => {
  const v = arr.map((x) => Number(x));
  if (!v.length) return '';
  if (v.every((x) => x === v[0])) return fmt(v[0], d);
  return v.map((x) => fmt(x, d)).join(' / ');
};
const rangeTxt = (arr) => {
  if (!arr.length) return '';
  if (arr.every((x) => x >= 20000)) return 'global';
  return join(arr);
};

/** Linhas "rótulo: valor" da ficha de uma habilidade. */
export function abilityFacts(sl, model) {
  const i = sl.info || {}; const out = [];
  if (sl.cooldown?.some(Boolean)) out.push([ico(STAT_ICON.cooldown, 'Recarga'), 'Recarga', `${join(sl.cooldown.slice(0, sl.maxRank || 1), 2)} s`]);
  if (sl.cost?.some(Boolean)) out.push([ico(STAT_ICON.mana, 'Custo'), 'Custo', `${join(sl.cost.slice(0, sl.maxRank || 1))} ${i.costType || resourcePT(model.dd.partype)}`]);
  if (i.ammo) out.push(['', 'Cargas', `${i.ammo}${i.ammoRecharge?.length ? ` (recarrega em ${join(i.ammoRecharge, 1)} s)` : ''}`]);
  if (i.range?.length) out.push([ico(STAT_ICON.range, 'Alcance'), 'Alcance', rangeTxt(i.range)]);
  if (i.radius?.length) out.push(['', 'Raio', join(i.radius)]);
  if (i.missileSpeed) out.push(['', 'Vel. do projétil', fmt(i.missileSpeed)]);
  if (i.castTime != null && i.castTime > 0) out.push(['', 'Tempo de conjuração', `${fmt(i.castTime, 3)} s`]);
  if (i.channel?.some((x) => x > 0)) out.push(['', 'Canalização', `${join(i.channel, 2)} s`]);
  return out;
}
export const abilityFactsHTML = (sl, model) => {
  const f = abilityFacts(sl, model);
  return f.length ? `<div class="facts">${f.map(([ic, l, v]) => `<span class="fact">${ic}<span class="fl">${l}</span> <b>${v}</b></span>`).join('')}</div>` : '';
};

/** Ficha do ataque básico. */
export function attackFacts(model, critMult = null) {
  const a = model.attackInfo || {}; const s = model.stats;
  const out = [
    [ico(STAT_ICON.range, 'Alcance'), 'Alcance do ataque', fmt(a.range ?? s.attackrange)],
    [ico(STAT_ICON.as, 'Velocidade de ataque'), 'Vel. de ataque base', fmt(s.attackspeed, 3)],
    [ico(STAT_ICON.as, 'Razão'), 'Razão da vel. de ataque', fmt(a.asRatio ?? s.attackspeed, 3)],
    [ico(STAT_ICON.as, 'Por nível'), 'Vel. de ataque por nível', `+${fmt(s.attackspeedperlevel, 2)}%`],
  ];
  if (a.windup != null) out.push(['', 'Preparação do ataque (windup)', pct(a.windup, 2)]);
  if (a.missileSpeed) out.push(['', 'Vel. do projétil', fmt(a.missileSpeed)]);
  if (critMult) out.push([ico(STAT_ICON.critDamage, 'Dano crítico'), 'Dano crítico', pct(critMult, 0)]);
  if (a.acquisition) out.push(['', 'Alcance de aquisição', fmt(a.acquisition)]);
  if (a.selection) out.push(['', 'Raio de seleção', fmt(a.selection)]);
  return out;
}
export const attackFactsHTML = (model, critMult = null) => `<div class="facts">${attackFacts(model, critMult).map(([ic, l, v]) => `<span class="fact">${ic}<span class="fl">${l}</span> <b>${v}</b></span>`).join('')}</div>`;
export { esc };
