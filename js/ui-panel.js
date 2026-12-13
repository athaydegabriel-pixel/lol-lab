// Counter: dois campeões, itens, runas, estados, visão geral e sequência de cenário.
import { $, $$, esc, fmt, pct, gameText, DAMAGE_TYPES, clamp, stripTags, ROLE_PT, ITEM_TAG_PT, tPT } from './util.js';
import { openPicker } from './picker.js';
import { SUMMONER_FX } from './summoners.js';

const SHARD_ICON = {
  5008: 'StatModsAdaptiveForceIcon', 5005: 'StatModsAttackSpeedIcon', 5007: 'StatModsCDRScalingIcon', 5010: 'StatModsMovementSpeedIcon',
  5001: 'StatModsHealthPlusIcon', 5011: 'StatModsHealthScalingIcon', 5013: 'StatModsTenacityIcon', 5002: 'StatModsArmorIcon', 5003: 'StatModsMagicResIcon',
};
// Ícone genérico de ataque básico (espada), desenhado aqui para não depender de arquivo externo.
const AA_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#1b2633"/><path d="M46 10h8v8L30 42l-8-8z" fill="#c8a55a"/><path d="M20 36l8 8-4 4-3-3-6 6-4-4 6-6-3-3z" fill="#8b9bab"/></svg>');
const svgIcon = (bg, fg, text) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="${bg}"/><text x="32" y="42" font-family="Arial" font-weight="bold" font-size="28" text-anchor="middle" fill="${fg}">${text}</text></svg>`);
const CRIT_IMG = 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/3031.png';
const CRIT_OPTS = [
  { id: 'exp', name: 'Crítico esperado (pela chance)', short: 'esperado', img: CRIT_IMG },
  { id: 'none', name: 'Sem crítico', short: 'sem crít.', img: svgIcon('#1b2633', '#8b9bab', '0%') },
  { id: 'always', name: 'Sempre crítico', short: 'sempre', img: svgIcon('#4a2a10', '#ffcf6b', '!!') },
];
const TYPE_OPTS = [
  { id: '', name: 'Tipo automático (o da habilidade)', short: 'auto', img: svgIcon('#1b2633', '#dfe6ee', 'A') },
  { id: 'physical', name: 'Físico', short: 'físico', img: svgIcon('#5a3311', '#e08a3c', 'F') },
  { id: 'magic', name: 'Mágico', short: 'mágico', img: svgIcon('#112c52', '#5aa6ff', 'M') },
  { id: 'true', name: 'Verdadeiro', short: 'verdad.', img: svgIcon('#3a3a3a', '#ffffff', 'V') },
];
const ONHIT_ICON = 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/3153.png';
const shardImg = (id) => `https://ddragon.leagueoflegends.com/cdn/img/perk-images/StatMods/${SHARD_ICON[id] || 'StatModsAdaptiveForceIcon'}.png`;
import { prepareSide, overview, simulate, defenseOf, buffValues, SOURCE_LABEL } from './engine.js';
import { renderTooltip, SLOTS, abilityCtx } from './champion.js';
import { evalCalc, computeStats, emptyBonus } from './calc.js';
import { shardRows, SHARD_NAMES } from './gear.js';

export const LANES = [
  { id: 'top', label: 'Topo' }, { id: 'jungle', label: 'Selva' }, { id: 'mid', label: 'Meio' },
  { id: 'bot', label: 'Atirador' }, { id: 'support', label: 'Suporte' },
];
/** Nível máximo da rota: a missão do topo (temporada 2026, patch 16.1+) libera os níveis 19 e 20. */
export const levelCap = (env, lane) => (lane === 'top' && env.season >= 16 ? 20 : 18);
/** Espaços de item: a missão do atirador (2026) libera um 7º espaço. */
export const itemSlots = (env, lane) => (lane === 'bot' && env.season >= 16 ? 7 : 6);
const DEFAULT_SUMS = { A: ['SummonerFlash', 'SummonerDot'], B: ['SummonerFlash', 'SummonerExhaust'] };
const DEFAULT_LANE = { A: 'top', B: 'support' };

export const DEFAULT_STATE = {
  A: {
    champ: 'Illaoi', lane: 'top', summoners: ['SummonerFlash', 'SummonerDot'], level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: ['3071', '3053', '', '', '', ''],
    runes: { primaryStyle: 8000, keystone: 8010, primary: [], secondaryStyle: 8400, secondary: [], shards: [5008, 5008, 5011] },
    buffsOn: [], manual: { armor: 0, mr: 0, shield: 0, pctRed: 0, flatRed: 0 }, startHpPct: 100, stacks: 0, runeStacks: 0,
  },
  B: {
    champ: 'Leona', lane: 'support', summoners: ['SummonerFlash', 'SummonerExhaust'], level: 11, ranks: { Q: 3, W: 5, E: 1, R: 2 }, items: ['3190', '', '', '', '', ''],
    runes: { primaryStyle: 8400, keystone: 8439, primary: [], secondaryStyle: 8300, secondary: [], shards: [5008, 5008, 5011] },
    buffsOn: ['reg:leona-w'], manual: { armor: 0, mr: 0, shield: 0, pctRed: 0, flatRed: 0 }, startHpPct: 100, stacks: 0, runeStacks: 0,
  },
  steps: [
    { actor: 'A', actionId: 'illaoi-w-real', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'AA', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'illaoi-tentaculo', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'sum:SummonerDot', reps: 1, crit: 'exp', onHit: true },
  ],
  overviewCrit: 'exp',
};

const typeBadge = (t) => `<span class="dt ${DAMAGE_TYPES[t]?.cls || ''}">${esc(DAMAGE_TYPES[t]?.label || t)}</span>`;
const estBadge = (note) => `<span class="badge-est" title="${esc(note || 'Valor estimado: a fórmula tem partes que dependem de condições ou foram deduzidas')}">estimado</span>`;

export function autoRanks(level, model) {
  const r = level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0;
  let pts = level - r;
  const out = { Q: 0, W: 0, E: 0, R: r };
  for (const s of ['Q', 'W', 'E']) if (pts > 0) { out[s] = 1; pts--; }
  for (const s of ['Q', 'W', 'E']) {
    const max = model?.slots[s]?.maxRank ?? 5;
    const cap = Math.min(max, Math.ceil(level / 2));
    while (pts > 0 && out[s] < cap) { out[s]++; pts--; }
  }
  return out;
}

export class Panel {
  constructor(root, app) {
    this.root = root; this.app = app;
    this.sides = { A: null, B: null };
  }

  get env() { return this.app.env; }
  get state() { return this.app.state; }

  async loadModels() {
    this.extra = {};
    for (const k of ['A', 'B']) {
      const champ = this.state[k].champ;
      this.sides[k] = { model: await this.app.model(champ) };
      const pos = this.state[k].inter?.possess;
      if (pos && this.env.champList[pos]) await this.extraModel(pos);
    }
  }

  /** Carrega (e guarda) o modelo de outro campeão usado numa interação (ex.: alvo da possessão do Viego). */
  async extraModel(id) {
    this.extra ||= {};
    if (!this.extra[id]) this.extra[id] = await this.app.model(id);
    return this.extra[id];
  }

  /** Interações especiais disponíveis para o campeão (cadastro em formulas/). */
  interactionsOf(model) { return this.env.registry.champions[model.id]?.interactions || {}; }

  build() {
    const env = this.env;
    const realModels = {};
    for (const k of ['A', 'B']) realModels[k] = this.sides[k]?.realModel || this.sides[k]?.model;
    for (const k of ['A', 'B']) {
      const st = this.state[k];
      const realModel = realModels[k];
      if (!realModel) continue;
      const other = k === 'A' ? 'B' : 'A';
      st.inter ||= {};
      const inter = this.interactionsOf(realModel);
      let model = realModel; let possessed = null;
      // Viego: Possessão — usa ataques, habilidades básicas, atributos base e itens do alvo; mantém a própria R, runas e feitiços.
      if (inter.possess && st.inter.possess && this.extra?.[st.inter.possess]) {
        possessed = this.extra[st.inter.possess];
        model = {
          ...possessed, realModel, possessedBy: realModel, _tips: null,
          name: `${realModel.name} (como ${possessed.name})`,
          slots: { ...possessed.slots, P: realModel.slots.P, R: realModel.slots.R },
          actions: [
            ...possessed.actions.filter((a) => a.slot !== 'R' && a.slot !== 'P'),
            ...realModel.actions.filter((a) => a.slot === 'R'),
            { id: 'viego-possessao', kind: 'special', slot: 'P', label: 'Passiva · Possessão (cura ao possuir)',
              selfHeal: { expr: `calc('${inter.possess.healCalc}') / 100 * possessedMaxHp`, src: realModel.slots.P.src } },
          ],
          autoBuffs: possessed.autoBuffs.filter((b) => b.slot !== 'R' && b.slot !== 'P'),
        };
      }
      this.fixRunes(st.runes);
      this.fixRunes(st.runes);
      if (!LANES.some((l) => l.id === st.lane)) st.lane = DEFAULT_LANE[k];
      if (!Array.isArray(st.summoners) || st.summoners.length !== 2) st.summoners = [...DEFAULT_SUMS[k]];
      const nSlots = itemSlots(env, st.lane);
      st.items = Array.from({ length: nSlots }, (_, i) => st.items[i] || '');
      st.level = clamp(Number(st.level) || 1, 1, levelCap(env, st.lane));
      // Possessão do oponente: Viego usa os itens dele
      const items = possessed && possessed.id === realModels[other]?.id ? [...this.state[other].items] : [...st.items];
      const side = {
        key: k, model, realModel, possessed, lane: st.lane, summoners: [...st.summoners], level: st.level, ranks: { ...st.ranks }, items,
        runes: st.runes, buffsOn: new Set(st.buffsOn), manual: st.manual, startHpPct: st.startHpPct, stacks: Number(st.stacks) || 0,
        runeStacks: Number(st.runeStacks) || 0,
      };
      this.sides[k] = prepareSide(side, env);
      // Sylas: Usurpar — a ultimate do oponente com os atributos e o rank de R do Sylas
      if (inter.usurp && st.inter.usurp && realModels[other]) {
        const om = realModels[other];
        for (const a of om.actions.filter((x) => x.slot === 'R')) {
          this.sides[k].actions.push({ ...a, id: `usurp:${a.id}`, model: om, label: `R usurpada · ${a.label.replace(/^R · /, '')}`, est: true });
        }
      }
    }
    // Mordekaiser: Reino da Morte — rouba % dos atributos do alvo enquanto durar
    for (const k of ['A', 'B']) {
      const s = this.sides[k]; const o = this.sides[k === 'A' ? 'B' : 'A'];
      if (!s?.stats || !o?.stats) continue;
      const inter = this.interactionsOf(s.realModel || s.model);
      if (!(inter.steal && this.state[k].inter?.steal)) continue;
      const rank = s.ranks[inter.steal.slot] || 0;
      if (!rank) { s.notes.push('Reino da Morte: aprenda a R para roubar atributos.'); continue; }
      const dv = (s.model.slots[inter.steal.slot].src.dv || {})[inter.steal.dv.toLowerCase()];
      const pct = Array.isArray(dv) ? dv[rank] : (dv ?? 0.1);
      const t = o.stats.total;
      const stolen = { ad: t.ad * pct, ap: t.ap * pct, armor: t.armor * pct, mr: t.mr * pct, hp: t.hp * pct };
      const neg = Object.fromEntries(Object.entries(stolen).map(([kk, v]) => [kk, -v]));
      const rebuild = (side, extra) => prepareSide({ ...side, extraBonus: extra, buffsOn: side.buffsOn }, env);
      const sKey = k; const oKey = k === 'A' ? 'B' : 'A';
      const keepS = this.sides[sKey].actions.filter((a) => a.id.startsWith('usurp:'));
      this.sides[sKey] = rebuild(s, stolen); this.sides[sKey].actions.push(...keepS);
      this.sides[oKey] = rebuild(o, neg);
      this.sides[sKey].notes.push(`Reino da Morte: +${Math.round(pct * 100)}% dos atributos de ${o.model.name} (DA ${fmt(stolen.ad)}, PH ${fmt(stolen.ap)}, armadura ${fmt(stolen.armor)}, RM ${fmt(stolen.mr)}, vida ${fmt(stolen.hp)}).`);
      this.sides[oKey].notes.push(`Reino da Morte de ${s.realModel?.name || s.model.name}: −${Math.round(pct * 100)}% dos atributos principais.`);
    }
    // Illaoi: Teste de Espírito — % do eco e vida máxima do alvo da possessão
    for (const k of ['A', 'B']) {
      const s = this.sides[k]; const o = this.sides[k === 'A' ? 'B' : 'A'];
      if (!s?.stats) continue;
      const inter = this.interactionsOf(s.realModel || s.model);
      if (inter.spirit && this.state[k].inter?.spirit) {
        const rank = s.ranks[inter.spirit.slot] || 0;
        if (rank) {
          const r = evalCalc(s.model.slots[inter.spirit.slot].src, inter.spirit.calc, abilityCtx(s, inter.spirit.slot));
          s.spirit = { pct: r.pct || r.v <= 1 ? r.v : r.v / 100, est: r.est };
        }
      }
      if (s.possessed) {
        s.possessedMaxHp = s.possessed.id === o?.model?.id || s.possessed.id === o?.realModel?.id ? o.stats.total.hp : s.stats.total.hp;
      }
    }
  }

  /** Mantém a seleção de runas válida para o patch atual. */
  fixRunes(r) {
    const trees = this.env.trees;
    const tree = (id) => trees.find((t) => t.id === Number(id));
    let pri = tree(r.primaryStyle) || trees[0];
    r.primaryStyle = pri.id;
    const ks = pri.slots[0].runes;
    if (!ks.some((x) => x.id === Number(r.keystone))) r.keystone = ks[0].id;
    r.primary = [1, 2, 3].map((i, j) => {
      const opts = pri.slots[i]?.runes || [];
      return opts.some((x) => x.id === Number(r.primary?.[j])) ? Number(r.primary[j]) : opts[0]?.id;
    });
    let sec = tree(r.secondaryStyle);
    if (!sec || sec.id === pri.id) sec = trees.find((t) => t.id !== pri.id);
    r.secondaryStyle = sec.id;
    const secOpts = sec.slots.slice(1).flatMap((s, row) => s.runes.map((x) => ({ ...x, row })));
    const chosen = (r.secondary || []).map(Number).filter((id) => secOpts.some((o) => o.id === id));
    const rows = new Set(chosen.map((id) => secOpts.find((o) => o.id === id).row));
    for (const o of secOpts) { if (chosen.length >= 2) break; if (!rows.has(o.row)) { chosen.push(o.id); rows.add(o.row); } }
    r.secondary = chosen.slice(0, 2);
    const srows = this.env.shardRows;
    r.shards = srows.map((row, i) => (row.perks.includes(Number(r.shards?.[i])) ? Number(r.shards[i]) : row.perks[0]));
  }

  render() {
    if (!this.sides.A?.model || !this.sides.B?.model) { this.root.innerHTML = '<div class="empty"><span class="spinner"></span> Carregando campeões…</div>'; return; }
    this.build();
    const A = this.sides.A; const B = this.sides.B;
    const env = this.env;
    this.root.innerHTML = `
      <div class="counter-bar grid2">${this.headHTML(A)}${this.headHTML(B)}</div>
      <div class="grid2">
        ${this.sideHTML(A)}
        ${this.sideHTML(B)}
      </div>
      <div class="card" id="scenario">${this.scenarioHTML()}</div>
      <div class="card">
        <div class="row spread"><h2>Visão geral das habilidades</h2>
          <label>Crítico: <select data-k="overviewCrit">
            ${[['exp', 'esperado (pela chance)'], ['none', 'sem crítico'], ['always', 'sempre crítico']].map(([v, l]) => `<option value="${v}" ${this.state.overviewCrit === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select></label>
        </div>
        <p class="muted">Cada ação aplicada uma vez, isolada, no oponente com a vida inicial definida em "Estado e defesa" e os estados ligados (armadura, escudo, reduções). Ataque básico já inclui efeitos "ao acertar" dos itens. São os mesmos números do 1º golpe no cenário, antes de curas, Exaustão ou Feridas Dolorosas.</p>
        <div class="grid2">
          <div class="scroll">${this.overviewHTML(A, B)}</div>
          <div class="scroll">${this.overviewHTML(B, A)}</div>
        </div>
      </div>
      <div class="grid2" style="margin-top:.9rem">
        ${this.abilitiesHTML(A)}
        ${this.abilitiesHTML(B)}
      </div>`;
    this.bind();
  }

  /** Lembra se um quadro (details) está aberto: só muda quando você clica nele. */
  det(key, defOpen) {
    const saved = this.state.ui?.open?.[key];
    return (saved ?? defOpen) ? 'open' : '';
  }

  /* ----------------------------- barra fixa dos campeões ----------------------------- */
  headHTML(s) {
    const k = s.key; const st = this.state[k]; const env = this.env;
    const real = s.realModel || s.model; const m = s.model;
    const abil = SLOTS.map((slot) => {
      const sl = m.slots[slot]; if (!sl) return '';
      const rank = slot === 'P' ? '' : (s.ranks[slot] ?? 0);
      return `<span class="abil" tabindex="0"><img src="${sl.icon}" alt="${esc(sl.name)}"><span class="abil-key">${slot === 'P' ? 'P' : slot}${slot === 'P' ? '' : `<small>${rank}</small>`}</span>
        <span class="abil-tip ${k === 'B' ? 'right' : ''}">${this.abilityTipHTML(m, slot)}</span></span>`;
    }).join('');
    return `<div class="head ${k}">
      <span class="tag">${k === 'A' ? 'Seu' : 'Inimigo'}</span>
      <button class="champ-btn" data-side="${k}" data-champ-pick title="Trocar campeão">
        <img src="${env.patch.img.champ(real.dd.image.full)}" alt="">
        <span><b>${esc(s.possessed ? `${real.name} → ${s.possessed.name}` : real.name)}</b> <span class="swap">▾</span><br><span class="muted">nível ${s.level} · ${fmt(s.stats.total.hp)} vida</span></span>
      </button>
      <div class="abils">${abil}</div>
      <label class="lane">Rota <select data-side="${k}" data-lane>${LANES.map((l) => `<option value="${l.id}" ${st.lane === l.id ? 'selected' : ''}>${l.label}</option>`).join('')}</select></label>
    </div>`;
  }

  /** Quadro de resumo de uma habilidade (ao passar o mouse): descrição oficial e evolução rank a rank, sem itens. */
  abilityTipHTML(m, slot) {
    m._tips ||= {};
    if (m._tips[slot]) return m._tips[slot];
    const sl = m.slots[slot];
    const idx = ['Q', 'W', 'E', 'R'].indexOf(slot);
    const dd = (slot === 'P' || slot === 'R') && m.possessedBy ? m.possessedBy.dd : m.dd; // Viego possuindo: P e R continuam dele
    const ddSpell = slot === 'P' ? dd.passive : dd.spells?.[idx];
    const desc = stripTags(ddSpell?.description || '').slice(0, 420);
    const maxRank = slot === 'P' ? 0 : (sl.maxRank ?? 5);
    const ranks = Array.from({ length: maxRank }, (_, i) => i + 1);
    // atributos base do campeão no nível típico de cada rank (sem itens nem runas)
    const meAt = (lv) => computeStats(m, lv, emptyBonus());
    const rLevel = (r) => (slot === 'R' ? [6, 11, 16][r - 1] : Math.min(18, r * 2 - 1));
    const rows = m.actions.filter((a) => a.slot === slot && a.calc).slice(0, 6).map((a) => {
      const src = a.ref ? (sl.src.refs(a.ref) || sl.src) : sl.src;
      const cols = slot === 'P' ? [1, 6, 11, 18].map((lv) => evalCalc(src, a.calc, { rank: Math.max(1, Math.ceil(lv / 6)), level: lv, me: meAt(lv), statNames: this.sides.A.statNames, stacks: 0, isRanged: m.isRanged }))
        : ranks.map((r) => evalCalc(src, a.calc, { rank: r, level: rLevel(r), me: meAt(rLevel(r)), statNames: this.sides.A.statNames, stacks: 0, isRanged: m.isRanged }));
      return `<tr><td>${esc(a.label.split(' — ').pop())}</td>${cols.map((v) => `<td>${v.pct ? pct(v.v, 1) : fmt(v.v)}</td>`).join('')}</tr>`;
    }).join('');
    const head = slot === 'P' ? ['nív. 1', 'nív. 6', 'nív. 11', 'nív. 18'] : ranks.map((r) => `rank ${r}`);
    const html = `<b>${slot === 'P' ? 'Passiva' : slot} — ${esc(sl.name)}</b>
      <div class="tip-desc">${esc(desc)}</div>
      ${sl.cooldown ? `<div class="tip-meta">Recarga: ${sl.cooldown.slice(0, maxRank || 1).join(' / ')}s${sl.cost?.some(Boolean) ? ` · Custo: ${sl.cost.slice(0, maxRank || 1).join(' / ')}` : ''}</div>` : ''}
      ${rows ? `<table class="tip-table"><tr><th>valor</th>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows}</table><div class="tip-meta">${slot === 'P' ? 'Por nível do campeão' : `Rank a rank (no nível ${ranks.map(rLevel).join('/')})`}, só com os atributos base: sem itens nem runas. Os números da sua build ficam no cenário.</div>` : ''}`;
    m._tips[slot] = html;
    return html;
  }

  /** Interações especiais do campeão (cadastradas em formulas/). */
  interactionsHTML(s) {
    const k = s.key; const st = this.state[k]; const inter = this.interactionsOf(s.realModel || s.model);
    if (!Object.keys(inter).length) return '';
    const other = this.sides[k === 'A' ? 'B' : 'A'];
    const parts = [];
    if (inter.spirit) parts.push(`<label><input type="checkbox" data-side="${k}" data-inter="spirit" ${st.inter?.spirit ? 'checked' : ''}> E acertou: espírito de ${esc(other.model.name)} arrancado</label>
      <div class="buff-vals">${s.spirit ? `Eco: ${pct(s.spirit.pct, 1)} do dano bruto no espírito vira dano verdadeiro no campeão. Nos passos, clique no alvo para escolher campeão ou espírito.` : st.inter?.spirit ? 'Aprenda a E (rank ≥ 1).' : 'Golpes no espírito ecoam no campeão como dano verdadeiro.'}</div>`);
    if (inter.possess) parts.push(`<div class="row"><button class="small" data-side="${k}" data-possess-pick>${s.possessed ? `Possuindo: ${esc(s.possessed.name)} — trocar` : 'Possuir um campeão…'}</button>
      ${s.possessed ? `<button class="small ghost" data-side="${k}" data-possess-clear>encerrar possessão</button>` : ''}</div>
      <div class="buff-vals">Usa ataques, Q/W/E, atributos base e itens do possuído (itens do oponente se for ele); mantém runas, feitiços e a R.</div>`);
    if (inter.usurp) parts.push(`<label><input type="checkbox" data-side="${k}" data-inter="usurp" ${st.inter?.usurp ? 'checked' : ''}> R: usurpar a ultimate de ${esc(other.model.name)}</label>`);
    if (inter.steal) parts.push(`<label><input type="checkbox" data-side="${k}" data-inter="steal" ${st.inter?.steal ? 'checked' : ''}> R ativa: ${esc(other.model.name)} no Reino da Morte</label>`);
    return `<details ${this.det(`${k}-inter`, true)} data-dk="${k}-inter"><summary>Interações especiais</summary><div class="stack" style="margin-top:.4rem">${parts.join('')}</div></details>`;
  }

  /* ----------------------------- um lado ----------------------------- */
  sideHTML(s) {
    const k = s.key; const st = this.state[k]; const m = s.model; const env = this.env;
    const t = s.stats.total; const b = s.stats.base;
    const def = defenseOf(s);
    const rankSel = (slot) => {
      const max = slot === 'R' ? (m.slots.R.maxRank ?? 3) : (m.slots[slot].maxRank ?? 5);
      return `<label>${slot} <select data-side="${k}" data-rank="${slot}">${Array.from({ length: max + 1 }, (_, i) => `<option ${Number(s.ranks[slot]) === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label>`;
    };
    const itemSlot = (i) => {
      const id = st.items[i]; const it = id && env.allItems[id];
      return `<div class="item-slot ${it ? 'full' : ''}">
        <button class="item-btn" data-side="${k}" data-item-pick="${i}" title="${it ? esc(it.name) + ' — clique para trocar' : 'Escolher item ' + (i + 1)}">
          ${it ? `<img src="${env.patch.img.item(id)}" alt="${esc(it.name)}">` : '<span class="plus">+</span>'}</button>
        ${it ? `<button class="item-x" data-side="${k}" data-item-clear="${i}" title="Remover ${esc(it.name)}">×</button>` : ''}</div>`;
    };
    const itemNames = st.items.map((id) => env.allItems[id]?.name).filter(Boolean);
    const cap = levelCap(env, st.lane); const nSlots = itemSlots(env, st.lane);
    const statRows = [
      ['Vida', b.hp, t.hp - b.hp, t.hp], ['Mana', b.mana, t.mana - b.mana, t.mana], ['Dano de Ataque', b.ad, t.ad - b.ad, t.ad],
      ['Poder de Habilidade', 0, t.ap, t.ap], ['Armadura', b.armor, t.armor - b.armor, t.armor], ['Resistência Mágica', b.mr, t.mr - b.mr, t.mr],
    ];
    const notes = [...(s.notes || [])];
    if (!m.hasFormulas) notes.push('Este patch não tem as fórmulas deste campeão no CommunityDragon: só atributos.');
    const ehpP = (t.hp) * (1 + Math.max(0, def.armor) / 100);
    const ehpM = (t.hp) * (1 + Math.max(0, def.mr) / 100);
    return `<div class="card side ${k}">
      <div class="row">
        <label>Nível <input type="number" min="1" max="${cap}" value="${s.level}" data-side="${k}" data-level></label>
        <input type="range" min="1" max="${cap}" value="${s.level}" data-side="${k}" data-level style="flex:1">
        <span class="muted">máx. ${cap}</span>
      </div>
      ${s.level > 18 ? '<div class="muted small-note">Níveis 19 e 20 (missão do Topo): atributos seguem a mesma curva de crescimento — <span class="badge-est">estimado</span>. Habilidades, itens e runas ficam com os valores do nível 18.</div>' : ''}
      <div class="row" style="margin-top:.4rem">
        <div class="ranks">${['Q', 'W', 'E', 'R'].map(rankSel).join('')}</div>
        <button class="small" data-side="${k}" data-autorank>ranks automáticos</button>
      </div>
      <div class="loadout">
        <div><div class="lo-label">Itens</div><div class="items n${nSlots}">${Array.from({ length: nSlots }, (_, i) => itemSlot(i)).join('')}</div></div>
        <div><div class="lo-label">Runas</div>${this.runeButton(s)}</div>
        <div><div class="lo-label">Feitiços</div><div class="sums">${[0, 1].map((i) => this.sumSlot(s, i)).join('')}</div></div>
      </div>
      <div class="muted item-names">${itemNames.length ? itemNames.map(esc).join(' · ') : 'Clique num quadrado para escolher um item.'}${nSlots > 6 ? ' · 7º espaço: missão do Atirador' : ''}</div>
      ${this.runesOpen?.[k] ? `<div class="rune-editor">${this.runesHTML(s)}</div>` : ''}
      ${this.interactionsHTML(s)}
      <details ${this.det(`${k}-state`, true)} data-dk="${k}-state"><summary>Estado e defesa</summary>${this.stateHTML(s, def)}</details>
      <details ${this.det(`${k}-stats`, true)} data-dk="${k}-stats"><summary>Atributos (nível ${s.level})</summary>
        <table class="stats-table">
          <tr><th>Atributo</th><th>Base</th><th>Bônus</th><th>Total</th></tr>
          ${statRows.map(([l, bv, bo, tv]) => `<tr><td>${l}</td><td>${fmt(bv)}</td><td class="bonus">${bo ? '+' + fmt(bo) : ''}</td><td>${fmt(tv)}</td></tr>`).join('')}
          <tr><td>Velocidade de Ataque</td><td>${fmt(b.attackSpeed, 3)}</td><td class="bonus">+${pct(t.as)}</td><td>${fmt(t.attackSpeed, 3)}${t.attackSpeedUncapped > 2.5 ? ' (limite)' : ''}</td></tr>
          <tr><td>Chance de Crítico</td><td></td><td></td><td>${pct(t.critChance, 0)} · dano ${pct(s.critMult, 0)}</td></tr>
          <tr><td>Letalidade / % Pen. Armadura</td><td></td><td></td><td>${fmt(t.lethality)} / ${pct(t.armorPenPct, 0)}</td></tr>
          <tr><td>Pen. Mágica / % Pen. Mágica</td><td></td><td></td><td>${fmt(t.magicPen)} / ${pct(t.magicPenPct, 0)}</td></tr>
          <tr><td>Aceleração de Habilidade</td><td></td><td></td><td>${fmt(t.haste)}</td></tr>
          <tr><td>Velocidade de Movimento</td><td></td><td></td><td>${fmt(t.ms)}</td></tr>
          <tr><td>Roubo de Vida / Vampirismo Universal</td><td></td><td></td><td>${pct(t.lifesteal || 0, 0)} / ${pct(t.omnivamp || 0, 0)}</td></tr>
          <tr><td>Vida efetiva (físico / mágico)</td><td></td><td></td><td>${fmt(ehpP)} / ${fmt(ehpM)}</td></tr>
        </table>
        <p class="muted">Vida efetiva usa armadura e RM com os estados ligados, sem penetração do oponente. Força adaptativa virou ${s.stats.adaptiveTo === 'ad' ? 'Dano de Ataque' : 'Poder de Habilidade'}.</p>
      </details>
      ${s.championNotes ? `<p class="notice" style="margin-top:.6rem">${esc(s.championNotes)}</p>` : ''}
      ${notes.length ? `<p class="notice" style="margin-top:.6rem">${notes.map(esc).join('<br>')}</p>` : ''}
    </div>`;
  }

  /** Botão único das runas: essencial grande, árvore secundária pequena e mini fragmentos. Abre/fecha o editor. */
  runeButton(s) {
    const k = s.key; const r = this.state[k].runes; const trees = this.env.trees; const img = this.env.patch.img.rune;
    const all = trees.flatMap((t) => t.slots.flatMap((sl) => sl.runes));
    const ks = all.find((x) => x.id === Number(r.keystone)); const sec = trees.find((t) => t.id === Number(r.secondaryStyle));
    const open = !!this.runesOpen?.[k];
    const names = [ks?.name, sec?.name, ...(r.shards || []).map((id) => SHARD_NAMES[id])].filter(Boolean).join(' · ');
    return `<button class="rune-btn ${open ? 'open' : ''}" data-side="${k}" data-rune-toggle title="${esc(names)} — clique para ${open ? 'fechar' : 'trocar runas e fragmentos'}">
      ${ks ? `<img class="ks" src="${img(ks.icon)}" alt="${esc(ks.name)}">` : ''}
      <span class="rb-side">${sec ? `<img class="sec" src="${img(sec.icon)}" alt="${esc(sec.name)}">` : ''}
        <span class="mini-shards">${(r.shards || []).map((id) => `<img src="${shardImg(id)}" alt="">`).join('')}</span></span>
      <span class="rb-caret">${open ? '▴' : '▾'}</span></button>`;
  }

  sumSlot(s, i) {
    const k = s.key; const key = this.state[k].summoners[i]; const sp = this.env.summoners[key];
    const fx = s.actions.find((a) => a.id === `sum:${key}`);
    const tip = sp ? `${sp.name}${fx ? ` — ${fmt(fx.sum.value * (fx.sum.kind === 'exhaust' ? 100 : 1))}${fx.sum.kind === 'exhaust' ? '%' : ''} (${SUMMONER_FX[key].label})` : ' — sem efeito no cálculo de dano'}` : 'Escolher feitiço';
    return `<button class="sum-btn" data-side="${k}" data-sum-pick="${i}" title="${esc(tip)}">${sp ? `<img src="${this.env.patch.dd(`img/spell/${sp.image.full}`)}" alt="${esc(sp.name)}">` : '+'}</button>`;
  }

  /** Ícone de uma ação ou componente (habilidade, item, runa, feitiço, ataque básico). */
  actionIcon(sideKey, a) {
    const side = this.sides[sideKey]; const env = this.env;
    const kind = a.kind || a.source;
    if (kind === 'attack') return AA_ICON;
    if (kind === 'ability' && a.slot && side.model.slots[a.slot]) return side.model.slots[a.slot].icon;
    if (kind === 'item' && a.itemId) return env.patch.img.item(a.itemId);
    if (kind === 'rune' && a.runeId) {
      const rr = env.trees.flatMap((t) => t.slots.flatMap((sl) => sl.runes)).find((x) => x.id === Number(a.runeId));
      if (rr) return env.patch.img.rune(rr.icon);
    }
    if (kind === 'summoner' && a.key && env.summoners[a.key]) return env.patch.dd(`img/spell/${env.summoners[a.key].image.full}`);
    return AA_ICON;
  }

  /** Ícones pequenos das runas escolhidas, mostrados no título da seção. */
  runeSummary(s) {
    const r = this.state[s.key].runes; const trees = this.env.trees; const img = this.env.patch.img.rune;
    const find = (id) => trees.flatMap((t) => t.slots.flatMap((sl) => sl.runes)).find((x) => x.id === Number(id));
    const ks = find(r.keystone); const sec = trees.find((t) => t.id === Number(r.secondaryStyle));
    return `<span class="rune-sum">${ks ? `<img src="${img(ks.icon)}" alt="" title="${esc(ks.name)}">` : ''}${sec ? `<img class="sm" src="${img(sec.icon)}" alt="" title="${esc(sec.name)}">` : ''}
      <span class="muted">${esc(ks?.name || '')}${sec ? ' + ' + esc(sec.name) : ''}</span></span>`;
  }

  runesHTML(s) {
    const k = s.key; const r = this.state[k].runes; const trees = this.env.trees; const img = this.env.patch.img.rune;
    const pri = trees.find((t) => t.id === Number(r.primaryStyle)); const sec = trees.find((t) => t.id === Number(r.secondaryStyle));
    const tip = (x) => esc(`${x.name}\n\n${stripTags(x.shortDesc || x.longDesc || '')}`);
    const runeBtn = (x, on, attrs, size = '') => `<button class="rune-ic ${size} ${on ? 'on' : ''}" data-side="${k}" ${attrs} title="${tip(x)}"><img src="${img(x.icon)}" alt="${esc(x.name)}"></button>`;
    const styleRow = (field, cur, exclude) => `<div class="style-row">${trees.map((t) => {
      const dis = exclude && t.id === exclude;
      return `<button class="style-ic ${t.id === Number(cur) ? 'on' : ''}" data-side="${k}" data-rune-style="${field}" data-id="${t.id}" ${dis ? 'disabled' : ''} title="${esc(t.name)}${dis ? ' (já é a principal)' : ''}"><img src="${img(t.icon)}" alt="${esc(t.name)}"></button>`;
    }).join('')}</div>`;
    const priRows = [1, 2, 3].map((i) => `<div class="rune-row">${pri.slots[i].runes.map((x) => runeBtn(x, Number(r.primary[i - 1]) === x.id, `data-rune-pick="primary" data-idx="${i - 1}" data-id="${x.id}"`)).join('')}</div>`).join('');
    const secIds = (r.secondary || []).map(Number);
    const secRows = sec.slots.slice(1).map((sl, row) => `<div class="rune-row">${sl.runes.map((x) => runeBtn(x, secIds.includes(x.id), `data-rune-pick="secondary" data-row="${row}" data-id="${x.id}"`, 'sm')).join('')}</div>`).join('');
    const srows = this.env.shardRows;
    const shardRowsHTML = srows.map((row, i) => `<div class="rune-row shard-row">${row.perks.map((id) => `<button class="shard-ic ${Number(r.shards[i]) === id ? 'on' : ''}" data-side="${k}" data-rune-pick="shards" data-idx="${i}" data-id="${id}" title="${esc((row.label ? row.label + ': ' : '') + (SHARD_NAMES[id] || id))}"><img src="${shardImg(id)}" alt="${esc(SHARD_NAMES[id] || id)}"></button>`).join('')}</div>`).join('');
    const chosenName = (id) => trees.flatMap((t) => t.slots.flatMap((sl) => sl.runes)).find((x) => x.id === Number(id))?.name || '';
    return `<div class="rune-page">
      <div class="rune-tree pri" style="--tc:${treeColor(pri.id)}">
        <div class="tree-head"><img src="${img(pri.icon)}" alt=""><b>${esc(pri.name)}</b></div>
        ${styleRow('primaryStyle', pri.id)}
        <div class="rune-label">Runa essencial</div>
        <div class="rune-row keystones">${pri.slots[0].runes.map((x) => runeBtn(x, Number(r.keystone) === x.id, `data-rune-pick="keystone" data-id="${x.id}"`, 'lg')).join('')}</div>
        ${priRows}
        <div class="rune-chosen muted">${[r.keystone, ...r.primary].map(chosenName).filter(Boolean).map(esc).join(' · ')}</div>
      </div>
      <div class="rune-tree sec" style="--tc:${treeColor(sec.id)}">
        <div class="tree-head"><img src="${img(sec.icon)}" alt=""><b>${esc(sec.name)}</b></div>
        ${styleRow('secondaryStyle', sec.id, pri.id)}
        <div class="rune-label">Secundária: escolha 2 de linhas diferentes</div>
        ${secRows}
        <div class="rune-label">Fragmentos</div>
        ${shardRowsHTML}
        <div class="rune-chosen muted">${secIds.map(chosenName).filter(Boolean).map(esc).join(' · ')}<br>${srows.map((row, i) => esc(SHARD_NAMES[r.shards[i]] || '')).join(' · ')}</div>
      </div>
    </div>`;
  }

  stateHTML(s, def) {
    const k = s.key; const st = this.state[k];
    const buffs = s.buffs.map((bf) => {
      const on = s.buffsOn.has(bf.id);
      const v = buffValues(s, bf);
      const parts = [];
      if (v.armor) parts.push(`+${fmt(v.armor)} armadura`);
      if (v.mr) parts.push(`+${fmt(v.mr)} RM`);
      if (v.shield) parts.push(`escudo ${fmt(v.shield)}`);
      if (v.pctRed) parts.push(`-${pct(v.pctRed)} dano`);
      if (v.flatRed) parts.push(`-${fmt(v.flatRed)} por golpe${v.flatRedMaxPct < 1 ? ` (máx. ${pct(v.flatRedMaxPct, 0)} do golpe)` : ''}`);
      if (v.notes.length) parts.push(v.notes.join('; '));
      return `<label><input type="checkbox" data-side="${k}" data-buff="${esc(bf.id)}" ${on ? 'checked' : ''}> ${esc(bf.label)} ${v.est ? estBadge('Detectado automaticamente pelo nome da fórmula ou dependente de condição') : ''}</label>
        <div class="buff-vals">${parts.join(' · ') || 'sem efeito numérico detectado'}</div>`;
    }).join('');
    const man = st.manual;
    const num = (key, label, step = 1) => `<label>${label} <input type="number" step="${step}" data-side="${k}" data-manual="${key}" value="${man[key] ?? 0}"></label>`;
    return `<div class="stack" style="margin-top:.5rem">
      <div class="row">
        <label>Vida inicial (%) <input type="number" min="1" max="100" data-side="${k}" data-field="startHpPct" value="${st.startHpPct}"></label>
        <label title="Para fórmulas que dependem de acúmulos do campeão">Acúmulos <input type="number" min="0" data-side="${k}" data-field="stacks" value="${st.stacks}"></label>
        <label title="Conquistador, Colheita Sombria etc.">Acúmulos de runa <input type="number" min="0" data-side="${k}" data-field="runeStacks" value="${st.runeStacks}"></label>
      </div>
      <div class="buff-list">${buffs || '<span class="muted">Nenhum estado defensivo encontrado para este campeão, itens e runas.</span>'}</div>
      <div class="row">${num('armor', '+Armadura')}${num('mr', '+RM')}${num('shield', 'Escudo')}${num('pctRed', '% redução')}${num('flatRed', 'Redução fixa/golpe')}</div>
      <div class="muted">Defesa agora: ${fmt(def.armor)} armadura · ${fmt(def.mr)} RM · escudo ${fmt(def.shield)}${def.pctRed ? ` · -${pct(def.pctRed)} dano` : ''}${def.flatRed ? ` · -${fmt(def.flatRed)}/golpe` : ''}</div>
    </div>`;
  }

  /* ----------------------------- visão geral ----------------------------- */
  overviewHTML(atk, def) {
    const rows = overview(atk, def, this.env.registry.settings, this.state.overviewCrit);
    const body = rows.map((r) => {
      const types = [...new Set(r.comps.map((c) => c.type))];
      const note = r.comps.map((c) => c.note).filter(Boolean).join(' | ');
      return `<tr><td><span class="who"><img class="ico sm" src="${this.actionIcon(atk.key, r.action)}" alt=""> ${esc(r.action.label.replace(/^(Item|Runa|Feitiço) · /, ''))}</span> ${r.est ? estBadge(note) : ''}<br><span class="badge-src">${SOURCE_LABEL[r.action.kind] || r.action.kind}</span>
          ${r.action.trigger && r.action.trigger !== 'proc' ? `<span class="badge-src">${esc(triggerLabel(r.action.trigger))}</span>` : ''}</td>
        <td>${types.map(typeBadge).join(' ')}</td>
        <td class="num">${fmt(r.raw)}</td><td class="num"><b>${fmt(r.final)}</b></td><td class="num">${pct(r.final / r.maxHp)}</td></tr>`;
    }).join('');
    return `<h3><span class="actor-${atk.key}">${esc(atk.model.name)}</span> → <span class="actor-${def.key}">${esc(def.model.name)}</span></h3>
      <table class="result"><tr><th>Ação</th><th>Tipo</th><th class="num">Bruto</th><th class="num">Final</th><th class="num">% vida</th></tr>${body}</table>`;
  }

  /* ----------------------------- habilidades com texto ----------------------------- */
  abilitiesHTML(s) {
    const m = s.model;
    return `<div class="card"><h3>Habilidades de ${esc(m.name)} (valores no rank e nível atuais)</h3>
      ${SLOTS.map((slot) => {
        const sl = m.slots[slot];
        const rank = slot === 'P' ? '' : ` · rank ${s.ranks[slot] ?? 0}/${sl.maxRank}`;
        return `<div class="spell"><img src="${sl.icon}" alt=""><div><b>${slot === 'P' ? 'Passiva' : slot} — ${esc(sl.name)}</b><span class="muted">${rank}</span>
          <div>${gameText(renderTooltip(m, slot, s))}</div>
          ${sl.cooldown ? `<div class="meta">Recarga: ${sl.cooldown.join(' / ')}s${sl.cost?.some(Boolean) ? ` · Custo: ${sl.cost.join(' / ')}` : ''}</div>` : ''}</div></div>`;
      }).join('')}
    </div>`;
  }

  /* ----------------------------- cenário ----------------------------- */
  scenarioHTML() {
    const steps = this.state.steps;
    const sideOf = (k) => this.sides[k];
    const champImg = (k) => this.env.patch.img.champ((sideOf(k).realModel || sideOf(k).model).dd.image.full);
    const short = (label) => label.replace(/^(Item|Runa|Feitiço) · /, '');
    const sim = simulate(this.sides, steps, this.env.registry.settings);
    const compTable = (r) => `<table class="result comp-table">
        <tr><th>Componente</th><th>Tipo</th><th class="num">Bruto</th><th class="num">Resist. → multiplicador</th><th class="num">Reduções</th><th class="num">Escudo</th><th class="num">Final</th><th class="num">Vida depois</th></tr>
        ${r.comps.map((c) => `<tr><td><span class="who"><img class="ico sm" src="${this.actionIcon(r.actor, c)}" alt="" title="${esc(SOURCE_LABEL[c.source] || c.source)}"> ${esc(short(c.label))}</span> ${c.est ? estBadge(c.note) : ''}${c.note ? `<br><small>${esc(c.note)}</small>` : ''}</td>
          <td>${typeBadge(c.type)}</td><td class="num">${fmt(c.raw)}</td>
          <td class="num">${c.effRes != null ? `${fmt(c.effRes)} → ×${c.mult.toFixed(3)}` : '—'}${c.amp || c.ampNotes?.length ? `<br>${c.amp ? '+' + pct(c.amp) + ' ' : ''}(${esc(c.ampNotes.join(', '))})` : ''}</td>
          <td class="num">${c.flatRed ? '-' + fmt(c.flatRed) : ''}${c.afterRes - c.final - c.flatRed > 0.5 ? ` -${fmt(c.afterRes - c.final - c.flatRed)}%` : ''}</td>
          <td class="num">${c.absorbed ? fmt(c.absorbed) : ''}</td><td class="num"><b>${fmt(c.final)}</b></td><td class="num">${fmt(c.hpAfter)}</td></tr>`).join('')}
      </table>`;

    const stepCards = steps.map((st, i) => {
      const acts = sideOf(st.actor).actions;
      if (!acts.some((a) => a.id === st.actionId)) st.actionId = acts[0]?.id;
      const act = acts.find((a) => a.id === st.actionId);
      const other = st.actor === 'A' ? 'B' : 'A';
      const r = sim.rows[i];
      const spiritOk = !!sideOf(st.actor).spirit;
      const onSpirit = spiritOk && st.target === 'spirit';
      const crit = CRIT_OPTS.find((o) => o.id === (st.crit || 'exp'));
      const typ = TYPE_OPTS.find((o) => o.id === (st.typeOverride || ''));
      const types = r && !r.missing ? [...new Set(r.comps.map((c) => c.type))] : [];
      const est = r && !r.missing && r.comps.some((c) => c.est);
      const result = !r || r.missing ? '<span class="muted">ação não disponível</span>'
        : !r.comps.length ? `<span class="muted">sem dano direto</span><span class="res-hp">${hpBar(r.hpAfter, r.shieldAfter, r.maxHp)}</span>`
        : `<span class="res-types">${types.map(typeBadge).join(' ') || '<span class="muted">sem dano</span>'}</span>
           <span class="res-num" title="dano bruto → dano final">${fmt(r.raw)} → <b>${fmt(r.total)}</b></span>${est ? estBadge('Há componentes estimados: abra os detalhes') : ''}
           <span class="res-hp">${hpBar(r.hpAfter, r.shieldAfter, r.maxHp)}</span>`;
      const extra = r && !r.missing && (r.heal || r.effects.length) ? `<div class="step-extra">
          ${r.effects.map((e) => `<div class="fx">✦ ${esc(e)}</div>`).join('')}
          ${r.heal ? `<div class="heal">✚ <b>${esc(sideOf(r.actor).model.name)} cura ${fmt(r.heal.net)}</b> ${r.heal.est ? estBadge('Cura com partes estimadas') : ''}
            <small>(${r.heal.parts.map((p) => `${esc(p.label)}: ${fmt(p.v)}`).join(' · ')}${r.heal.cut ? ` · −${pct(r.heal.cut, 0)} Feridas Dolorosas (${esc(r.heal.cutFrom)})` : ''}${r.heal.wasted > 0.5 ? ` · ${fmt(r.heal.wasted)} acima da vida máxima` : ''})</small>
            <span class="res-hp">${hpBar(r.actorHp, r.actorShield, r.actorMaxHp)}</span></div>` : ''}
          ${!r.heal && r.action.kind === 'summoner' ? `<div class="res-hp"><small>${esc(sideOf(r.actor).model.name)}:</small> ${hpBar(r.actorHp, r.actorShield, r.actorMaxHp)}</div>` : ''}
        </div>` : '';
      return `<div class="step-card actor-${st.actor}">
        <div class="step-ctrl">
          <span class="step-n">${i + 1}</span>
          <button class="ico-btn actor" data-step-flip="${i}" title="${esc(sideOf(st.actor).model.name)} ataca — clique para trocar quem ataca"><img src="${champImg(st.actor)}" alt=""></button>
          <span class="arrow">→</span>
          <button class="ico-btn tgt ${onSpirit ? 'spirit' : ''}" data-step-target="${i}" ${spiritOk ? '' : 'disabled'} title="${onSpirit ? `alvo: espírito de ${esc(sideOf(other).model.name)} (E da Illaoi) — clique para voltar ao campeão` : `alvo: ${esc(sideOf(other).model.name)}${spiritOk ? ' — clique para golpear o espírito' : ''}`}"><img src="${champImg(other)}" alt="">${onSpirit ? '<span class="spirit-tag">espírito</span>' : ''}</button>
          <button class="ico-btn act" data-step-pick="${i}" title="${esc(act?.label || 'escolher ação')} — clique para trocar"><img src="${act ? this.actionIcon(st.actor, act) : AA_ICON}" alt=""></button>
          <span class="act-name" title="${esc(act?.label || '')}">${esc(short(act?.label || ''))}</span>
          <label class="reps" title="Quantas vezes repete (tiques, golpes)">× <input type="number" min="1" max="50" data-step="${i}" data-sf="reps" value="${st.reps || 1}"></label>
          <button class="chip" data-step-crit="${i}" title="Crítico: ${crit.name} — clique para trocar"><img src="${crit.img}" alt="">${crit.short}</button>
          <button class="chip" data-step-type="${i}" title="Tipo de dano: ${typ.name} — clique para trocar"><img src="${typ.img}" alt="">${typ.short}</button>
          <button class="chip ${st.onHit !== false ? 'on' : 'off'}" data-step-onhit="${i}" title="Efeitos ao acertar dos itens no ataque básico: ${st.onHit !== false ? 'ligados' : 'desligados'}"><img src="${ONHIT_ICON}" alt="">${st.onHit !== false ? 'ao acertar' : 'sem'}</button>
          <button class="small ghost" data-step-del="${i}" title="remover passo">×</button>
        </div>
        <div class="step-res">${result}</div>
        ${extra}
        ${r && !r.missing && r.comps.length ? `<details ${this.det(`step-${i}`, false)} data-dk="step-${i}" class="step-det"><summary>como chegou nesse número (${r.comps.length} componente${r.comps.length > 1 ? 's' : ''})</summary><div class="scroll">${compTable(r)}</div></details>` : ''}
      </div>`;
    }).join('');

    const dealt = (k) => sim.rows.filter((r) => r.actor === k && !r.missing).reduce((s, r) => s + r.total, 0);
    const healed = (k) => sim.end[k].healed;
    return `<div class="row spread"><h2>Cenário (sequência de golpes)</h2>
        <div class="row">
          <button data-add-step="A" class="add-step"><img class="ico sm" src="${champImg('A')}" alt=""> + passo</button>
          <button data-add-step="B" class="add-step"><img class="ico sm" src="${champImg('B')}" alt=""> + passo</button>
          <button class="ghost" data-example>Exemplo Illaoi × Leona</button>
          <button class="ghost" data-clear-steps>Limpar</button>
        </div></div>
      <p class="muted">Cada linha é um golpe: clique nas imagens para trocar quem ataca, o alvo, a ação, o crítico e o tipo de dano. O resultado aparece na própria linha e usa a vida, o escudo e os estados que sobraram do golpe anterior.</p>
      <div class="steps">${stepCards || '<div class="empty">Adicione passos para simular uma troca.</div>'}</div>
      ${steps.length ? `<div class="scen-total">${['A', 'B'].map((k) => `<div class="who"><img class="ico" src="${champImg(k)}" alt=""> ${esc(sideOf(k).model.name)}: causou <b>${fmt(dealt(k))}</b>${healed(k) ? ` · curou <b>${fmt(healed(k))}</b>` : ''} ${hpBar(sim.end[k].hp, sim.end[k].shield, sideOf(k).stats.total.hp)}</div>`).join('')}</div>` : ''}`;
  }

  /* ----------------------------- eventos ----------------------------- */
  bind() {
    const root = this.root; const app = this.app; const S = this.state;
    const changed = () => app.saveAndRender();
    const env = this.env;

    $$('[data-champ-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side;
      const list = Object.values(env.champList).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
      const roles = [...new Set(list.flatMap((c) => c.tags))].sort((a, b) => tPT(ROLE_PT, a).localeCompare(tPT(ROLE_PT, b), 'pt'));
      openPicker({
        title: k === 'A' ? 'Escolha o seu campeão' : 'Escolha o campeão inimigo', placeholder: 'Buscar campeão…',
        entries: list.map((c) => ({ id: c.id, name: c.name, img: env.patch.img.champ(c.image.full), tags: c.tags })),
        filters: roles.map((r) => ({ value: r, label: tPT(ROLE_PT, r) })),
        onPick: async (id) => {
          S[k].champ = id; S[k].buffsOn = []; S[k].inter = {};
          this.root.querySelector(`.side.${k}`)?.insertAdjacentHTML('afterbegin', '<div class="muted"><span class="spinner"></span> carregando…</div>');
          this.sides[k] = { model: await app.model(id) };
          S[k].ranks = autoRanks(S[k].level, this.sides[k].model);
          changed();
        },
      });
    }));
    $$('[data-item-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side; const i = Number(el.dataset.itemPick);
      const list = Object.entries(env.allItems).sort((a, b) => (b[1].into?.length ? 0 : 1) - (a[1].into?.length ? 0 : 1) || a[1].name.localeCompare(b[1].name, 'pt'));
      const seen = new Set();
      const entries = list.filter(([, it]) => (seen.has(it.name) ? false : seen.add(it.name))).map(([id, it]) => ({
        id, name: it.name, img: env.patch.img.item(id), sub: `${it.gold.total} de ouro`,
        tags: [...(it.tags || []).map((t) => tPT(ITEM_TAG_PT, t)), ...(!it.into || !it.into.length ? ['__final'] : [])],
      }));
      const tags = [...new Set(list.flatMap(([, it]) => (it.tags || []).map((t) => tPT(ITEM_TAG_PT, t))))].sort((a, b) => a.localeCompare(b, 'pt'));
      openPicker({
        title: `Item ${i + 1} — ${this.sides[k].model.name}`, placeholder: 'Buscar item…', entries,
        filters: [{ value: '__final', label: 'Só itens finais' }, ...tags.map((t) => ({ value: t, label: t }))],
        onPick: (id) => { S[k].items[i] = id; changed(); },
      });
    }));
    $$('details[data-dk]', root).forEach((el) => el.addEventListener('toggle', () => {
      S.ui ||= {}; S.ui.open ||= {};
      if (S.ui.open[el.dataset.dk] === el.open) return;
      S.ui.open[el.dataset.dk] = el.open;
      localStorage.setItem('lollab-state-v1', JSON.stringify(S)); // só salva: não redesenha a tela
    }));
    $$('[data-inter]', root).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.side; S[k].inter ||= {}; S[k].inter[el.dataset.inter] = el.checked; changed();
    }));
    $$('[data-possess-clear]', root).forEach((el) => el.addEventListener('click', () => { S[el.dataset.side].inter.possess = ''; changed(); }));
    $$('[data-possess-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side;
      const list = Object.values(env.champList).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
      openPicker({
        title: 'Possuir qual campeão?', placeholder: 'Buscar campeão…',
        entries: list.map((c) => ({ id: c.id, name: c.name, img: env.patch.img.champ(c.image.full), tags: c.tags })),
        onPick: async (id) => { await this.extraModel(id); S[k].inter ||= {}; S[k].inter.possess = id; changed(); },
      });
    }));
    $$('[data-rune-toggle]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side; (this.runesOpen ||= {})[k] = !this.runesOpen[k]; this.render();
    }));
    $$('[data-lane]', root).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.side; S[k].lane = el.value;
      S[k].level = clamp(Number(S[k].level) || 1, 1, levelCap(env, el.value));
      S[k].ranks = autoRanks(S[k].level, this.sides[k].model); changed();
    }));
    $$('[data-sum-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side; const i = Number(el.dataset.sumPick);
      const entries = Object.entries(env.summoners).sort((a, b) => a[1].name.localeCompare(b[1].name, 'pt')).map(([key, sp]) => ({
        id: key, name: sp.name, img: env.patch.dd(`img/spell/${sp.image.full}`), sub: SUMMONER_FX[key] ? SUMMONER_FX[key].label : 'sem efeito no dano',
      }));
      openPicker({
        title: `Feitiço ${i + 1} — ${this.sides[k].model.name}`, placeholder: 'Buscar feitiço…', entries,
        onPick: (key) => {
          const sums = [...S[k].summoners];
          if (sums[1 - i] === key) sums[1 - i] = sums[i]; // trocar de lugar em vez de repetir
          sums[i] = key; S[k].summoners = sums; changed();
        },
      });
    }));
    $$('[data-rune-style]', root).forEach((el) => el.addEventListener('click', () => {
      const r = S[el.dataset.side].runes; const f = el.dataset.runeStyle; const v = Number(el.dataset.id);
      if (Number(r[f]) === v) return;
      if (f === 'primaryStyle') {
        if (Number(r.secondaryStyle) === v) { r.secondaryStyle = Number(r.primaryStyle); r.secondary = []; }
        r.primaryStyle = v; r.keystone = null; r.primary = [];
      } else { r.secondaryStyle = v; r.secondary = []; }
      changed();
    }));
    $$('[data-rune-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const r = S[el.dataset.side].runes; const f = el.dataset.runePick; const v = Number(el.dataset.id);
      if (f === 'keystone') r.keystone = v;
      else if (f === 'primary' || f === 'shards') { r[f] = [...(r[f] || [])]; r[f][Number(el.dataset.idx)] = v; }
      else if (f === 'secondary') {
        // Como no jogo: 2 runas de linhas diferentes; escolher numa 3ª linha substitui a mais antiga.
        const sec = env.trees.find((t) => t.id === Number(r.secondaryStyle));
        const rowOf = (id) => sec.slots.findIndex((s) => s.runes.some((x) => x.id === Number(id)));
        let cur = (r.secondary || []).map(Number).filter(Boolean);
        if (cur.includes(v)) return;
        const same = cur.findIndex((id) => rowOf(id) === rowOf(v));
        if (same >= 0) cur[same] = v; else { cur.push(v); if (cur.length > 2) cur = cur.slice(-2); }
        r.secondary = cur;
      }
      changed();
    }));
    $$('[data-level]', root).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.side; S[k].level = clamp(Number(el.value) || 1, 1, levelCap(env, S[k].lane));
      S[k].ranks = autoRanks(S[k].level, this.sides[k].model); changed();
    }));
    $$('[data-rank]', root).forEach((el) => el.addEventListener('change', () => { S[el.dataset.side].ranks[el.dataset.rank] = Number(el.value); changed(); }));
    $$('[data-autorank]', root).forEach((el) => el.addEventListener('click', () => { const k = el.dataset.side; S[k].ranks = autoRanks(S[k].level, this.sides[k].model); changed(); }));
    $$('[data-item-clear]', root).forEach((el) => el.addEventListener('click', () => { S[el.dataset.side].items[Number(el.dataset.itemClear)] = ''; changed(); }));
    $$('[data-field]', root).forEach((el) => el.addEventListener('change', () => { S[el.dataset.side][el.dataset.field] = Number(el.value); changed(); }));
    $$('[data-manual]', root).forEach((el) => el.addEventListener('change', () => { S[el.dataset.side].manual[el.dataset.manual] = Number(el.value) || 0; changed(); }));
    $$('[data-buff]', root).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.side; const set = new Set(S[k].buffsOn);
      if (el.checked) set.add(el.dataset.buff); else set.delete(el.dataset.buff);
      S[k].buffsOn = [...set]; changed();
    }));
    $$('[data-k="overviewCrit"]', root).forEach((el) => el.addEventListener('change', () => { S.overviewCrit = el.value; changed(); }));
    $$('[data-step]', root).forEach((el) => el.addEventListener('change', () => {
      const st = S.steps[Number(el.dataset.step)]; const f = el.dataset.sf;
      st[f] = el.type === 'checkbox' ? el.checked : f === 'reps' ? Number(el.value) : el.value;
      if (f === 'actor') st.actionId = this.sides[st.actor].actions[0]?.id;
      changed();
    }));
    $$('[data-step-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepPick)]; const side = this.sides[st.actor];
      const entries = side.actions.map((a) => ({ id: a.id, name: a.label.replace(/^(Item|Runa|Feitiço) · /, ''), img: this.actionIcon(st.actor, a),
        sub: SOURCE_LABEL[a.kind] || a.kind, tags: [SOURCE_LABEL[a.kind] || a.kind] }));
      const kinds = [...new Set(entries.map((e) => e.sub))];
      openPicker({ title: `Ação de ${side.model.name}`, placeholder: 'Buscar ação…', entries, filters: kinds.map((x) => ({ value: x, label: x })),
        onPick: (id) => { st.actionId = id; changed(); } });
    }));
    $$('[data-step-crit]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepCrit)];
      openPicker({ title: 'Crítico neste golpe', entries: CRIT_OPTS.map((o) => ({ id: o.id, name: o.name, img: o.img })), onPick: (id) => { st.crit = id; changed(); } });
    }));
    $$('[data-step-type]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepType)];
      openPicker({ title: 'Tipo de dano neste golpe', entries: TYPE_OPTS.map((o) => ({ id: o.id || '_auto', name: o.name, img: o.img })), onPick: (id) => { st.typeOverride = id === '_auto' ? '' : id; changed(); } });
    }));
    $$('[data-step-onhit]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepOnhit)]; st.onHit = st.onHit === false; changed();
    }));
    $$('[data-step-target]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepTarget)]; st.target = st.target === 'spirit' ? '' : 'spirit'; changed();
    }));
    $$('[data-step-flip]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepFlip)]; st.actor = st.actor === 'A' ? 'B' : 'A';
      st.actionId = this.sides[st.actor].actions[0]?.id; changed();
    }));
    $$('[data-step-del]', root).forEach((el) => el.addEventListener('click', () => { S.steps.splice(Number(el.dataset.stepDel), 1); changed(); }));
    $$('[data-add-step]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.addStep; S.steps.push({ actor: k, actionId: this.sides[k].actions[0]?.id, reps: 1, crit: 'exp', onHit: true }); changed();
    }));
    $$('[data-clear-steps]', root).forEach((el) => el.addEventListener('click', () => { S.steps = []; changed(); }));
    $$('[data-example]', root).forEach((el) => el.addEventListener('click', async () => {
      const fresh = JSON.parse(JSON.stringify(DEFAULT_STATE));
      Object.assign(S, fresh);
      await this.loadModels(); changed();
    }));
  }
}

function treeColor(id) {
  return { 8000: '#c8aa6e', 8100: '#d44242', 8200: '#9faafc', 8300: '#49aab9', 8400: '#a1d586' }[id] || '#c8aa6e';
}

function triggerLabel(t) {
  return { onhit: 'ao acertar', spellblade: 'lâmina encantada', active: 'ativo', proc: 'efeito' }[t] || t;
}

function hpBar(hp, shield, max) {
  const hpP = clamp(hp / max, 0, 1) * 100; const shP = clamp(shield / max, 0, 1 - hp / max) * 100;
  return `<div class="hpbar" title="${fmt(hp)} / ${fmt(max)}"><div class="hp" style="width:${hpP}%"></div>${shield > 0 ? `<div class="sh" style="left:${hpP}%;width:${shP}%"></div>` : ''}</div><small>${fmt(hp)} / ${fmt(max)}${shield > 0 ? ` +${fmt(shield)} escudo` : ''}</small>`;
}
