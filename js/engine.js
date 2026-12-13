// Simulador: monta cada lado do painel e aplica ações (golpes) em sequência, com mitigação, escudos e reduções.
import { computeStats, evalCalc, statTable, addBonus, emptyBonus, resistMult, effectiveResist, lethalityToPen } from './calc.js';
import { abilityCtx } from './champion.js';
import { itemStats, itemEffects, runeBonus, runeEffects, evalExpr } from './gear.js';
import { clamp } from './util.js';
import { SUMMONER_FX, summonerValue } from './summoners.js';

export const SOURCE_LABEL = { ability: 'Habilidade', attack: 'Ataque', item: 'Item', rune: 'Runa', summoner: 'Feitiço', special: 'Interação' };

/** Recalcula tudo o que é derivado de um lado (atributos, ações, estados). */
export function prepareSide(side, env) {
  const { model } = side;
  side.statNames = statTable(env.patch.short);
  // 1) itens
  const bonus = emptyBonus();
  for (const id of side.items) if (id && env.allItems[id]) addBonus(bonus, itemStats(env.allItems[id]));
  if (side.extraBonus) addBonus(bonus, side.extraBonus); // ex.: atributos roubados (Mordekaiser R)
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
  // ações de interação do campeão de verdade (Viego possuindo outro continua com as dele)
  const own = side.realModel || model;
  const ownReg = env.registry.champions[own.id] || {};
  const specials = (ownReg.specials || []).map((a) => ({ ...a, kind: 'special', fromRegistry: true,
    selfHeal: a.selfHeal ? { ...a.selfHeal, src: own.slots[a.slot]?.src } : undefined }));
  // feitiços de invocador com efeito numérico viram ações do cenário
  const sumActions = [];
  for (const key of side.summoners || []) {
    if (!SUMMONER_FX[key]) continue;
    const v = summonerValue(key, side, env.sharedBin);
    const name = env.summoners?.[key]?.name || key;
    sumActions.push({ id: `sum:${key}`, kind: 'summoner', key, label: `Feitiço · ${name}`, type: v.kind === 'damage' ? 'true' : null, sum: v, est: v.est, note: v.note });
  }
  side.actions = [...model.actions, ...ie.actions, ...re.actions, ...(champReg.actions || []).map((a) => ({ ...a, kind: 'ability', fromRegistry: true })),
    // ações de interação (E da Illaoi, R do Mordekaiser/Sylas, possessão do Viego): ligam um estado a partir daquele golpe
    ...specials, ...sumActions];
  side.heals = [
    ...ie.heals, ...re.heals,
    ...(champReg.heals || []).map((h) => ({ ...h, src: h.slot ? model.slots[h.slot]?.src : null, source: 'champion', label: `${model.name} — ${h.label}` })),
  ];
  const gw = env.registry.settings?.grievousItems || {};
  side.grievousItem = side.items.map((id) => (id && gw[id] ? { id, name: env.allItems[id]?.name || id, when: gw[id] } : null)).find(Boolean) || null;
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
function exprCtx(src, side, target, rank, tState, mState) {
  const t = side.stats.total; const b = side.stats.base;
  const meCur = mState ? mState.hp : t.hp * clamp(Number(side.startHpPct ?? 100), 1, 100) / 100;
  const vars = {
    meMaxHp: t.hp, meCurHp: meCur, meMissHp: t.hp - meCur, possessedMaxHp: side.possessedMaxHp || 0,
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

  if (action.kind === 'special') return comps; // ações sem dano (ex.: cura da possessão do Viego)

  if (action.kind === 'ability') {
    const slot = (action.model || attacker.model).slots[action.slot]; // action.model: habilidade de outro campeão (Sylas R)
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
    comps.push({ source: 'ability', slot: action.slot, label: action.label, type: action.type, raw: raw * critFactor(!!action.canCrit), est, note: notes.join('; ') });
    return comps;
  }

  if (action.kind === 'summoner') {
    if (action.sum?.kind === 'damage') {
      comps.push({ source: 'summoner', key: action.key, label: action.label, type: 'true', raw: action.sum.value, est: action.sum.est,
        note: ['dano total dos 5s', action.sum.note].filter(Boolean).join('; ') });
    }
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
    comps.push({ source: action.kind, itemId: action.itemId, runeId: action.runeId, label: action.label, type: resolveType(action.type, attacker), raw, est: r.est || action.est, note: notes.join('; ') });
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
  // redução fixa por golpe (ex.: W da Leona): é PRÉ-mitigação, limitada a uma % do golpe; não vale para dano verdadeiro
  let flat = 0;
  if (d.flatRed && comp.type !== 'true' && comp.raw > 0) flat = Math.min(d.flatRed, comp.raw * d.flatRedMaxPct);
  let dmg = (comp.raw - flat) * mult * (1 + amp);
  // Exaustão no atacante: reduz todo o dano que ele causa
  const outMult = opts.outMult ?? 1;
  if (outMult !== 1) { dmg *= outMult; ampNotes.push(`Exaustão -${Math.round((1 - outMult) * 100)}%`); }
  const afterRes = dmg;
  if (comp.type !== 'true' || opts.reduceTrue) dmg *= 1 - d.pctRed;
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
  return { maxHp, hp: maxHp * clamp(Number(side.startHpPct ?? 100), 1, 100) / 100, shield: def.shield, def, grievous: 0, grievousFrom: '', exhausted: 0, healed: 0, usedOnce: new Set() };
}

/** Feridas Dolorosas que um lado sofre (Incendiar, itens corta-cura do oponente). */
function applyGrievous(stTarget, amount, from) {
  if (amount > stTarget.grievous) { stTarget.grievous = amount; stTarget.grievousFrom = from; }
}

/**
 * Curas do atacante depois de um passo: roubo de vida (ataques), vampirismo universal (todo dano),
 * curas do cadastro (runas, itens, passivas) e o feitiço Curar. Tudo reduzido por Feridas Dolorosas e limitado à vida máxima.
 */
function healAfterStep(atk, def, action, comps, stA, stD, settings) {
  const parts = [];
  const t = atk.stats.total;
  const dealt = comps.reduce((s, c) => s + c.final, 0);
  const champDealt = dealt; // o alvo é sempre um campeão aqui
  const attackDealt = action.kind === 'attack' ? dealt : 0;
  if (t.lifesteal && attackDealt) parts.push({ label: `Roubo de Vida ${Math.round(t.lifesteal * 100)}%`, v: attackDealt * t.lifesteal });
  if (t.omnivamp && champDealt) parts.push({ label: `Vampirismo Universal ${Math.round(t.omnivamp * 100)}%`, v: champDealt * t.omnivamp });
  for (const h of atk.heals || []) {
    const trig = h.trigger || {};
    if (trig.action && trig.action !== action.id) continue;
    if (trig.slot && trig.slot !== action.slot) continue;
    if (trig.kind && trig.kind !== action.kind) continue;
    if (!trig.action && !trig.slot && !trig.kind && !(champDealt > 0)) continue;
    if (h.mode === 'once' && stA.usedOnce.has(h.label)) continue;
    let v = 0;
    try {
      const ctx = exprCtx(h.src, atk, def, h.slot ? abilityCtx(atk, h.slot).rank : 1, stD, stA);
      const x = evalExpr(h.expr, ctx);
      v = h.mode === 'vamp' ? x * champDealt : x;
    } catch (e) { parts.push({ label: `${h.label} (erro: ${e.message})`, v: 0, est: true }); continue; }
    if (v > 0) { parts.push({ label: h.label, v, est: !!h.est }); if (h.mode === 'once') stA.usedOnce.add(h.label); }
  }
  if (action.kind === 'summoner' && action.sum?.kind === 'heal') parts.push({ label: action.label, v: action.sum.value, est: action.sum.est });
  if (action.selfHeal) {
    try {
      const v = evalExpr(action.selfHeal.expr, exprCtx(action.selfHeal.src, atk, def, 1, stD, stA));
      parts.push({ label: action.label, v, est: !!action.selfHeal.est });
    } catch (e) { parts.push({ label: `${action.label} (erro: ${e.message})`, v: 0, est: true }); }
  }
  if (!parts.length) return null;
  const gross = parts.reduce((s, p) => s + p.v, 0);
  const cut = stA.grievous;
  let net = gross * (1 - cut);
  const room = atk.stats.total.hp - stA.hp;
  const wasted = Math.max(0, net - room);
  net = Math.min(net, room);
  stA.hp += net; stA.healed += net;
  return { parts, gross, cut, cutFrom: stA.grievousFrom, net, wasted, hpAfter: stA.hp, est: parts.some((p) => p.est) };
}

/** Roda a sequência de passos. */
/**
 * Simula a sequência. `resolve(key, flags)` devolve o lado a usar naquele momento (ex.: Viego possuindo,
 * Mordekaiser com atributos roubados); sem ele, usa `sides`.
 * flags: spirit[ator] = espírito arrancado pela Illaoi; possess[ator] = campeão possuído; steal = quem abriu o Reino da Morte;
 * usurp[ator] = Sylas já usurpou a ultimate.
 */
export function simulate(sides, steps, settings, resolve = null) {
  const sideFor = (k, flags) => (resolve ? resolve(k, flags) : sides[k]);
  const st = { A: initialState(sides.A), B: initialState(sides.B) };
  const flags = { spirit: {}, possess: {}, usurp: {}, steal: null };
  const rows = [];
  for (const [i, step] of steps.entries()) {
    const defKey = step.actor === 'A' ? 'B' : 'A';
    const before = JSON.parse(JSON.stringify(flags));
    // gatilhos que mudam o próprio atacante antes do golpe (possessão)
    const baseAtk = sideFor(step.actor, flags);
    const pre = baseAtk.actions.find((a) => a.id === step.actionId) || sides[step.actor].actions.find((a) => a.id === step.actionId);
    if (pre?.trigger === 'possess') {
      if (step.possess) flags.possess[step.actor] = step.possess; else { rows.push({ i, step, missing: true, why: 'Escolha o campeão possuído (clique na imagem ao lado da ação).', flagsBefore: before }); continue; }
    }
    const atk = sideFor(step.actor, flags); const def = sideFor(defKey, flags);
    const stA = st[step.actor]; const stD = st[defKey];
    // trocar de corpo (possessão) ou ganhar/perder vida máxima (Reino da Morte) mantém a % de vida
    for (const [s0, side] of [[stA, atk], [stD, def]]) {
      const mx = side.stats.total.hp;
      if (s0.maxHp && Math.abs(mx - s0.maxHp) > 0.01) { s0.hp *= mx / s0.maxHp; s0.maxHp = mx; }
    }
    const action = atk.actions.find((a) => a.id === step.actionId);
    if (!action) { rows.push({ i, step, missing: true, why: 'Ação não disponível neste momento.', flagsBefore: before }); continue; }
    if (action.needs && !flags[action.needs]?.[step.actor]) {
      rows.push({ i, step, action, missing: true, why: action.needs === 'usurp' ? 'Use "R · Usurpar" num passo anterior.' : 'Precisa de uma ação anterior.', flagsBefore: before }); continue;
    }
    const reps = clamp(Number(step.reps || 1), 1, 50);
    const comps = []; const effects = [];
    const sp = step.target === 'spirit' ? flags.spirit[step.actor] : null;
    const spiritComps = []; let spiritInfo = null;
    if (sp) spiritInfo = { hpBefore: sp.hp, max: sp.max, pct: sp.pct };
    for (let r = 0; r < reps; r++) {
      for (const c of rawComponents(atk, def, { ...action, type: step.typeOverride || action.type }, stD, { crit: step.crit, onHit: step.onHit })) {
        if (sp && sp.hp > 0) {
          // Teste de Espírito: o golpe acerta o espírito.
          // o espírito nasce com a vida atual, a armadura e a RM do alvo; não recebe escudos nem as reduções de dano dele
          const ss = { ...stD, hp: sp.hp, shield: 0, def: { ...stD.def, shield: 0, pctRed: 0, flatRed: 0 } };
          const onSpirit = applyComponent(atk, def, c, ss, { settings, outMult: 1 - stA.exhausted });
          const echoRaw = Math.min(c.raw * sp.pct, sp.hp);
          sp.hp = Math.max(0, sp.hp - onSpirit.final);
          spiritComps.push(onSpirit);
          // eco: % do dano ANTES da mitigação, limitado à vida do espírito; depois sofre armadura/RM, reduções e escudo do campeão
          const echo = { ...c, raw: echoRaw, label: `${c.label} — eco no campeão`,
            note: `${Math.round(c.raw)} de dano bruto × ${(sp.pct * 100).toFixed(1)}% de transmissão = ${Math.round(echoRaw)} bruto, que ainda passa pelas defesas de ${def.model.name}`, est: c.est || sp.est };
          comps.push(applyComponent(atk, def, echo, stD, { settings, outMult: 1 - stA.exhausted }));
        } else {
          comps.push(applyComponent(atk, def, c, stD, { settings, outMult: 1 - stA.exhausted }));
        }
      }
    }
    if (sp) {
      spiritInfo.hpAfter = sp.hp; spiritInfo.raw = spiritComps.reduce((s, c) => s + c.raw, 0); spiritInfo.final = spiritComps.reduce((s, c) => s + c.final, 0);
      spiritInfo.comps = spiritComps;
      if (sp.hp <= 0) {
        delete flags.spirit[step.actor];
        effects.push(`Espírito destruído: ${def.model.name} vira Recipiente (lentidão de 80% e Tentáculos surgem para golpeá-lo)`);
      }
    }
    const dealt = comps.reduce((s, c) => s + c.final, 0);
    // gatilhos de interação
    if (action.trigger === 'spirit') {
      const info = atk.spiritInfo;
      if (info) {
        flags.spirit[step.actor] = { hp: stD.hp, max: stD.hp, pct: info.pct, est: info.est };
        effects.push(`Espírito de ${def.model.name} arrancado (${Math.round(stD.hp)} de vida, dura 7s): nos próximos golpes, clique no alvo para golpear o espírito. Transmissão: ${(info.pct * 100).toFixed(1)}% do dano bruto, que ainda passa pelas defesas do campeão.`);
      } else effects.push('Aprenda a E (rank 1 ou mais) para arrancar o espírito.');
    }
    if (action.trigger === 'steal') {
      if (atk.stealInfo) { flags.steal = step.actor; effects.push(atk.stealInfo.text); }
      else effects.push('Aprenda a R para abrir o Reino da Morte.');
    }
    if (action.trigger === 'usurp') { flags.usurp[step.actor] = true; effects.push(`Ultimate de ${def.model.name} usurpada: aparece nas ações dos próximos passos.`); }
    if (action.trigger === 'possess') effects.push(`${atk.realModel?.name || 'Viego'} possui ${atk.model.name.replace(/.*como /, '').replace(/\)$/, '')}: usa ataques, Q/W/E, atributos e itens dele até usar a R.`);
    if (flags.possess[step.actor] && action.slot === 'R' && action.kind !== 'special') {
      delete flags.possess[step.actor]; effects.push('A R encerra a possessão.');
    }
    // efeitos que não são dano
    if (action.kind === 'summoner') {
      const s = action.sum;
      if (s.kind === 'shield') { stA.shield += s.value; effects.push(`+${Math.round(s.value)} de escudo em ${atk.model.name}`); }
      if (s.kind === 'exhaust') { stD.exhausted = s.value; effects.push(`${def.model.name} causa ${Math.round(s.value * 100)}% menos dano nos próximos passos (dura 3s)`); }
      if (s.kind === 'damage' && s.grievous) { applyGrievous(stD, s.grievous, action.label); effects.push(`Feridas Dolorosas ${Math.round(s.grievous * 100)}% em ${def.model.name}`); }
    }
    const gwAmt = settings?.grievousAmount ?? 0.4;
    if (atk.grievousItem && atk.grievousItem.when === 'dealt' && dealt > 0 && stD.grievous < gwAmt) {
      applyGrievous(stD, gwAmt, atk.grievousItem.name); effects.push(`Feridas Dolorosas ${Math.round(gwAmt * 100)}% em ${def.model.name} (${atk.grievousItem.name})`);
    }
    if (def.grievousItem && def.grievousItem.when === 'attacked' && action.kind === 'attack' && stA.grievous < gwAmt) {
      applyGrievous(stA, gwAmt, def.grievousItem.name); effects.push(`Feridas Dolorosas ${Math.round(gwAmt * 100)}% em ${atk.model.name} (${def.grievousItem.name} ao ser atacado)`);
    }
    // o espírito conta como campeão (o Tentáculo cura a Illaoi ao acertá-lo)
    const heal = healAfterStep(atk, def, action, sp ? [...comps, ...spiritComps] : comps, stA, stD, settings);
    rows.push({ i, step, action, actor: step.actor, target: defKey, comps, effects, heal, spirit: spiritInfo, flagsBefore: before,
      atkModel: atk.model, total: dealt, raw: comps.reduce((s, c) => s + c.raw, 0),
      hpAfter: stD.hp, shieldAfter: stD.shield, maxHp: def.stats.total.hp,
      actorHp: stA.hp, actorShield: stA.shield, actorMaxHp: atk.stats.total.hp });
  }
  return { rows, end: st, flags };
}

/** Visão geral: cada ação de `atk` aplicada uma vez em `def` com vida cheia. */
export function overview(atk, def, settings, critMode = 'exp') {
  return atk.actions.filter((a) => a.kind !== 'special' && !a.needs && (a.kind !== 'summoner' || a.sum?.kind === 'damage')).map((a) => {
    const state = initialState(def);
    const comps = rawComponents(atk, def, a, state, { crit: critMode, onHit: true }).map((c) => applyComponent(atk, def, c, state, { settings }));
    const byType = { physical: 0, magic: 0, true: 0 };
    for (const c of comps) byType[c.type] = (byType[c.type] || 0) + c.final;
    return { action: a, comps, raw: comps.reduce((s, c) => s + c.raw, 0), final: comps.reduce((s, c) => s + c.final, 0), byType,
      est: comps.some((c) => c.est), maxHp: def.stats.total.hp };
  });
}
