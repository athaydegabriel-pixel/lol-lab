// Itens, runas, fragmentos e o cadastro de fórmulas por patch.
import { getJSON, cmpPatch, stripTags, lerpLevel, clamp } from './util.js';
import { dataValues, makeSource, emptyBonus } from './calc.js';

/* ---------------------------- cadastro por patch ---------------------------- */

/**
 * formulas/index.json lista arquivos e a faixa de patches em que valem.
 * Todos os arquivos que valem para o patch escolhido são combinados, na ordem do índice
 * (o último sobrescreve o anterior). Assim dá para registrar mudanças patch a patch.
 */
export async function loadRegistry(patchShort) {
  const index = await getJSON('formulas/index.json');
  const merged = { settings: {}, items: {}, runes: {}, champions: {}, files: [] };
  for (const entry of index.files) {
    if (entry.from && cmpPatch(patchShort, entry.from) < 0) continue;
    if (entry.to && cmpPatch(patchShort, entry.to) > 0) continue;
    const data = await getJSON(`formulas/${entry.file}`);
    merged.files.push(entry.file);
    Object.assign(merged.settings, data.settings || {});
    for (const sec of ['items', 'runes', 'champions']) {
      for (const [k, v] of Object.entries(data[sec] || {})) merged[sec][k] = { ...(merged[sec][k] || {}), ...v };
    }
  }
  return merged;
}

/* ---------------------------- atributos de itens ---------------------------- */

const DD_STAT_KEYS = {
  FlatPhysicalDamageMod: 'ad', FlatMagicDamageMod: 'ap', FlatArmorMod: 'armor', FlatSpellBlockMod: 'mr', FlatHPPoolMod: 'hp',
  FlatMPPoolMod: 'mana', PercentAttackSpeedMod: 'asPct', FlatCritChanceMod: 'critChance', PercentMovementSpeedMod: 'msPct',
  FlatMovementSpeedMod: 'msFlat', PercentLifeStealMod: 'lifesteal', FlatHPRegenMod: 'hpRegen',
};
// Rótulos do texto oficial em português para atributos que o Data Dragon não traz em "stats".
const TEXT_STATS = [
  [/^letalidade$/i, 'lethality', false],
  [/^penetra[çc][ãa]o de armadura$/i, 'armorPenPct', true],
  [/^penetra[çc][ãa]o m[áa]gica$/i, 'magicPen', false, 'magicPenPct'],
  [/^acelera[çc][ãa]o de habilidade$/i, 'haste', false],
  [/^dano de acerto cr[íi]tico$/i, 'critDamage', true],
  [/^vampirismo universal$/i, 'omnivamp', true],
  [/^tenacidade$/i, 'tenacity', true],
  [/^roubo de vida$/i, 'lifesteal', true],
  [/^dano de ataque$/i, 'ad', false],
  [/^poder de habilidade$/i, 'ap', false],
  [/^armadura$/i, 'armor', false],
  [/^resist[êe]ncia m[áa]gica$/i, 'mr', false],
  [/^vida$/i, 'hp', false],
  [/^mana$/i, 'mana', false],
  [/^velocidade de ataque$/i, 'asPct', true],
  [/^chance de acerto cr[íi]tico$/i, 'critChance', true],
  [/^velocidade de movimento$/i, 'msFlat', false, 'msPct'],
];

/** Atributos de um item: primeiro o bloco "stats" do Data Dragon; o que faltar vem do texto oficial. */
export function itemStats(item) {
  const out = {};
  for (const [k, v] of Object.entries(item.stats || {})) if (DD_STAT_KEYS[k]) out[DD_STAT_KEYS[k]] = (out[DD_STAT_KEYS[k]] || 0) + v;
  const block = (item.description || '').match(/<stats>([\s\S]*?)<\/stats>/i);
  if (block) {
    for (const line of block[1].split(/<br\s*\/?>/i)) {
      const t = stripTags(line).trim();
      const m = t.match(/^([\d.,]+)\s*(%?)\s*(?:de\s+)?(.+)$/i);
      if (!m) continue;
      const raw = m[1];
      const num = Number(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw);
      const isPct = m[2] === '%';
      const label = m[3].trim();
      for (const [re, key, pctDefault, pctKey] of TEXT_STATS) {
        if (!re.test(label)) continue;
        const target = isPct && pctKey ? pctKey : key;
        if (out[target] != null) break; // já veio do bloco "stats"
        out[target] = isPct || pctDefault ? num / 100 : num;
        break;
      }
    }
  }
  return out;
}

/* ---------------------------- efeitos de itens ---------------------------- */

/** Fonte de fórmulas de um item no CommunityDragon. */
export function itemSource(itemsBin, id) {
  const rec = itemsBin?.[`Items/${id}`];
  if (!rec) return null;
  return makeSource({ name: `item ${id}`, dv: dataValues(rec), calcs: rec.mItemCalculations || {}, effectAmount: rec.mEffectAmount });
}

/** Ações (danos) e estados (escudo etc.) que um item dá, segundo o cadastro. */
export function itemEffects(registry, items, itemsBin, ids) {
  const actions = []; const buffs = []; const passives = []; const heals = [];
  ids.forEach((id, slotIndex) => {
    if (!id) return;
    const reg = registry.items[id];
    const it = items[id];
    if (!reg || !it) return;
    const src = itemSource(itemsBin, id);
    for (const p of reg.procs || []) {
      actions.push({
        id: `item:${id}:${p.label}`, kind: 'item', itemId: id, slotIndex, label: `Item · ${it.name} — ${p.label}`,
        type: p.type, trigger: p.trigger || 'proc', calc: p.calc, calcRanged: p.calcRanged, expr: p.expr,
        hpBasis: p.hpBasis || null, src, est: !!p.est, note: p.note,
      });
    }
    for (const b of reg.buffs || []) {
      buffs.push({ id: `item:${id}:${b.label}`, label: `${it.name} — ${b.label}`, effects: b.effects || {}, src, est: !!b.est, source: 'item' });
    }
    if (reg.amp) passives.push({ id: `item:${id}`, label: it.name, amp: reg.amp, src });
    for (const h of reg.heals || []) heals.push({ ...h, label: `${it.name} — ${h.label}`, src, source: 'item' });
  });
  return { actions, buffs, passives, heals };
}

/* ---------------------------- runas ---------------------------- */

const TREE_ABBR = { 8000: 'Pre', 8100: 'Dom', 8200: 'Sor', 8300: 'Ins', 8400: 'Res' };

export function perkRecord(perksBin, id) {
  if (!perksBin) return null;
  return Object.values(perksBin).find((v) => v?.__type === 'Perk' && v.mPerkId === Number(id)) || null;
}
export function perkSource(perksBin, id) {
  const rec = perkRecord(perksBin, id);
  const sd = rec?.mScript?.mSpellScriptData;
  if (!sd) return null;
  return makeSource({ name: `runa ${id}`, dv: dataValues(sd), calcs: sd.mCalculations || {} });
}

/** Linhas de fragmentos (podem mudar por patch). */
export const DEFAULT_SHARD_ROWS = [
  { label: 'Ataque', perks: [5008, 5005, 5007] },
  { label: 'Flex', perks: [5008, 5010, 5001] },
  { label: 'Defesa', perks: [5011, 5013, 5001] },
];
export const SHARD_NAMES = {
  5008: 'Força Adaptativa', 5005: 'Velocidade de Ataque', 5007: 'Aceleração de Habilidade', 5010: 'Velocidade de Movimento',
  5001: 'Vida (escala com nível)', 5011: 'Vida', 5013: 'Tenacidade e Resist. a Lentidão', 5002: 'Armadura', 5003: 'Resistência Mágica',
};

export function shardRows(perkStyles) {
  const st = perkStyles?.styles?.[0];
  const rows = st?.slots?.filter((s) => s.type === 'kStatMod');
  if (rows?.length) return rows.map((r) => ({ label: r.slotLabel || '', perks: r.perks }));
  return DEFAULT_SHARD_ROWS;
}

/** Bônus de atributos vindos de fragmentos, bônus de combinação de árvores e runas de atributo cadastradas. */
export function runeBonus(sel, perksBin, registry, level, ctxFor) {
  const b = emptyBonus();
  const notes = [];
  const val = (id, name, fallback = 0) => {
    const src = perkSource(perksBin, id);
    const k = src && Object.keys(src.dv).find((x) => x === name.toLowerCase());
    return k ? Number(src.dv[k]) : fallback;
  };
  const SHARD_FALLBACK = { 5008: 9, 5005: 10, 5007: 8, 5010: 2, 5011: 65, 5013: 15, 5002: 6, 5003: 8 };
  for (const id of sel.shards || []) {
    if (!id) continue;
    switch (Number(id)) {
      case 5008: b.adaptive += val(id, 'StatGain2', SHARD_FALLBACK[5008]); break;
      case 5005: b.asPct += val(id, 'StatGain', 10) / 100; break;
      case 5007: b.haste += val(id, 'HasteGain', 8); break;
      case 5010: b.msPct += val(id, 'StatGain1', 2) / 100; break;
      case 5001: b.hp += lerpLevel(val(id, 'StatGainMin', 10), val(id, 'StatGainMax', 180), level); break;
      case 5011: b.hp += val(id, 'StatGain', 65); break;
      case 5013: b.tenacity += val(id, 'StatGain', 15) / 100; break;
      case 5002: b.armor += val(id, 'StatGain', 6); break;
      case 5003: b.mr += val(id, 'StatGain', 8); break;
      default: break;
    }
  }
  // Bônus da árvore secundária (ex.: Dominação + Feitiçaria).
  if (sel.primaryStyle && sel.secondaryStyle && perksBin) {
    const name = `${TREE_ABBR[sel.primaryStyle]}${TREE_ABBR[sel.secondaryStyle]}SetBonus`.toLowerCase();
    const rec = Object.entries(perksBin).find(([k, v]) => v?.__type === 'Perk' && k.toLowerCase().endsWith(`/${name}`))?.[1];
    const dv = dataValues(rec?.mScript?.mSpellScriptData);
    if (dv.adaptiveforce) b.adaptive += Number(dv.adaptiveforce);
    if (dv.attackspeed) b.asPct += Number(dv.attackspeed) / (dv.attackspeed > 1 ? 100 : 1);
    if (dv.healthateighteen || dv.health) {
      const hp = dv.healthateighteen ? lerpLevel(Number(dv.health || 0), Number(dv.healthateighteen), level) : Number(dv.health);
      b.hp += hp;
    }
  }
  // Runas que dão atributos (cadastro "stats").
  for (const id of selectedPerks(sel)) {
    const reg = registry.runes[id];
    if (!reg?.stats) continue;
    const src = perkSource(perksBin, id);
    if (!src) continue;
    const ctx = ctxFor(src);
    for (const [stat, expr] of Object.entries(reg.stats)) {
      try { b[stat] = (b[stat] || 0) + evalExpr(expr, ctx); } catch (e) { notes.push(`${reg.label || id}: ${e.message}`); }
    }
  }
  return { bonus: b, notes };
}

export function selectedPerks(sel) {
  return [sel.keystone, ...(sel.primary || []), ...(sel.secondary || [])].filter(Boolean).map(String);
}

/** Ações (danos) e estados das runas escolhidas, segundo o cadastro. */
export function runeEffects(sel, registry, perksBin, runeNames) {
  const actions = []; const buffs = []; const passives = []; const heals = [];
  for (const id of selectedPerks(sel)) {
    const reg = registry.runes[id];
    if (!reg) continue;
    const src = perkSource(perksBin, id);
    const name = runeNames[id] || reg.label || id;
    for (const p of reg.procs || []) {
      actions.push({ id: `rune:${id}:${p.label}`, kind: 'rune', runeId: id, label: `Runa · ${name} — ${p.label}`, type: p.type,
        trigger: p.trigger || 'proc', calc: p.calc, expr: p.expr, hpBasis: p.hpBasis || null, src, est: !!p.est, note: p.note });
    }
    for (const bf of reg.buffs || []) buffs.push({ id: `rune:${id}:${bf.label}`, label: `${name} — ${bf.label}`, effects: bf.effects || {}, src, est: !!bf.est, source: 'rune' });
    if (reg.amp) passives.push({ id: `rune:${id}`, label: name, amp: reg.amp, src });
    for (const h of reg.heals || []) heals.push({ ...h, label: `${name} — ${h.label}`, src, source: 'rune' });
  }
  return { actions, buffs, passives, heals };
}

/* ---------------------------- expressões do cadastro ---------------------------- */

/**
 * Avalia uma expressão do cadastro, ex.: "lerp(dv('MinAdaptivePerStack'), dv('MaxAdaptivePerStack')) * dv('MaxStacks')".
 * Variáveis: lvl, rank, ap, ad, bonusAd, baseAd, hp, bonusHp, armor, mr, bonusArmor, bonusMr, lethality, stacks,
 * tMaxHp, tCurHp, tMissHp, tHpPct, ranged, dv(nome), calc(nome), lerp(a,b), min, max.
 */
export function evalExpr(expr, ctx) {
  if (typeof expr === 'number') return expr;
  if (!/^[\w\s.+\-*/%(),'"<>=!?:&|]*$/.test(expr)) throw new Error('expressão com caracteres não permitidos');
  const names = Object.keys(ctx.vars);
  // eslint-disable-next-line no-new-func
  const fn = new Function(...names, 'dv', 'calc', 'lerp', 'min', 'max', 'clamp', `return (${expr});`);
  return fn(...names.map((n) => ctx.vars[n]), ctx.dv, ctx.calc, (a, b) => lerpLevel(a, b, ctx.vars.lvl), Math.min, Math.max, clamp);
}
