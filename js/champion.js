// Modelo de campeão: junta o Data Dragon (textos, atributos) com o CommunityDragon (fórmulas) do mesmo patch.
import { dataValues, makeSource, evalCalc } from './calc.js';
import { indexBin } from './data.js';
import { stripTags, fmt } from './util.js';

export const SLOTS = ['P', 'Q', 'W', 'E', 'R'];
export const SLOT_NAMES = { P: 'Passiva', Q: 'Q', W: 'W', E: 'E', R: 'R (Ultimate)' };

const DMG_TAGS = { magicdamage: 'magic', physicaldamage: 'physical', truedamage: 'true' };

/** Lê "{{ spell.illaoiq:tentacledamagetotal*100 }}" -> { ref:'illaoiq', name:'tentacledamagetotal', mul:100 } */
export function parsePlaceholder(expr) {
  let e = expr.trim();
  let ref = null; let mul = 1;
  const m = e.match(/^spell\.([^:]+):(.+)$/i);
  if (m) { ref = m[1].toLowerCase(); e = m[2]; }
  const mm = e.match(/^(.+?)\s*\*\s*(-?[\d.]+)$/);
  if (mm) { e = mm[1]; mul = Number(mm[2]); }
  return { ref, name: e.trim(), mul };
}

/** Descobre o tipo de vida usado por um dano percentual a partir do texto ao redor. */
function hpBasisFrom(text) {
  const t = text.toLowerCase();
  if (/vida (perdida|que falta|ausente)|missing health/.test(t)) return 'missing';
  if (/vida atual|current health/.test(t)) return 'current';
  if (/vida m[aá]xima|max(imum)? health/.test(t)) return 'max';
  return null;
}

export async function loadChampionModel(patch, id) {
  const [dd, bin] = await Promise.all([patch.champion(id), patch.championBin(id)]);
  const idx = indexBin(bin);
  const root = bin && Object.entries(bin).find(([k, v]) => v?.__type === 'CharacterRecord' && /\/root$/i.test(k))?.[1];

  const spellRec = (keyOrName) => {
    if (!keyOrName) return null;
    const k = keyOrName.toLowerCase();
    const r = idx.get(k) || idx.get(k.split('/').pop());
    return r?.mSpell ? r.mSpell : null;
  };

  const model = {
    id, dd, bin, root,
    stats: mergeStats(dd.stats, root),
    name: dd.name, title: dd.title,
    isRanged: (dd.stats.attackrange ?? 0) >= 300,
    asRatio: root?.attackSpeedRatioModifiable?.baseValue ?? null,
    adaptiveApWeight: root?.mAdaptiveForceToAbilityPowerWeight ?? (dd.info.magic > dd.info.attack ? 1 : 0),
    hasFormulas: !!bin,
    slots: {},
  };

  // Referências cruzadas do tipo "spell.illaoiq:..." procuram outras habilidades do mesmo campeão.
  const sources = {};
  const refs = (name) => {
    const low = name.toLowerCase();
    if (sources[low]) return sources[low];
    const rec = spellRec(low);
    if (!rec) return null;
    sources[low] = makeSource({ name: low, dv: dataValues(rec), calcs: rec.mSpellCalculations, effectAmount: rec.mEffectAmount, refs });
    return sources[low];
  };

  const ddSpells = dd.spells || [];
  for (const slot of SLOTS) {
    let rec = null; let ddSpell = null; let maxRank;
    if (slot === 'P') {
      rec = spellRec(root?.mCharacterPassiveSpell);
      maxRank = 1;
    } else {
      const i = 'QWER'.indexOf(slot);
      ddSpell = ddSpells[i];
      rec = spellRec(root?.spells?.[i]) || spellRec(root?.spellNames?.[i]) || spellRec(ddSpell?.id);
      maxRank = ddSpell?.maxrank ?? (slot === 'R' ? 3 : 5);
    }
    const src = makeSource({
      name: slot,
      dv: dataValues(rec),
      calcs: rec?.mSpellCalculations || {},
      effectAmount: rec?.mEffectAmount,
      refs,
      dd: ddSpell,
    });
    if (ddSpell) sources[ddSpell.id.toLowerCase()] = src;
    model.slots[slot] = {
      slot,
      name: slot === 'P' ? dd.passive.name : ddSpell?.name,
      icon: slot === 'P' ? patch.img.passive(dd.passive.image.full) : patch.img.spell(ddSpell?.image.full),
      tooltip: slot === 'P' ? dd.passive.description : ddSpell?.tooltip,
      description: slot === 'P' ? dd.passive.description : ddSpell?.description,
      cooldown: ddSpell?.cooldown, cost: ddSpell?.cost, range: ddSpell?.range, costType: ddSpell?.costType,
      maxRank,
      rec, src,
      extra: rec ? hiddenInfo(rec) : null,
    };
  }
  model.actions = buildActions(model);
  model.autoBuffs = buildAutoBuffs(model);
  return model;
}

/**
 * Atributos base: os do arquivo do jogo (CommunityDragon) têm prioridade, porque o Data Dragon às vezes vem
 * com erros (ex.: no 16.24 todos os campeões aparecem com 0 de dano de ataque por nível).
 */
function mergeStats(ddStats, root) {
  const s = { ...ddStats };
  if (!root) return s;
  const num = (...keys) => {
    for (const k of keys) {
      const v = root[k];
      if (typeof v === 'number') return v;
      if (v && typeof v.baseValue === 'number') return v.baseValue;
    }
    return undefined;
  };
  const set = (key, v) => { if (v !== undefined && Number.isFinite(v)) s[key] = v; };
  set('hp', num('baseHPModifiable', 'baseHP'));
  set('hpperlevel', num('hpPerLevelModifiable', 'hpPerLevel'));
  set('attackdamage', num('baseDamageModifiable', 'baseDamage'));
  set('attackdamageperlevel', num('damagePerLevelModifiable', 'damagePerLevel'));
  set('armor', num('baseArmorModifiable', 'baseArmor'));
  set('armorperlevel', num('armorPerLevelModifiable', 'armorPerLevel'));
  set('spellblock', num('baseMR', 'baseSpellBlock'));
  set('spellblockperlevel', num('mrPerLevel', 'spellBlockPerLevel'));
  set('movespeed', num('baseMoveSpeedModifiable', 'baseMoveSpeed'));
  set('attackrange', num('attackRangeModifiable', 'attackRange'));
  set('attackspeedperlevel', num('attackSpeedPerLevelModifiable', 'attackSpeedPerLevel'));
  const regen = num('baseStaticHPRegenModifiable', 'baseStaticHPRegen');
  if (regen !== undefined) s.hpregen = regen * 5;
  const regenL = num('hpRegenPerLevelModifiable', 'hpRegenPerLevel');
  if (regenL !== undefined) s.hpregenperlevel = regenL * 5;
  const par = root.primaryAbilityResource;
  if (par && (par.arType ?? 0) === 0) {
    const mb = par.arBase ?? par['{726ee5cd}']?.baseValue;
    const ml = par.arPerLevel ?? par['{6216bf7b}']?.baseValue;
    if (Number.isFinite(mb)) s.mp = mb;
    if (Number.isFinite(ml)) s.mpperlevel = ml;
  }
  return s;
}

/** Informações que não aparecem no texto da habilidade ("passiva oculta"): valores internos e fórmulas sem uso no texto. */
function hiddenInfo(rec) {
  const dv = rec.DataValues || rec.mDataValues || [];
  const calcs = Object.keys(rec.mSpellCalculations || {});
  return {
    dataValueNames: dv.map((x) => x.name ?? x.mName).filter(Boolean),
    calcNames: calcs,
    castTime: rec.mCastTime ?? rec.spellCastTime ?? null,
    missileSpeed: rec.missileSpeed ?? null,
    castRange: rec.castRange ?? null,
    flags: rec.mAffectsTypeFlags ?? null,
  };
}

/**
 * Lista de ações de dano do campeão: ataque básico + cada fórmula de dano das habilidades.
 * O tipo de dano vem das etiquetas do texto oficial (<magicDamage>, <physicalDamage>, <trueDamage>).
 */
function buildActions(model) {
  const actions = [{
    id: 'AA', slot: 'AA', kind: 'attack', label: 'Ataque básico', type: 'physical', canCrit: true, onHit: true,
  }];
  for (const slot of SLOTS) {
    const s = model.slots[slot];
    // Tipo provável quando o texto não marca o dano: procura "Dano Mágico/Físico/Verdadeiro" na descrição.
    const desc = stripTags(`${s.tooltip || ''} ${s.description || ''}`).toLowerCase();
    let fallbackType = model.dd.info.attack > model.dd.info.magic ? 'physical' : 'magic';
    if (/dano verdadeiro|true damage/.test(desc)) fallbackType = 'true';
    if (/dano f[ií]sico|physical damage/.test(desc)) fallbackType = 'physical';
    if (/dano m[áa]gico|magic damage/.test(desc)) fallbackType = 'magic';
    const seen = new Set();
    const tip = s.tooltip || '';
    const re = /<(magicDamage|physicalDamage|trueDamage)>([\s\S]*?)<\/\1>/gi;
    let m;
    while ((m = re.exec(tip))) {
      const type = DMG_TAGS[m[1].toLowerCase()];
      const inner = m[2];
      const ph = [...inner.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)];
      for (const p of ph) {
        const parsed = parsePlaceholder(p[1]);
        if (/^spellmodifier/.test(parsed.name)) continue;
        // ignora multiplicadores de exibição (ex.: amp*100%) que não são o dano em si
        if (parsed.mul !== 1) continue;
        const key = `${parsed.ref || ''}:${parsed.name}:${type}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const basis = hpBasisFrom(stripTags(inner.slice(inner.indexOf(p[0]))));
        const ownSrc = parsed.ref ? (s.src.refs(parsed.ref) || s.src) : s.src;
        const realName = Object.keys(ownSrc.calcs).find((n) => n.toLowerCase() === parsed.name.toLowerCase())
          || Object.keys(ownSrc.dv).find((n) => n === parsed.name.toLowerCase());
        if (!realName) continue; // valor que não existe nas fórmulas deste patch (ex.: textos antigos "e1", "f1")
        const typeLabel = { magic: 'mágico', physical: 'físico', true: 'verdadeiro' }[type];
        actions.push({
          id: `${slot}:${parsed.ref || ''}:${parsed.name}:${type}`,
          slot, kind: 'ability', calc: parsed.name, ref: parsed.ref, type, hpBasis: basis,
          label: `${slot === 'P' ? 'Passiva' : slot} · ${s.name} — ${prettyCalc(realName)}${countTypes(tip, parsed.name) > 1 ? ` (${typeLabel})` : ''}`,
          fromTooltip: true,
        });
      }
    }
    // Fórmulas de dano que não aparecem marcadas no texto (comum na passiva).
    const hasTagged = [...seen].length > 0;
    for (const calcName of Object.keys(s.src.calcs)) {
      if (!/damage|dmg|dano/i.test(calcName)) continue;
      if (/increase|amp|tooltiponly|reduction|cap|threshold|crit|mult|ratio|scal|percent(?!.*damage)/i.test(calcName)) continue;
      if ([...seen].some((k) => k.split(':')[1].toLowerCase() === calcName.toLowerCase())) continue;
      if (hasTagged && slot !== 'P') continue;
      actions.push({
        id: `${slot}::${calcName}:auto`, slot, kind: 'ability', calc: calcName, ref: null, type: fallbackType, hpBasis: null,
        label: `${slot === 'P' ? 'Passiva' : slot} · ${s.name} — ${prettyCalc(calcName)} (tipo estimado)`,
        typeGuessed: true,
      });
    }
  }
  return actions;
}

/** Estados defensivos detectados automaticamente pelas fórmulas (armadura, resistência, escudo). */
function buildAutoBuffs(model) {
  const out = [];
  for (const slot of SLOTS) {
    const s = model.slots[slot];
    const fx = {};
    for (const calcName of Object.keys(s.src.calcs)) {
      const n = calcName.toLowerCase();
      if (/pen|shred|reduction/.test(n)) continue;
      if (/armor/.test(n) && !fx.armor) fx.armor = calcName;
      else if (/(^|[^a-z])mr|magicres|spellblock|bonusmr/.test(n) && !fx.mr) fx.mr = calcName;
      else if (/shield/.test(n) && !/duration|cooldown|decay/.test(n) && !fx.shield) fx.shield = calcName;
    }
    if (Object.keys(fx).length) {
      out.push({ id: `auto:${slot}`, slot, label: `${slot === 'P' ? 'Passiva' : slot} ativa — ${s.name}`, effects: fx, auto: true });
    }
  }
  return out;
}

/** Quantas etiquetas de tipo de dano diferentes usam o mesmo valor (ex.: Q da Ahri: mágico na ida, verdadeiro na volta). */
function countTypes(tip, name) {
  const types = new Set();
  const re = /<(magicDamage|physicalDamage|trueDamage)>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(tip))) if (m[2].toLowerCase().includes(name.toLowerCase())) types.add(m[1].toLowerCase());
  return types.size;
}

export function prettyCalc(name) {
  if (/^\{/.test(name)) return 'valor interno';
  return name
    .replace(/tooltip|calc(ulated)?$/gi, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim() || name;
}

/** Contexto de cálculo de uma habilidade (rank atual, nível e atributos do dono). */
export function abilityCtx(side, slot) {
  const rank = slot === 'P' || slot === 'AA' ? Math.max(1, Math.ceil(side.level / 6)) : (side.ranks[slot] ?? 0);
  return { rank, level: side.level, me: side.stats, statNames: side.statNames, stacks: side.stacks ?? 0, isRanged: side.model.isRanged };
}

/** Substitui {{ ... }} do texto oficial pelos valores calculados no rank/nível escolhidos. */
export function renderTooltip(model, slot, side) {
  const s = model.slots[slot];
  const tip = s.tooltip || s.description || '';
  if (!side) return tip;
  const ctx = abilityCtx(side, slot);
  return tip.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (all, expr) => {
    const p = parsePlaceholder(expr);
    if (/^spellmodifier/i.test(p.name)) return '';
    const src = p.ref ? (s.src.refs(p.ref) || s.src) : s.src;
    // textos antigos: e1, a1, f1 (Data Dragon)
    const legacy = p.name.match(/^e(\d+)$/i);
    if (legacy && s.src.dd?.effectBurn) return s.src.dd.effectBurn[Number(legacy[1])] ?? '?';
    const r = evalCalc(src, p.name, ctx);
    if (r.missing) return '?';
    let v = r.v * p.mul;
    if (r.pct && p.mul === 1) return `${fmt(v * 100, 1)}%`;
    return fmt(v, Math.abs(v) < 10 ? 2 : 0);
  });
}
