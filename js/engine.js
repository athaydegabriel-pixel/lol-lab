// Simulador: monta cada lado do painel e aplica ações (golpes) em sequência, com mitigação, escudos e reduções.
import { computeStats, evalCalc, statTable, addBonus, emptyBonus, resistMult, effectiveResist, lethalityToPen } from './calc.js';
import { abilityCtx } from './champion.js';
import { itemStats, itemEffects, runeBonus, runeEffects, evalExpr } from './gear.js';
import { clamp } from './util.js';

export const SOURCE_LABEL = { ability: 'Habilidade', attack: 'Ataque', item: 'Item', rune: 'Runa' };

/** Recalcula tudo o que é derivado de um lado (atributos, ações, estados). */
export function prepareSide(side, env) {
  const { model } = side;
  side.statNames = statTable(env.patch.short);
  // 1) itens
  const bonus = emptyBonus();
  for (const id of side.items) if (id && env.allItems[id]) addBonus(bonus, itemStats(env.allItems[id]));
  // 2) runas (precisa de atributos preliminares para expressões)
  const pre = computeStats(model, side.level, bonus);
  const ctxFor = (src) => exprCtx(src, { ...side, stats: pre }, null, 1);
  const rb = runeBonus(side.runes, env.perksBin, env.registry, side.level, ctxFor);
  addBonus(bonus, rb.bonus);
  side.notes = [...rb.notes];
  side.bonus = bonus;
  side.stats = computeStats(model, side.level, bonus);
  side.critMult = (env.registry.settings.critBase ?? 1.75) + (side.stats.total.critDamage || 0);

  const ie = itemEffects(env.registry, env.allItems, env.itemsBin, side.items);
  const re = runeEffects(side.runes, env.registry, env.perksBin, env.runeNames);
  const champReg = env.registry.champions[model.id] || {};
  side.actions = [...model.actions, ...ie.actions, ...re.actions, ...(champReg.actions || []).map((a) => ({ ...a, kind: 'ability', fromRegistry: true }))];
  side.buffs = [
    ...(champReg.buffs || []).map((b) => ({ ...b, id: `reg:${b.id || b.label}`, source: 'champion' })),
    ...model.autoBuffs.filter((ab) => !(champReg.buffs || []).some((rb2) => rb2.slot === ab.slot)),
    ...ie.buffs, ...re.buffs,
  ];
  side.passives = [...ie.passives, ...re.passives];
  side.championNotes = champReg.notes || null;
  return side;
}

/** Contexto para expressões do cadastro. */
function exprCtx(src, side, target, rank, tState) {
  const t = side.stats.total; const b = side.stats.base;
  const vars = {
    lvl: side.level, rank, ap: t.ap, ad: t.ad, bonusAd: t.ad - b.ad, baseAd: b.ad, hp: t.hp, bonusHp: t.hp - b.hp,
    armor: t.armor, mr: t.mr, bonusArmor: t.armor - b.armor, bonusMr: t.mr - b.mr, lethality: t.lethality, stacks: side.stacks ?? 0,
    runeStacks: side.runeStacks ?? 0, meHpPct: clamp(Number(side.startHpPct ?? 100), 1, 100) / 100,
    ranged: side.model.isRanged ? 1 : 0,
    tMaxHp: target ? target.stats.total.hp : 0,
    tCurHp: tState ? tState.hp : (target ? target.stats.total.hp : 0),
    tMissHp: tState && target ? target.stats.total.hp - tState.hp : 0,
    tHpPct: tState && target ? tState.hp / target.stats.total.hp : 1,
  };
  const cctx = { rank, level: side.level, me: side.stats, statNames: side.statNames, stacks: side.stacks ?? 0, isRanged: side.model.isRanged };
  return {
    vars,
    dv: (n) => { const k = Object.keys(src?.dv || {}).find((x) => x === String(n).toLowerCase()); const v = k ? src.dv[k] : 0; return Array.isArray(v) ? v[Math.min(rank, v.length - 1)] : v; },
    calc: (n) => (src ? evalCalc(src, n, cctx).v : 0),
  };
}

/** Valor de um estado (buff) do dono: armadura, resistência, escudo, reduções. */
export function buffValues(owner, buff) {
  const out = { armor: 0, mr: 0, shield: 0, pctRed: 0, flatRed: 0, flatRedMaxPct: 1, est: !!buff.est, notes: [] };
  const fx = buff.effects || {};
  let src = buff.src || null; let rank = 1;
  if (buff.slot) {
    src = owner.model.slots[buff.slot]?.src;
    rank = abilityCtx(owner, buff.slot).rank;
    if (buff.slot !== 'P' && rank === 0) { out.notes.push('habilidade ainda não aprendida (rank 0)'); return out; }
  }
  const val = (spec) => {
    if (spec == null) return 0;
    if (typeof spec === 'number') return spec;
    if (/^[A-Za-z_{}][\w{}]*$/.test(spec) && src) {
      const r = evalCalc(src, spec, { rank, level: owner.level, me: owner.stats, statNames: owner.statNames, stacks: owner.stacks ?? 0, isRanged: owner.model.isRanged });
      if (r.est) out.est = true;
      return r.pct ? r.v : r.v;
    }
    try { return evalExpr(spec, exprCtx(src, owner, null, rank)); } catch (e) { out.notes.push(e.message); out.est = true; return 0; }
  };
  out.armor = val(fx.armor); out.mr = val(fx.mr); out.shield = val(fx.shield);
  out.pctRed = val(fx.pctReduction); out.flatRed = val(fx.flatReduction);
  if (fx.flatReductionMaxPct != null) out.flatRedMaxPct = val(fx.flatReductionMaxPct) || 1;
  if (buff.auto) out.est = true;
  return out;
}

/** Defesa atual de um lado: atributos + estados ligados + ajustes manuais. */
export function defenseOf(side) {
  const t = side.stats.total;
  const d = { armor: t.armor, mr: t.mr, shield: 0, pctRed: 0, flatRed: 0, flatRedMaxPct: 1, parts: [] };
  for (const b of side.buffs) {
    if (!side.buffsOn.has(b.id)) continue;
    const v = buffValues(side, b);
    d.armor += v.armor; d.mr += v.mr; d.shield += v.shield; d.flatRed += v.flatRed;
    d.pctRed = 1 - (1 - d.pctRed) * (1 - clamp(v.pctRed, 0, 1));
    if (v.flatRed) d.flatRedMaxPct = Math.min(d.flatRedMaxPct, v.flatRedMaxPct);
    d.parts.push({ label: b.label, ...v });
  }
  const m = side.manual || {};
  d.armor += Number(m.armor || 0); d.mr += Number(m.mr || 0); d.shield += Number(m.shield || 0); d.flatRed += Number(m.flatRed || 0);
  d.pctRed = 1 - (1 - d.pctRed) * (1 - clamp(Number(m.pctRed || 0) / 100, 0, 0.95));
  return d;
}

const resolveType = (type, attacker) => (type === 'adaptive' ? (attacker.stats.adaptiveTo === 'ad' ? 'physical' : 'magic') : type);

function hpOf(basis, def, state) {
  const max = def.stats.total.hp;
  if (basis === 'current') return state.hp;
  if (basis === 'missing') return max - state.hp;
  return max;
}

/** Danos brutos (antes da mitigação) de uma ação. Retorna lista de componentes. */
export function rawComponents(attacker, defender, action, state, opts = {}) {
  const comps = [];
  const critMode = opts.crit || 'exp';
  const critFactor = (canCrit) => {
    if (!canCrit) return 1;
    if (critMode === 'none') return 1;
    if (critMode === 'always') return attacker.critMult;
    return 1 + clamp(attacker.stats.total.critChance, 0, 1) * (attacker.critMult - 1);
  };

  if (action.kind === 'attack') {
    const ad = attacker.stats.total.ad;
    const f = critFactor(true);
    comps.push({ source: 'attack', label: 'Ataque básico', type: 'physical', raw: ad * f, est: false,
      note: f !== 1 ? `crítico ${critMode === 'exp' ? 'esperado' : 'garantido'}: ×${f.toFixed(3)}` : '' });
    if (opts.onHit !== false) {
      for (const a of attacker.actions) {
        if (a.trigger !== 'onhit') continue;
        comps.push(...rawComponents(attacker, defender, a, state, { ...opts, nested: true }));
      }
    }
    return comps;
  }

  if (action.kind === 'ability') {
    const slot = attacker.model.slots[action.slot];
    if (!slot) return comps;
    const ctx = abilityCtx(attacker, action.slot);
    if (action.slot !== 'P' && ctx.rank === 0) {
      comps.push({ source: 'ability', label: action.label, type: action.type, raw: 0, est: false, note: 'habilidade não aprendida (rank 0)' });
      return comps;
    }
    let src = slot.src;
    if (action.ref) src = slot.src.refs(action.ref) || slot.src;
    let r;
    if (action.expr) {
      try { r = { v: evalExpr(action.expr, exprCtx(src, attacker, defender, ctx.rank, state)), pct: false, est: true, notes: new Set(['fórmula do cadastro']) }; }
      catch (e) { r = { v: 0, pct: false, est: true, notes: new Set([e.message]) }; }
    } else {
      r = evalCalc(src, action.calc, ctx);
    }
    let raw = r.v; const notes = [...(r.notes || [])]; let est = r.est || !!action.typeGuessed || !!action.est;
    if (r.pct) {
      const basis = action.hpBasis || 'max';
      if (!action.hpBasis) { est = true; notes.push('% de vida sem indicação clara: usada vida máxima'); }
      raw = r.v * hpOf(basis, defender, state);
      notes.push(`${(r.v * 100).toFixed(2)}% da vida ${basis === 'current' ? 'atual' : basis === 'missing' ? 'perdida' : 'máxima'} do alvo`);
    }
    if (action.typeGuessed) notes.push('tipo de dano estimado');
    comps.push({ source: 'ability', label: action.label, type: action.type, raw: raw * critFactor(!!action.canCrit), est, note: notes.join('; ') });
    return comps;
  }

  if (action.kind === 'item' || action.kind === 'rune') {
    const src = action.src;
    const rank = 1;
    let r;
    if (!src && !action.expr) {
      comps.push({ source: action.kind, label: action.label, type: action.type, raw: 0, est: true, note: 'sem dados deste item/runa neste patch' });
      return comps;
    }
    if (action.expr) {
      try { r = { v: evalExpr(action.expr, exprCtx(src, attacker, defender, rank, state)), pct: false, est: true, notes: new Set() }; }
      catch (e) { r = { v: 0, pct: false, est: true, notes: new Set([e.message]) }; }
    } else {
      const calc = attacker.model.isRanged && action.calcRanged ? action.calcRanged : action.calc;
      r = evalCalc(src, calc, { rank, level: attacker.level, me: attacker.stats, statNames: attacker.statNames, stacks: attacker.stacks ?? 0, isRanged: attacker.model.isRanged });
    }
    let raw = r.v; const notes = [...(r.notes || [])];
    if (action.note) notes.push(action.note);
    if (r.pct || action.hpBasis) {
      const basis = action.hpBasis || 'max';
      raw = r.v * hpOf(basis, defender, state);
      notes.push(`${(r.v * 100).toFixed(2)}% da vida ${basis === 'current' ? 'atual' : basis === 'missing' ? 'perdida' : 'máxima'} do alvo`);
    }
    comps.push({ source: action.kind, label: action.label, type: resolveType(action.type, attacker), raw, est: r.est || action.est, note: notes.join('; ') });
    return comps;
  }
  return comps;
}

/** Aplica mitigação, reduções, escudo e vida. Altera `state`. */
export function applyComponent(attacker, defender, comp, state, opts = {}) {
  const d = state.def;
  const t = attacker.stats.total;
  let mult = 1; let effRes = null;
  if (comp.type === 'physical') {
    effRes = effectiveResist(d.armor, t.armorPenPct, lethalityToPen(t.lethality, attacker.level, opts.settings));
    mult = resistMult(effRes);
  } else if (comp.type === 'magic') {
    effRes = effectiveResist(d.mr, t.magicPenPct, t.magicPen);
    mult = resistMult(effRes);
  }
  // amplificadores do atacante (ex.: Golpe de Misericórdia)
  let amp = 0; const ampNotes = [];
  for (const p of attacker.passives || []) {
    try {
      const v = evalExpr(p.amp, exprCtx(p.src, attacker, defender, 1, state));
      if (v) { amp += v; ampNotes.push(`${p.label} +${(v * 100).toFixed(1)}%`); }
    } catch { /* ignora amplificador inválido */ }
  }
  let dmg = comp.raw * mult * (1 + amp);
  const afterRes = dmg;
  if (comp.type !== 'true' || opts.reduceTrue) dmg *= 1 - d.pctRed;
  let flat = 0;
  if (d.flatRed && comp.type !== 'true' && dmg > 0) { flat = Math.min(d.flatRed, dmg * d.flatRedMaxPct); dmg -= flat; }
  const absorbed = Math.min(state.shield, dmg);
  state.shield -= absorbed;
  const toHp = dmg - absorbed;
  state.hp = Math.max(0, state.hp - toHp);
  return { ...comp, effRes, mult, amp, ampNotes, afterRes, flatRed: flat, final: dmg, absorbed, toHp, hpAfter: state.hp, shieldAfter: state.shield };
}

/** Estado inicial de um lado para a simulação. */
export function initialState(side) {
  const def = defenseOf(side);
  const maxHp = side.stats.total.hp;
  return { hp: maxHp * clamp(Number(side.startHpPct ?? 100), 1, 100) / 100, shield: def.shield, def };
}

/** Roda a sequência de passos. */
export function simulate(sides, steps, settings) {
  const st = { A: initialState(sides.A), B: initialState(sides.B) };
  const rows = [];
  for (const [i, step] of steps.entries()) {
    const atk = sides[step.actor]; const defKey = step.actor === 'A' ? 'B' : 'A'; const def = sides[defKey];
    const action = atk.actions.find((a) => a.id === step.actionId);
    if (!action) { rows.push({ i, step, missing: true }); continue; }
    const reps = clamp(Number(step.reps || 1), 1, 50);
    const comps = [];
    for (let r = 0; r < reps; r++) {
      for (const c of rawComponents(atk, def, { ...action, type: step.typeOverride || action.type }, st[defKey], { crit: step.crit, onHit: step.onHit })) {
        comps.push(applyComponent(atk, def, c, st[defKey], { settings }));
      }
    }
    rows.push({ i, step, action, actor: step.actor, target: defKey, comps,
      total: comps.reduce((s, c) => s + c.final, 0), raw: comps.reduce((s, c) => s + c.raw, 0),
      hpAfter: st[defKey].hp, shieldAfter: st[defKey].shield, maxHp: def.stats.total.hp });
  }
  return { rows, end: st };
}

/** Visão geral: cada ação de `atk` aplicada uma vez em `def` com vida cheia. */
export function overview(atk, def, settings, critMode = 'exp') {
  return atk.actions.map((a) => {
    const state = initialState(def);
    const comps = rawComponents(atk, def, a, state, { crit: critMode, onHit: true }).map((c) => applyComponent(atk, def, c, state, { settings }));
    const byType = { physical: 0, magic: 0, true: 0 };
    for (const c of comps) byType[c.type] = (byType[c.type] || 0) + c.final;
    return { action: a, comps, raw: comps.reduce((s, c) => s + c.raw, 0), final: comps.reduce((s, c) => s + c.final, 0), byType,
      est: comps.some((c) => c.est), maxHp: def.stats.total.hp };
  });
}
