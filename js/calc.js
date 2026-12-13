// Motor de cálculo: fórmulas do jogo (GameCalculation do CommunityDragon), atributos por nível e mitigação.
import { cmpPatch, clamp, lerpLevel } from './util.js';

/* ------------------------------------------------------------------ *
 * Códigos de atributo usados nas fórmulas (mStat).
 * No patch 15.7 a Riot inseriu um atributo novo no meio da lista e tudo
 * do código 5 em diante andou uma posição (ex.: Resist. Mágica 5 -> 6).
 * Conferido nos dados: Leona W usa 5 até o 15.6 e 6 a partir do 15.7.
 * ------------------------------------------------------------------ */
const OLD_STATS = ['ap', 'armor', 'ad', 'as', 'as', 'mr', 'ms', 'critChance', 'critDamage', 'cdr', 'haste',
  'maxHp', 'currentHp', 'missingHpPct', null, 'lifesteal', 'omnivamp', 'physvamp', 'magicPen', 'magicPenPct',
  'magicPenPct', null, 'lethality', 'armorPenPct', 'armorPenPct', 'lethality', 'tenacity', 'range', 'hpRegen', 'resRegen'];
const NEW_STATS = [...OLD_STATS.slice(0, 5), null, ...OLD_STATS.slice(5)];

export function statTable(patchShort) {
  return cmpPatch(patchShort, '15.7') >= 0 ? NEW_STATS : OLD_STATS;
}

export const STAT_LABELS = {
  ap: 'Poder de Habilidade', armor: 'Armadura', ad: 'Dano de Ataque', as: 'Velocidade de Ataque', mr: 'Resistência Mágica',
  ms: 'Velocidade de Movimento', critChance: 'Chance de Crítico', critDamage: 'Dano Crítico bônus', haste: 'Aceleração de Habilidade',
  maxHp: 'Vida máxima', currentHp: 'Vida atual', lethality: 'Letalidade', armorPenPct: '% Pen. de Armadura', magicPen: 'Pen. Mágica',
  magicPenPct: '% Pen. Mágica', lifesteal: 'Roubo de Vida', omnivamp: 'Vampirismo Universal', tenacity: 'Tenacidade', mana: 'Mana',
  range: 'Alcance', hpRegen: 'Regen. de Vida', hp: 'Vida', adaptive: 'Força Adaptativa',
};

/* ---------------------------- valores de dados ---------------------------- */

/** Junta os "DataValues" de uma habilidade, item ou runa num mapa nome(minúsculo) -> valor ou lista por nível. */
export function dataValues(rec) {
  const m = {};
  if (!rec) return m;
  const arr = rec.DataValues || rec.mDataValues || rec.dataValues;
  if (Array.isArray(arr)) {
    for (const x of arr) {
      const n = String(x.name ?? x.mName ?? '').toLowerCase();
      if (!n) continue;
      m[n] = x.values ?? x.mValues ?? x.mValue ?? x.value ?? 0;
    }
  }
  const ea = rec.mEffectAmount;
  if (ea && !Array.isArray(ea) && typeof ea === 'object') {
    for (const [k, v] of Object.entries(ea)) m[k.toLowerCase()] = v;
  }
  return m;
}

const at = (v, rank) => (Array.isArray(v) ? (v[clamp(rank, 0, v.length - 1)] ?? 0) : (v ?? 0));

/** Busca sem diferenciar maiúsculas. */
/** Hash FNV-1a 32 bits do nome em minúsculas: é como o jogo guarda nomes "escondidos" como {b1f09313}. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  const s = String(str).toLowerCase();
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function findKey(obj, name) {
  if (!obj || !name) return undefined;
  if (name in obj) return name;
  const low = String(name).toLowerCase().replace(/^\{|\}$/g, '');
  const direct = Object.keys(obj).find((k) => k.toLowerCase().replace(/^\{|\}$/g, '') === low);
  if (direct !== undefined) return direct;
  // nome com hash: procura a chave cujo nome legível gera o mesmo hash
  if (/^\{[0-9a-f]{8}\}$/i.test(String(name))) return Object.keys(obj).find((k) => !k.startsWith('{') && fnv1a(k) === low);
  return undefined;
}

/**
 * Uma "fonte" de fórmulas: habilidade, item ou runa.
 * src = { dv, calcs, effectAmount, name, refs(nome) -> outra fonte }
 */
export function makeSource({ name, dv, calcs, effectAmount, refs, dd }) {
  return { name, dv: dv || {}, calcs: calcs || {}, effectAmount: effectAmount || null, refs: refs || (() => null), dd: dd || null };
}

/**
 * Avalia a fórmula `calcName` da fonte com o contexto.
 * ctx = { rank, level, me:{base,total}, statNames, stacks, isRanged }
 * Retorna { v, pct, est, notes:Set }
 */
export function evalCalc(src, calcName, ctx, notes = new Set(), depth = 0) {
  if (depth > 12) { notes.add('fórmula circular'); return { v: 0, pct: false, est: true, notes }; }
  let est = false;
  const k = findKey(src.calcs, calcName);
  if (k === undefined) {
    const dk = findKey(src.dv, calcName);
    if (dk !== undefined) return { v: at(src.dv[dk], ctx.rank), pct: false, est: false, notes };
    notes.add(`fórmula "${calcName}" não encontrada`);
    return { v: 0, pct: false, est: true, notes, missing: true };
  }
  const c = src.calcs[k];
  const T = c.__type || '';
  const flag = () => { est = true; };

  const stat = (code, formula) => {
    const name = ctx.statNames[code ?? 0];
    if (!name) { notes.add(`atributo desconhecido (código ${code})`); flag(); return 0; }
    if (name === 'missingHpPct') { notes.add('depende da vida perdida do próprio campeão'); flag(); return ctx.me.total.missingHpPct ?? 0; }
    const tot = ctx.me.total[name] ?? 0;
    const base = ctx.me.base[name] ?? 0;
    if (formula === 1) return base;
    if (formula === 2) return tot - base;
    return tot;
  };
  const dvv = (n) => {
    const dk = findKey(src.dv, n);
    if (dk === undefined) { notes.add(`valor "${n}" ausente`); flag(); return 0; }
    return at(src.dv[dk], ctx.rank);
  };
  const lvl = clamp(ctx.level, 1, 18);

  const part = (p) => {
    if (!p) return 0;
    const t = p.__type || '';
    switch (t) {
      case 'NamedDataValueCalculationPart': return dvv(p.mDataValue);
      case 'NumberCalculationPart': return p.mNumber ?? 0;
      case 'StatByCoefficientCalculationPart': return (p.mCoefficient ?? 0) * stat(p.mStat, p.mStatFormula);
      case 'StatByNamedDataValueCalculationPart': return dvv(p.mDataValue) * stat(p.mStat, p.mStatFormula);
      case 'StatBySubPartCalculationPart': return part(p.mSubpart) * stat(p.mStat, p.mStatFormula);
      case 'ByCharLevelInterpolationCalculationPart': return lerpLevel(p.mStartValue ?? 0, p.mEndValue ?? 0, lvl);
      case 'ByCharLevelFormulaCalculationPart': { const vals = p.values || p.mValues || []; return vals[lvl] ?? vals[vals.length - 1] ?? 0; }
      case 'ByCharLevelBreakpointsCalculationPart': {
        let v = p.mLevel1Value ?? 0;
        let per = p.mInitialBonusPerLevel ?? p['{02deb550}'] ?? 0;
        const bps = p.mBreakpoints || [];
        for (let L = 2; L <= lvl; L++) {
          const bp = bps.find((b) => (b.mLevel ?? 2) === L);
          if (bp) {
            v += bp.mAdditionalBonusAtThisLevel ?? bp['{d5fd07ed}'] ?? 0;
            const np = bp.mBonusPerLevelAtAndAfter ?? bp['{57fdc438}'];
            if (np != null) per = np;
          }
          v += per;
        }
        return v;
      }
      case 'SumOfSubPartsCalculationPart': return (p.mSubparts || []).reduce((s, x) => s + part(x), 0);
      case 'ProductOfSubPartsCalculationPart': return part(p.mPart1) * part(p.mPart2);
      case 'EffectValueCalculationPart': {
        const ea = src.effectAmount;
        const row = Array.isArray(ea) ? ea[(p.mEffectIndex ?? 1) - 1] : null;
        if (!row) { flag(); notes.add('valor de efeito antigo ausente'); return 0; }
        return at(row.value, ctx.rank);
      }
      case 'BuffCounterByCoefficientCalculationPart':
        flag(); notes.add('depende de acúmulos (campo "Acúmulos")');
        return (ctx.stacks ?? 0) * (p.mCoefficient ?? 0);
      case 'BuffCounterByNamedDataValueCalculationPart':
        flag(); notes.add('depende de acúmulos (campo "Acúmulos")');
        return (ctx.stacks ?? 0) * dvv(p.mDataValue);
      case 'AbilityResourceByCoefficientCalculationPart': {
        const tot = ctx.me.total.mana ?? 0; const base = ctx.me.base.mana ?? 0;
        const val = p.mStatFormula === 2 ? tot - base : p.mStatFormula === 1 ? base : tot;
        return (p.mCoefficient ?? 0) * val;
      }
      case 'ClampSubPartsCalculationPart': {
        let v = (p.mSubparts || []).reduce((s, x) => s + part(x), 0);
        if (p.mFloor != null) v = Math.max(v, p.mFloor);
        if (p.mCeiling != null) v = Math.min(v, p.mCeiling);
        return v;
      }
      case '{ee18a47b}': // interpolação por nível entre dois valores nomeados
        return lerpLevel(dvv(p.StartDataValue), dvv(p.EndDataValue), lvl);
      default: {
        flag(); notes.add(`parte de fórmula não reconhecida (${t || 'sem tipo'})`);
        if (p.mFormulaParts) return p.mFormulaParts.reduce((s, x) => s + part(x), 0);
        if (p.mSubparts) return p.mSubparts.reduce((s, x) => s + part(x), 0);
        if (p.mSubpart) return part(p.mSubpart);
        if (p.mDataValue) return dvv(p.mDataValue);
        if (p.mNumber != null) return p.mNumber;
        return 0;
      }
    }
  };

  let v = 0; let pctFlag = !!c.mDisplayAsPercent;
  if (T === 'GameCalculationModified') {
    const r = evalCalc(src, c.mModifiedGameCalculation, ctx, notes, depth + 1);
    est = est || r.est;
    v = r.v * (c.mMultiplier ? part(c.mMultiplier) : 1);
    pctFlag = pctFlag || r.pct;
  } else if (T === 'GameCalculationConditional') {
    const req = c.mConditionalCalculationRequirements?.__type;
    let use = c.mDefaultGameCalculation;
    if (req === 'IsRangedCastRequirement') use = ctx.isRanged ? c.mConditionalGameCalculation : c.mDefaultGameCalculation;
    else { flag(); notes.add('fórmula condicional: usado o caso padrão'); }
    const r = evalCalc(src, use, ctx, notes, depth + 1);
    est = est || r.est; v = r.v; pctFlag = pctFlag || r.pct;
  } else {
    if (T !== 'GameCalculation') { if (!c.mFormulaParts) { flag(); notes.add(`tipo de fórmula ${T}`); } }
    v = (c.mFormulaParts || []).reduce((s, x) => s + part(x), 0);
    if (c.mMultiplier) v *= part(c.mMultiplier);
    if (c.mRangedMultiplier && ctx.isRanged) v *= part(c.mRangedMultiplier);
  }
  return { v, pct: pctFlag, est, notes };
}

/* ---------------------------- atributos ---------------------------- */

export const growth = (base, per, lvl) => base + per * (lvl - 1) * (0.7025 + 0.0175 * (lvl - 1));

const EMPTY = () => ({ hp: 0, mana: 0, ad: 0, ap: 0, armor: 0, mr: 0, asPct: 0, critChance: 0, critDamage: 0, lethality: 0, armorPenPct: 0,
  magicPen: 0, magicPenPct: 0, haste: 0, msFlat: 0, msPct: 0, lifesteal: 0, omnivamp: 0, tenacity: 0, hpRegen: 0, adaptive: 0 });

export const emptyBonus = EMPTY;

export function addBonus(a, b, mult = 1) {
  for (const [k, v] of Object.entries(b)) if (typeof v === 'number') a[k] = (a[k] ?? 0) + v * mult;
  return a;
}

/**
 * Atributos completos de um lado do painel.
 * model: modelo do campeão; bonus: soma de itens/runas/fragmentos/estados.
 */
export function computeStats(model, level, bonus, opts = {}) {
  const s = model.stats || model.dd.stats;
  // Até o nível 18 a curva é a oficial; 19 e 20 (missão do topo, 2026) seguem a mesma curva (estimado).
  const L = clamp(level, 1, 20);
  const base = {
    hp: growth(s.hp, s.hpperlevel, L),
    mana: growth(s.mp, s.mpperlevel, L),
    ad: growth(s.attackdamage, s.attackdamageperlevel, L),
    armor: growth(s.armor, s.armorperlevel, L),
    mr: growth(s.spellblock, s.spellblockperlevel, L),
    ms: s.movespeed,
    range: s.attackrange,
    ap: 0, critChance: 0, critDamage: 0, haste: 0, lethality: 0, armorPenPct: 0, magicPen: 0, magicPenPct: 0,
    lifesteal: 0, omnivamp: 0, tenacity: 0, hpRegen: growth(s.hpregen, s.hpregenperlevel, L),
  };
  const b = { ...EMPTY(), ...bonus };

  // Força adaptativa: vira Dano de Ataque se o bônus de DA for maior que o PH; senão PH.
  let adaptiveTo = 'ap';
  if (b.adaptive) {
    if (b.ad > b.ap) adaptiveTo = 'ad';
    else if (b.ad === b.ap) adaptiveTo = (model.adaptiveApWeight ?? 0.5) >= 0.5 && model.dd.info.magic >= model.dd.info.attack ? 'ap' : 'ad';
    if (adaptiveTo === 'ad') b.ad += b.adaptive * 0.6; else b.ap += b.adaptive;
  }

  const levelAs = (s.attackspeedperlevel || 0) * (L - 1) * (0.7025 + 0.0175 * (L - 1)) / 100;
  const asRatio = model.asRatio ?? s.attackspeed;
  const asTotalRaw = s.attackspeed + asRatio * (levelAs + b.asPct);
  const ms = (base.ms + b.msFlat) * (1 + b.msPct);

  const total = {
    hp: base.hp + b.hp,
    mana: base.mana + b.mana,
    ad: base.ad + b.ad,
    ap: b.ap,
    armor: base.armor + b.armor,
    mr: base.mr + b.mr,
    ms,
    range: base.range,
    critChance: clamp(b.critChance, 0, 1),
    critDamage: b.critDamage,
    haste: b.haste,
    lethality: b.lethality,
    armorPenPct: clamp(b.armorPenPct, 0, 1),
    magicPen: b.magicPen,
    magicPenPct: clamp(b.magicPenPct, 0, 1),
    lifesteal: b.lifesteal,
    omnivamp: b.omnivamp,
    tenacity: b.tenacity,
    hpRegen: base.hpRegen + b.hpRegen,
    attackSpeed: Math.min(asTotalRaw, opts.asCap ?? 2.5),
    attackSpeedUncapped: asTotalRaw,
  };
  // Para as fórmulas: "as" bônus = fração de velocidade de ataque bônus.
  base.as = 0; total.as = levelAs + b.asPct;
  base.maxHp = base.hp; total.maxHp = total.hp;
  base.currentHp = base.hp; total.currentHp = total.hp;
  total.missingHpPct = 0; base.missingHpPct = 0;
  base.attackSpeed = s.attackspeed;
  return { base, total, adaptiveTo, level: L };
}

/* ---------------------------- mitigação ---------------------------- */

export const resistMult = (r) => (r >= 0 ? 100 / (100 + r) : 2 - 100 / (100 - r));

/** Resistência efetiva depois de penetração percentual e fixa (letalidade / pen. mágica). */
export function effectiveResist(total, pctPen, flatPen) {
  let r = total;
  if (r > 0) r *= 1 - (pctPen || 0);
  if (r > 0) r = Math.max(0, r - (flatPen || 0));
  return r;
}

/** Letalidade -> penetração fixa. Até o 13.x a letalidade escalava com o nível do alvo (aqui: do atacante, aproximação clássica). */
export function lethalityToPen(leth, attackerLevel, settings) {
  if (!leth) return 0;
  if (settings?.lethalityScales) return leth * (0.6 + 0.4 * attackerLevel / 18);
  return leth;
}
