// Counter: dois campeões, itens, runas, estados, visão geral e sequência de cenário.
import { $, $$, esc, fmt, pct, gameText, DAMAGE_TYPES, clamp, stripTags, ROLE_PT, ITEM_TAG_PT, tPT } from './util.js';
import { openPicker } from './picker.js';
import { openItemShop, openChampPicker } from './pickers.js';
import { SUMMONER_FX } from './summoners.js';
import { abilityFactsHTML, attackFactsHTML } from './info.js';
import { STAT_ICON, DMG_ICON, ONHIT_ICON, CRIT_ICON, CRIT_HIT_ICON, laneIcon, ico } from './icons.js';

const AA_ICON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/gameplay/meleeactive.png';
const AA_RANGED = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/gameplay/rangedactive.png';
const SHARD_ICON = {
  5008: 'StatModsAdaptiveForceIcon', 5005: 'StatModsAttackSpeedIcon', 5007: 'StatModsCDRScalingIcon', 5010: 'StatModsMovementSpeedIcon',
  5001: 'StatModsHealthPlusIcon', 5011: 'StatModsHealthScalingIcon', 5013: 'StatModsTenacityIcon', 5002: 'StatModsArmorIcon', 5003: 'StatModsMagicResIcon',
};
// Ícone genérico de ataque básico (espada), desenhado aqui para não depender de arquivo externo.
const AA_ICON_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#1b2633"/><path d="M46 10h8v8L30 42l-8-8z" fill="#c8a55a"/><path d="M20 36l8 8-4 4-3-3-6 6-4-4 6-6-3-3z" fill="#8b9bab"/></svg>');
const CRIT_OPTS = [
  { id: 'exp', name: 'Crítico esperado (pela chance de crítico)', img: CRIT_ICON, cls: '' },
  { id: 'none', name: 'Sem crítico', img: CRIT_ICON, cls: 'off' },
  { id: 'always', name: 'Sempre crítico', img: CRIT_HIT_ICON, cls: '' },
];
const TYPE_OPTS = [
  { id: '', name: 'Tipo de dano automático (o da própria habilidade)', img: DMG_ICON.adaptive },
  { id: 'physical', name: 'Forçar dano físico', img: DMG_ICON.physical },
  { id: 'magic', name: 'Forçar dano mágico', img: DMG_ICON.magic },
  { id: 'true', name: 'Forçar dano verdadeiro', img: DMG_ICON.true },
];
const shardImg = (id) => `https://ddragon.leagueoflegends.com/cdn/img/perk-images/StatMods/${SHARD_ICON[id] || 'StatModsAdaptiveForceIcon'}.png`;
import { prepareSide, overview, simulate, defenseOf, buffValues, SOURCE_LABEL } from './engine.js';
import { comboPresets } from './combos.js';
import { renderTooltip, SLOTS, abilityCtx } from './champion.js';
import { evalCalc, computeStats, emptyBonus, growth } from './calc.js';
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
    { actor: 'A', actionId: 'illaoi-e', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'AA', reps: 1, crit: 'exp', onHit: true, target: 'spirit' },
    { actor: 'A', actionId: 'illaoi-tentaculo', reps: 1, crit: 'exp', onHit: true, target: 'spirit' },
    { actor: 'A', actionId: 'illaoi-w-real', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'sum:SummonerDot', reps: 1, crit: 'exp', onHit: true },
  ],
  overviewCrit: 'exp',
};

const typeBadge = (t) => (DMG_ICON[t] ? ico(DMG_ICON[t], `Dano ${(DAMAGE_TYPES[t]?.label || t).toLowerCase()}`, `gi dmg ${DAMAGE_TYPES[t]?.cls || ''}`) : `<span class="dt">${esc(t)}</span>`);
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
    }
    for (const st of this.state.steps || []) if (st.possess && this.env.champList[st.possess]) await this.extraModel(st.possess);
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
    this.variants = { A: { possess: {} }, B: { possess: {} } };
    const raw = {};
    for (const k of ['A', 'B']) {
      const st = this.state[k];
      const model = realModels[k];
      if (!model) continue;
      this.fixRunes(st.runes);
      if (!LANES.some((l) => l.id === st.lane)) st.lane = DEFAULT_LANE[k];
      if (!Array.isArray(st.summoners) || st.summoners.length !== 2) st.summoners = [...DEFAULT_SUMS[k]];
      const nSlots = itemSlots(env, st.lane);
      st.items = Array.from({ length: nSlots }, (_, i) => st.items[i] || '');
      st.level = clamp(Number(st.level) || 1, 1, levelCap(env, st.lane));
      raw[k] = {
        key: k, model, realModel: model, lane: st.lane, summoners: [...st.summoners], level: st.level, ranks: { ...st.ranks }, items: [...st.items],
        runes: st.runes, buffsOn: [...(st.buffsOn || [])], manual: st.manual, startHpPct: st.startHpPct, stacks: Number(st.stacks) || 0,
        runeStacks: Number(st.runeStacks) || 0,
      };
      this.sides[k] = prepareSide({ ...raw[k], buffsOn: new Set(raw[k].buffsOn) }, env);
    }
    const remake = (k, extra) => prepareSide({ ...raw[k], buffsOn: new Set(raw[k].buffsOn), ...extra }, env);
    for (const k of ['A', 'B']) {
      const s = this.sides[k]; const oKey = k === 'A' ? 'B' : 'A'; const o = this.sides[oKey];
      if (!s?.stats || !o?.stats) continue;
      const inter = this.interactionsOf(s.model);
      // Illaoi: % do eco do Teste de Espírito (rank atual da E)
      if (inter.spirit && (s.ranks[inter.spirit.slot] || 0) > 0) {
        const r = evalCalc(s.model.slots[inter.spirit.slot].src, inter.spirit.calc, abilityCtx(s, inter.spirit.slot));
        s.spiritInfo = { pct: r.v > 1 ? r.v / 100 : r.v, est: r.est };
      }
      // Sylas: ultimates do oponente, liberadas depois de "R · Usurpar"
      if (inter.usurp) {
        for (const a of o.model.actions.filter((x) => x.slot === 'R')) {
          s.actions.push({ ...a, id: `usurp:${a.id}`, model: o.model, needs: 'usurp', label: `R usurpada · ${a.label.replace(/^R · /, '')}`, est: true });
        }
      }
      // Mordekaiser: variantes dos dois lados com os atributos roubados
      if (inter.steal) {
        const rank = s.ranks[inter.steal.slot] || 0;
        if (rank) {
          const dv = (s.model.slots[inter.steal.slot].src.dv || {})[inter.steal.dv.toLowerCase()];
          const pctV = Array.isArray(dv) ? dv[rank] : (dv ?? 0.1);
          const t = o.stats.total;
          const stolen = { ad: t.ad * pctV, ap: t.ap * pctV, armor: t.armor * pctV, mr: t.mr * pctV, hp: t.hp * pctV };
          const neg = Object.fromEntries(Object.entries(stolen).map(([kk, v]) => [kk, -v]));
          s.stealInfo = { text: `Reino da Morte: ${s.model.name} rouba ${Math.round(pctV * 100)}% dos atributos de ${o.model.name} (DA ${fmt(stolen.ad)}, PH ${fmt(stolen.ap)}, armadura ${fmt(stolen.armor)}, RM ${fmt(stolen.mr)}, vida ${fmt(stolen.hp)}).` };
          this.variants[k].steal = { self: remake(k, { extraBonus: stolen }), other: remake(oKey, { extraBonus: neg }) };
          this.variants[k].steal.self.stealInfo = s.stealInfo;
        }
      }
      // Viego: um lado "possuindo" para cada campeão escolhido nos passos
      if (inter.possess) {
        const wanted = new Set(this.state.steps.filter((x) => x.actor === k && x.possess).map((x) => x.possess));
        for (const id of wanted) {
          const pm = this.extra?.[id]; if (!pm) continue;
          const pModel = {
            ...pm, realModel: s.model, possessedBy: s.model, _tips: null, name: `${s.model.name} (como ${pm.name})`,
            slots: { ...pm.slots, P: s.model.slots.P, R: s.model.slots.R },
            actions: [...pm.actions.filter((a) => a.slot !== 'R' && a.slot !== 'P'), ...s.model.actions.filter((a) => a.slot === 'R')],
            autoBuffs: pm.autoBuffs.filter((b) => b.slot !== 'R' && b.slot !== 'P'),
          };
          const isOpp = pm.id === o.model.id;
          const v = remake(k, { model: pModel, realModel: s.model, possessed: pm, items: isOpp ? [...this.state[oKey].items] : [...raw[k].items] });
          v.possessedMaxHp = isOpp ? o.stats.total.hp : computeStats(pm, s.level, emptyBonus()).total.hp;
          if (!isOpp) v.notes.push(`Itens de ${pm.name} desconhecidos: usando os itens do próprio Viego.`);
          this.variants[k].possess[id] = v;
        }
      }
    }
  }

  /** Lado em uso num passo do cenário, conforme as interações ativas. */
  resolveSide(k, flags) {
    const oKey = k === 'A' ? 'B' : 'A';
    const pos = flags.possess?.[k];
    if (pos && this.variants?.[k]?.possess?.[pos]) return this.variants[k].possess[pos];
    if (flags.steal === k && this.variants?.[k]?.steal) return this.variants[k].steal.self;
    if (flags.steal === oKey && this.variants?.[oKey]?.steal) return this.variants[oKey].steal.other;
    return this.sides[k];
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
    const sub = this.state.ui?.sub || 'combos';
    const SUBS = [['combos', 'Combos'], ['overview', 'Visão geral'], ['stats', 'Atributos'], ['cond', 'Condições do teste']];
    let body = '';
    if (sub === 'combos') body = this.combosHTML();
    else if (sub === 'overview') body = this.overviewPageHTML();
    else if (sub === 'stats') body = `<div class="grid2">${this.statsHTML(A)}${this.statsHTML(B)}</div>`;
    else body = this.conditionsHTML();
    const runeEd = ['A', 'B'].filter((k) => this.runesOpen?.[k]).map((k) => `<div class="card rune-editor-card ${k}"><div class="row spread"><h3>Runas de ${esc(this.sides[k].model.name)}</h3><button class="small ghost" data-side="${k}" data-rune-toggle>fechar</button></div>${this.runesHTML(this.sides[k])}</div>`).join('');
    this.root.innerHTML = `
      <div class="counter-bar"><div class="grid2">${this.headHTML(A)}${this.headHTML(B)}</div>${this.tipPanelHTML()}</div>
      ${runeEd}
      <nav class="subtabs">${SUBS.map(([id, l]) => `<button class="${sub === id ? 'on' : ''}" data-sub="${id}">${l}</button>`).join('')}
        <span class="cond-chips">${this.condChips()}</span></nav>
      <div class="subpage">${body}</div>
`;
    this.bind();
  }

  /** Resumo das condições ligadas (para não esquecer que a W da Leona está ativa, por exemplo). */
  condChips() {
    const out = [];
    for (const k of ['A', 'B']) {
      const s = this.sides[k]; const st = this.state[k];
      const name = s.model.name;
      for (const bf of s.buffs) if (s.buffsOn.has(bf.id)) out.push(`<span class="cchip ${k}" title="Condição ligada em ${esc(name)}">${esc(bf.label.replace(/\s*\(.*\)$/, ''))}</span>`);
      if (Number(st.startHpPct) < 100) out.push(`<span class="cchip ${k}">${esc(name)} com ${st.startHpPct}% de vida</span>`);
      const m = st.manual || {};
      if (['armor', 'mr', 'shield', 'pctRed', 'flatRed'].some((x) => Number(m[x]))) out.push(`<span class="cchip ${k}">${esc(name)}: ajustes manuais</span>`);
    }
    return out.length ? `<span class="muted">Ativo:</span> ${out.join('')} <button class="small ghost" data-sub="cond">editar</button>` : '';
  }

  overviewPageHTML() {
    const A = this.sides.A; const B = this.sides.B;
    return `<div class="card">
        <div class="row spread"><h2>Visão geral das habilidades</h2>
          <label>Crítico: <select data-k="overviewCrit">
            ${[['exp', 'esperado (pela chance)'], ['none', 'sem crítico'], ['always', 'sempre crítico']].map(([v, l]) => `<option value="${v}" ${this.state.overviewCrit === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select></label>
        </div>
        <p class="muted">Cada ação aplicada uma vez, isolada, no oponente com as condições do teste (vida inicial, armadura extra, escudos, reduções). Ataque básico já inclui os efeitos ao contato dos itens. São os números do 1º golpe de um combo, antes de curas, Exaustão ou Feridas Dolorosas.</p>
        <div class="grid2">
          <div class="scroll">${this.overviewHTML(A, B)}</div>
          <div class="scroll">${this.overviewHTML(B, A)}</div>
        </div>
      </div>`;
  }

  /** Nível e ranks (ficam na página de combos, junto do cálculo). */
  levelRanksHTML(s) {
    const k = s.key; const m = s.model; const st = this.state[k];
    const cap = levelCap(this.env, st.lane);
    const rankSel = (slot) => {
      const max = slot === 'R' ? (m.slots.R.maxRank ?? 3) : (m.slots[slot].maxRank ?? 5);
      return `<div class="rank-pick" title="${esc(m.slots[slot].name)}"><img src="${m.slots[slot].icon}" alt=""><div class="rank-dots">${Array.from({ length: max + 1 }, (_, i) => `<button class="${Number(s.ranks[slot]) === i ? 'on' : ''}" data-side="${k}" data-rank-set="${slot}" data-v="${i}" title="${slot} rank ${i}">${i}</button>`).join('')}</div></div>`;
    };
    return `<div class="card lvl-card ${k}">
      <div class="row"><img class="ico" src="${this.env.patch.img.champ(m.dd.image.full)}" alt=""><b>${esc(m.name)}</b>
        <label>Nível <input type="number" min="1" max="${cap}" value="${s.level}" data-side="${k}" data-level></label>
        <input type="range" min="1" max="${cap}" value="${s.level}" data-side="${k}" data-level style="flex:1">
        <button class="small" data-side="${k}" data-autorank title="Distribui os pontos como a maioria (R nos níveis 6/11/16, a habilidade principal primeiro)">ranks automáticos</button></div>
      ${s.level > 18 ? '<div class="muted small-note">Níveis 19 e 20 (missão do Topo): atributos seguem a mesma curva — <span class="badge-est">estimado</span>.</div>' : ''}
      <div class="ranks">${['Q', 'W', 'E', 'R'].map(rankSel).join('')}</div>
    </div>`;
  }

  combosHTML() {
    const env = this.env; const settings = env.registry.settings;
    const presetsHTML = (k) => {
      const s = this.sides[k]; const o = this.sides[k === 'A' ? 'B' : 'A'];
      const reg = env.registry.champions?.[s.model.id];
      const list = comboPresets(s, o, k, settings, reg);
      this.presets ||= {}; this.presets[k] = list;
      return `<div class="presets ${k}"><span class="muted">Combos de ${esc(s.model.name)}:</span>${list.map((p) => {
        const sim = simulate(this.sides, p.steps, settings, (kk, f) => this.resolveSide(kk, f));
        const dealt = sim.rows.filter((r) => !r.missing && r.actor === k).reduce((t, r) => t + r.total, 0);
        const maxHp = o.stats.total.hp;
        return `<button class="preset" data-preset="${k}:${p.id}" title="${esc(p.desc)} — clique para carregar na sequência abaixo">
          <b>${esc(p.label)}</b><span>${p.steps.map((x) => `<img src="${this.actionIcon(k, s.actions.find((a) => a.id === x.actionId) || { kind: 'attack' })}" alt="">${x.reps > 1 ? `<small>×${x.reps}</small>` : ''}`).join('')}</span>
          <span class="pv">${fmt(dealt)} <small>(${pct(dealt / maxHp, 0)} da vida)</small></span></button>`;
      }).join('')}</div>`;
    };
    return `<div class="grid2">${this.levelRanksHTML(this.sides.A)}${this.levelRanksHTML(this.sides.B)}</div>
      <div class="card"><h2>Combos sugeridos</h2>
        <p class="muted">Três cenários por campeão montados a partir das habilidades e do dano de cada uma neste patch, com a build, o nível e os ranks acima. Clique para carregar na sequência e ajustar golpe a golpe.</p>
        ${presetsHTML('A')}${presetsHTML('B')}</div>
      <div class="card" id="scenario">${this.scenarioHTML()}</div>`;
  }

    /** Lembra se um quadro (details) está aberto: só muda quando você clica nele. */
  det(key, defOpen) {
    const saved = this.state.ui?.open?.[key];
    return (saved ?? defOpen) ? 'open' : '';
  }

  /* ----------------------------- barra fixa dos campeões ----------------------------- */
  headHTML(s) {
    const k = s.key; const st = this.state[k]; const env = this.env;
    const m = s.model;
    const lane = LANES.find((l) => l.id === st.lane) || LANES[0];
    const abil = SLOTS.map((slot) => {
      const sl = m.slots[slot]; if (!sl) return '';
      const rank = slot === 'P' ? '' : (s.ranks[slot] ?? 0);
      const on = this.tipOpen?.k === k && this.tipOpen?.slot === slot;
      return `<button class="abil ${on ? 'on' : ''}" data-abil-side="${k}" data-abil-slot="${slot}" title="${esc(`${slot === 'P' ? 'Passiva' : slot} — ${sl.name} (clique para ver o resumo)`)}">
        <img src="${sl.icon}" alt=""><span class="abil-key">${slot}${slot === 'P' ? '' : `<small>${rank}</small>`}</span></button>`;
    }).join('');
    const aaOn = this.tipOpen?.k === k && this.tipOpen?.slot === 'AA';
    const aaBtn = `<button class="abil aa ${aaOn ? 'on' : ''}" data-abil-side="${k}" data-abil-slot="AA" title="Ataque básico — alcance ${fmt(m.stats.attackrange)} (clique para ver a ficha)"><img src="${m.isRanged ? AA_RANGED : AA_ICON}" alt=""><span class="abil-key">${fmt(m.stats.attackrange)}</span></button>`;
    return `<div class="head ${k}">
      <button class="champ-btn big" data-side="${k}" data-champ-pick title="${k === 'A' ? 'Seu campeão' : 'Inimigo'} — clique para trocar">
        <img src="${env.patch.img.champ(m.dd.image.full)}" alt="">
        <span><b>${esc(m.name)}</b><br><span class="muted">nível ${s.level} · ${fmt(s.stats.total.hp)} vida</span></span>
      </button>
      <div class="abils">${aaBtn}${abil}</div>
      <button class="lane-btn" data-side="${k}" data-lane-pick title="Rota do teste: ${esc(lane.label)} — clique para trocar (livre)"><img src="${laneIcon(lane.id)}" alt="${esc(lane.label)}"></button>
      <div class="head-gear">${this.gearHTML(s)}</div>
    </div>`;
  }

  /** Itens, runas e feitiços dentro da barra fixa, embaixo das habilidades. */
  gearHTML(s) {
    const k = s.key; const st = this.state[k]; const env = this.env;
    const nSlots = itemSlots(env, st.lane);
    const itemSlot = (i) => {
      const id = st.items[i]; const it = id && env.allItems[id];
      return `<div class="item-slot ${it ? 'full' : ''}">
        <button class="item-btn" data-side="${k}" data-item-pick="${i}" title="${it ? esc(it.name) + ' — clique para trocar' : 'Escolher item ' + (i + 1)}">
          ${it ? `<img src="${env.patch.img.item(id)}" alt="${esc(it.name)}">` : '<span class="plus">+</span>'}</button>
        ${it ? `<button class="item-x" data-side="${k}" data-item-clear="${i}" title="Remover ${esc(it.name)}">×</button>` : ''}</div>`;
    };
    return `<div class="items n${nSlots}">${Array.from({ length: nSlots }, (_, i) => itemSlot(i)).join('')}</div>
      ${this.runeButton(s)}<div class="sums">${[0, 1].map((i) => this.sumSlot(s, i)).join('')}</div>`;
  }

  /** Quadro da habilidade clicada no topo (fica aberto até clicar de novo ou no ×). */
  tipPanelHTML() {
    const t = this.tipOpen; if (!t) return '';
    const s = this.sides[t.k]; if (!s?.model || (t.slot !== 'AA' && !s.model.slots[t.slot])) return '';
    return `<div class="abil-panel ${t.k}"><button class="small ghost abil-x" data-abil-close title="Fechar">×</button>${this.abilityTipHTML(s.model, t.slot)}</div>`;
  }

  /** Resumo de uma habilidade: descrição oficial formatada e evolução rank a rank, sem itens. */
  abilityTipHTML(m, slot) {
    m._tips ||= {};
    if (slot === 'AA') {
      return `<div class="tip-head"><img src="${m.isRanged ? AA_RANGED : AA_ICON}" alt=""><div><b class="tip-title">Ataque básico</b><div class="muted">${m.isRanged ? 'longo alcance' : 'corpo a corpo'}</div></div></div>
        ${attackFactsHTML(m)}<div class="tip-meta">Atributos do ataque (dados do jogo). O dano do ataque com a sua build aparece nos combos.</div>`;
    }
    if (m._tips[slot]) return m._tips[slot];
    const sl = m.slots[slot];
    const idx = ['Q', 'W', 'E', 'R'].indexOf(slot);
    const dd = (slot === 'P' || slot === 'R') && m.possessedBy ? m.possessedBy.dd : m.dd;
    const ddSpell = slot === 'P' ? dd.passive : dd.spells?.[idx];
    const maxRank = slot === 'P' ? 0 : (sl.maxRank ?? 5);
    const ranks = Array.from({ length: maxRank }, (_, i) => i + 1);
    const meAt = (lv) => computeStats(m, lv, emptyBonus());
    const rLevel = (r) => (slot === 'R' ? [6, 11, 16][r - 1] : Math.min(18, r * 2 - 1));
    const rows = m.actions.filter((a) => a.slot === slot && a.calc).slice(0, 6).map((a) => {
      const src = a.ref ? (sl.src.refs(a.ref) || sl.src) : sl.src;
      const cols = slot === 'P' ? [1, 6, 11, 18].map((lv) => evalCalc(src, a.calc, { rank: Math.max(1, Math.ceil(lv / 6)), level: lv, me: meAt(lv), statNames: this.sides.A.statNames, stacks: 0, isRanged: m.isRanged }))
        : ranks.map((r) => evalCalc(src, a.calc, { rank: r, level: rLevel(r), me: meAt(rLevel(r)), statNames: this.sides.A.statNames, stacks: 0, isRanged: m.isRanged }));
      return `<tr><td>${a.type ? typeBadge(a.type) : ''} ${esc(a.label.split(' — ').pop())}</td>${cols.map((v) => `<td>${v.pct ? pct(v.v, 1) : fmt(v.v)}</td>`).join('')}</tr>`;
    }).join('');
    const head = slot === 'P' ? ['nív. 1', 'nív. 6', 'nív. 11', 'nív. 18'] : ranks.map((r) => `rank ${r}`);
    const html = `<div class="tip-head"><img src="${sl.icon}" alt=""><div><b class="tip-title">${esc(sl.name)}</b><div class="muted">${slot === 'P' ? 'Passiva' : `Habilidade ${slot}`}</div>
        </div></div>${abilityFactsHTML(sl, m)}
      <div class="tip-desc game-text">${gameText(ddSpell?.description || '')}</div>
      ${rows ? `<table class="tip-table"><tr><th>valor</th>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows}</table><div class="tip-meta">${slot === 'P' ? 'Por nível do campeão' : `Rank a rank (no nível ${ranks.map(rLevel).join('/')})`}, só com os atributos base: sem itens nem runas. Os números da sua build ficam no cenário.</div>` : ''}`;
    m._tips[slot] = html;
    return html;
  }

  /* ----------------------------- atributos ----------------------------- */
  statsHTML(s) {
    const k = s.key; const m = s.model;
    const t = s.stats.total; const b = s.stats.base;
    const def = defenseOf(s);
    const L = (key, label) => `${ico(STAT_ICON[key], label)} ${label}`;
    const statRows = [
      [L('hp', 'Vida'), b.hp, t.hp - b.hp, t.hp], [L('mana', 'Mana'), b.mana, t.mana - b.mana, t.mana], [L('ad', 'Dano de Ataque'), b.ad, t.ad - b.ad, t.ad],
      [L('ap', 'Poder de Habilidade'), 0, t.ap, t.ap], [L('armor', 'Armadura'), b.armor, t.armor - b.armor, t.armor], [L('mr', 'Resistência Mágica'), b.mr, t.mr - b.mr, t.mr],
    ];
    const notes = [...(s.notes || [])];
    if (!m.hasFormulas) notes.push('Este patch não tem as fórmulas deste campeão no CommunityDragon: só atributos.');
    const ehpP = t.hp * (1 + Math.max(0, def.armor) / 100);
    const ehpM = t.hp * (1 + Math.max(0, def.mr) / 100);
    const st = m.stats;
    return `<div class="card side ${k}">
      <h3><img class="ico" src="${this.env.patch.img.champ(m.dd.image.full)}" alt=""> ${esc(m.name)} · nível ${s.level}</h3>
      <table class="stats-table">
        <tr><th>Atributo</th><th>Base</th><th>Bônus</th><th>Total</th></tr>
        ${statRows.map(([l, bv, bo, tv]) => `<tr><td>${l}</td><td>${fmt(bv)}</td><td class="bonus">${bo ? '+' + fmt(bo) : ''}</td><td>${fmt(tv)}</td></tr>`).join('')}
        <tr><td>${L('as', 'Velocidade de Ataque')}</td><td>${fmt(b.attackSpeed, 3)}</td><td class="bonus">+${pct(t.as)}</td><td>${fmt(t.attackSpeed, 3)}${t.attackSpeedUncapped > 2.5 ? ' (limite)' : ''}</td></tr>
        <tr><td>${L('critChance', 'Chance de Crítico')}</td><td></td><td></td><td>${pct(t.critChance, 0)} · dano ${pct(s.critMult, 0)}</td></tr>
        <tr><td>${L('lethality', 'Letalidade / % Pen. Armadura')}</td><td></td><td></td><td>${fmt(t.lethality)} / ${pct(t.armorPenPct, 0)}</td></tr>
        <tr><td>${L('magicPen', 'Pen. Mágica / % Pen. Mágica')}</td><td></td><td></td><td>${fmt(t.magicPen)} / ${pct(t.magicPenPct, 0)}</td></tr>
        <tr><td>${L('haste', 'Aceleração de Habilidade')}</td><td></td><td></td><td>${fmt(t.haste)} <small class="muted">(−${pct(1 - 100 / (100 + (t.haste || 0)), 0)} recarga)</small></td></tr>
        <tr><td>${L('ms', 'Velocidade de Movimento')}</td><td>${fmt(st.movespeed)}</td><td></td><td>${fmt(t.ms)}</td></tr>
        <tr><td>${L('range', 'Alcance do ataque')}</td><td>${fmt(st.attackrange)}</td><td></td><td>${fmt(st.attackrange)}</td></tr>
        <tr><td>${L('hpRegen', 'Regeneração de Vida (5 s)')}</td><td></td><td></td><td>${fmt(growth(st.hpregen || 0, st.hpregenperlevel || 0, Math.min(18, s.level)), 1)}</td></tr>
        ${st.mpregen ? `<tr><td>${L('manaRegen', 'Regeneração de Mana (5 s)')}</td><td></td><td></td><td>${fmt(growth(st.mpregen, st.mpregenperlevel || 0, Math.min(18, s.level)), 1)}</td></tr>` : ''}
        <tr><td>${L('lifesteal', 'Roubo de Vida / Vampirismo Universal')}</td><td></td><td></td><td>${pct(t.lifesteal || 0, 0)} / ${pct(t.omnivamp || 0, 0)}</td></tr>
        <tr><td>${L('healShield', 'Vida efetiva (físico / mágico)')}</td><td></td><td></td><td>${fmt(ehpP)} / ${fmt(ehpM)}</td></tr>
      </table>
      <p class="muted">Vida efetiva usa armadura e RM com as condições do teste, sem penetração do oponente. Força adaptativa virou ${s.stats.adaptiveTo === 'ad' ? 'Dano de Ataque' : 'Poder de Habilidade'}.</p>
      <h4><img class="gi" src="${m.isRanged ? AA_RANGED : AA_ICON}" alt=""> Ataque básico</h4>${attackFactsHTML(m, s.critMult)}
      <h4>Habilidades</h4>
      ${SLOTS.filter((x) => m.slots[x]).map((x) => `<div class="mini-abil"><img src="${m.slots[x].icon}" alt=""><b>${x === 'P' ? 'Passiva' : x}</b> ${esc(m.slots[x].name)}${abilityFactsHTML(m.slots[x], m)}</div>`).join('')}
      ${s.championNotes ? `<p class="notice" style="margin-top:.6rem">${esc(s.championNotes)}</p>` : ''}
      ${notes.length ? `<p class="notice" style="margin-top:.6rem">${notes.map(esc).join('<br>')}</p>` : ''}
    </div>`;
  }

  /* ----------------------------- condições do teste ----------------------------- */
  conditionsHTML() {
    return `<div class="card cond-intro"><h2>Condições do teste</h2>
      <p>Aqui você monta a <b>situação</b> em que a troca acontece, para testar hipóteses: “e se a Leona estiver com a W ligada?”, “e se eu chegar com 40% de vida?”, “e se ela tiver um escudo de 300?”.
      Tudo o que ligar aqui vale para os combos e para a visão geral, e aparece como etiqueta na barra de subpáginas para você não esquecer.</p></div>
      <div class="grid2">${['A', 'B'].map((k) => this.stateHTML(this.sides[k], defenseOf(this.sides[k]))).join('')}</div>`;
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
  actionIcon(sideKey, a, model = null) {
    const side = this.sides[sideKey]; const env = this.env;
    const kind = a.kind || a.source;
    const m = a.model || model || side.model;
    if (kind === 'attack') return m.isRanged ? AA_RANGED : AA_ICON;
    if ((kind === 'ability' || kind === 'special') && a.slot && m.slots[a.slot]) return m.slots[a.slot].icon;
    if ((kind === 'ability' || kind === 'special') && a.slot && side.model.slots[a.slot]) return side.model.slots[a.slot].icon;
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
    const k = s.key; const st = this.state[k]; const m = s.model;
    const buffs = s.buffs.map((bf) => {
      const on = s.buffsOn.has(bf.id);
      const v = buffValues(s, bf);
      const parts = [];
      if (v.armor) parts.push(`${ico(STAT_ICON.armor, 'Armadura')} +${fmt(v.armor)}`);
      if (v.mr) parts.push(`${ico(STAT_ICON.mr, 'Resistência mágica')} +${fmt(v.mr)}`);
      if (v.shield) parts.push(`${ico(STAT_ICON.healShield, 'Escudo')} ${fmt(v.shield)}`);
      if (v.pctRed) parts.push(`−${pct(v.pctRed)} de dano`);
      if (v.flatRed) parts.push(`−${fmt(v.flatRed)} por golpe${v.flatRedMaxPct < 1 ? ` (até ${pct(v.flatRedMaxPct, 0)} do golpe)` : ''}`);
      if (v.notes.length) parts.push(esc(v.notes.join('; ')));
      const slot = (bf.id.match(/-(p|q|w|e|r)\b/i) || [])[1]?.toUpperCase();
      const icon = slot && m.slots[slot] ? m.slots[slot].icon : null;
      return `<button class="buff-card ${on ? 'on' : ''}" data-side="${k}" data-buff-toggle="${esc(bf.id)}" title="${on ? 'Ligado' : 'Desligado'} — clique para ${on ? 'desligar' : 'ligar'}">
        ${icon ? `<img src="${icon}" alt="">` : '<span class="buff-ic">✦</span>'}
        <span><b>${esc(bf.label)}</b> ${v.est ? estBadge('Detectado automaticamente pelo nome da fórmula ou dependente de condição') : ''}<br><small>${parts.join(' · ') || 'sem efeito numérico detectado'}</small></span>
        <span class="switch ${on ? 'on' : ''}"></span></button>`;
    }).join('');
    const man = st.manual;
    const num = (key, label, icon, step = 1) => `<label class="man">${icon ? ico(icon, label) : ''} ${label} <input type="number" step="${step}" data-side="${k}" data-manual="${key}" value="${man[key] ?? 0}"></label>`;
    const hpNow = s.stats.total.hp * st.startHpPct / 100;
    return `<div class="card cond ${k}">
      <h3><img class="ico" src="${this.env.patch.img.champ(m.dd.image.full)}" alt=""> ${esc(m.name)}</h3>
      <div class="cond-hp"><label>Vida no início: <b>${st.startHpPct}%</b> (${fmt(hpNow)} de ${fmt(s.stats.total.hp)})</label>
        <input type="range" min="1" max="100" value="${st.startHpPct}" data-side="${k}" data-field="startHpPct">${hpBar(hpNow, def.shield, s.stats.total.hp)}</div>
      <h4>Efeitos ligáveis (habilidades, itens e runas)</h4>
      <div class="buff-cards">${buffs || '<span class="muted">Nenhum efeito defensivo encontrado para este campeão, itens e runas.</span>'}</div>
      <h4>Acúmulos</h4>
      <div class="row">
        <label title="Fórmulas que dependem de acúmulos do campeão (ex.: Nasus Q, Senna, Veigar)">Do campeão <input type="number" min="0" data-side="${k}" data-field="stacks" value="${st.stacks}"></label>
        <label title="Conquistador, Colheita Sombria etc.">De runa <input type="number" min="0" data-side="${k}" data-field="runeStacks" value="${st.runeStacks}"></label>
      </div>
      <details ${this.det(`${k}-manual`, false)} data-dk="${k}-manual"><summary>Ajustes manuais (qualquer outra fonte)</summary>
        <div class="row">${num('armor', '+Armadura', STAT_ICON.armor)}${num('mr', '+RM', STAT_ICON.mr)}${num('shield', 'Escudo', STAT_ICON.healShield)}${num('pctRed', '% de redução', null)}${num('flatRed', 'Redução fixa por golpe', null)}</div>
        <p class="muted small-note">Para simular algo que o LoLab não conhece: um escudo de aliado, a redução de dano de uma habilidade, armadura de um dragão etc.</p>
      </details>
      <div class="def-now">${ico(STAT_ICON.armor, 'Armadura')} ${fmt(def.armor)} · ${ico(STAT_ICON.mr, 'RM')} ${fmt(def.mr)} · ${ico(STAT_ICON.healShield, 'Escudo')} ${fmt(def.shield)}${def.pctRed ? ` · −${pct(def.pctRed)} de dano` : ''}${def.flatRed ? ` · −${fmt(def.flatRed)} por golpe` : ''}</div>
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
    const env = this.env;
    const sim = simulate(this.sides, steps, env.registry.settings, (k, f) => this.resolveSide(k, f));
    this.stepSides = [];
    const champImg = (m) => env.patch.img.champ(m.dd.image.full);
    const baseModel = (k) => this.sides[k].model;
    const short = (label) => label.replace(/^(Item|Runa|Feitiço|Interação) · /, '');
    const compTable = (r, comps, title) => `<table class="result comp-table">
        <tr><th>${title}</th><th></th><th class="num">Bruto</th><th class="num">Resist. → multiplicador</th><th class="num">Reduções</th><th class="num">Escudo</th><th class="num">Final</th><th class="num">Vida depois</th></tr>
        ${comps.map((c) => `<tr><td><span class="who"><img class="ico sm" src="${this.actionIcon(r.actor, c, r.atkModel)}" alt="" title="${esc(SOURCE_LABEL[c.source] || c.source || '')}"> ${esc(short(c.label))}</span> ${c.est ? estBadge(c.note) : ''}${c.note ? `<br><small>${esc(c.note)}</small>` : ''}</td>
          <td>${typeBadge(c.type)}</td><td class="num">${fmt(c.raw)}</td>
          <td class="num">${c.effRes != null ? `${fmt(c.effRes)} → ×${c.mult.toFixed(3)}` : '—'}${c.amp || c.ampNotes?.length ? `<br>${c.amp ? '+' + pct(c.amp) + ' ' : ''}(${esc(c.ampNotes.join(', '))})` : ''}</td>
          <td class="num">${c.flatRed ? '-' + fmt(c.flatRed) : ''}${c.afterRes - c.final - c.flatRed > 0.5 ? ` -${fmt(c.afterRes - c.final - c.flatRed)}%` : ''}</td>
          <td class="num">${c.absorbed ? fmt(c.absorbed) : ''}</td><td class="num"><b>${fmt(c.final)}</b></td><td class="num">${fmt(c.hpAfter)}</td></tr>`).join('')}
      </table>`;

    const stepCards = steps.map((st, i) => {
      const r = sim.rows[i];
      const flags = r?.flagsBefore || { spirit: {}, possess: {}, usurp: {} };
      const other = st.actor === 'A' ? 'B' : 'A';
      const side = this.resolveSide(st.actor, flags); this.stepSides[i] = side;
      const oside = this.resolveSide(other, flags);
      const act = r?.action || side.actions.find((a) => a.id === st.actionId);
      const spiritOk = !!flags.spirit?.[st.actor];
      const onSpirit = spiritOk && st.target === 'spirit';
      const crit = CRIT_OPTS.find((o) => o.id === (st.crit || 'exp')) || CRIT_OPTS[0];
      const typ = TYPE_OPTS.find((o) => o.id === (st.typeOverride || '')) || TYPE_OPTS[0];
      const isAttack = act?.kind === 'attack';
      const tName = oside.model.name;
      const possessBtn = act?.trigger === 'possess' ? `<button class="ico-btn possess" data-step-possess="${i}" title="${st.possess ? `Possuindo ${esc(env.champList[st.possess]?.name || st.possess)} — clique para trocar` : 'Escolher o campeão possuído'}">${st.possess && env.champList[st.possess] ? `<img src="${env.patch.img.champ(env.champList[st.possess].image.full)}" alt="">` : '<span class="plus">?</span>'}</button>` : '';
      let result;
      if (!r || r.missing) result = `<span class="muted">${esc(r?.why || 'ação não disponível')}</span>`;
      else {
        const types = [...new Set(r.comps.map((c) => c.type))];
        const est = r.comps.some((c) => c.est);
        const champPart = r.comps.length
          ? `<span class="res-part" title="Dano em ${esc(tName)}${onSpirit ? ' (eco do espírito)' : ''}: bruto → final, depois de armadura/resistência, reduções e escudo">
              <img class="mini-champ" src="${champImg(oside.model)}" alt="">${types.map(typeBadge).join('')}
              <span class="res-num">${fmt(r.raw)} → <b>${fmt(r.total)}</b></span>${est ? estBadge('Há componentes estimados: abra os detalhes') : ''}</span>`
          : '<span class="muted">sem dano direto</span>';
        const spiritPart = r.spirit ? `<span class="res-part spirit" title="Dano no espírito de ${esc(tName)}: bruto → final (mesma armadura e resistência do campeão, sem o escudo dele)">
              <span class="spirit-face"><img src="${champImg(oside.model)}" alt=""></span>
              <span class="res-num">${fmt(r.spirit.raw)} → <b>${fmt(r.spirit.final)}</b></span>
              <span class="res-hp sm">${hpBar(r.spirit.hpAfter, 0, r.spirit.max)}</span></span><span class="res-arrow" title="transmissão: ${(r.spirit.pct * 100).toFixed(1)}% do dano bruto (antes das defesas) passa ao campeão e ainda sofre armadura/resistência, reduções e escudo dele">⟶ ${(r.spirit.pct * 100).toFixed(0)}%</span>` : '';
        result = `${spiritPart}${champPart}<span class="res-hp">${hpBar(r.hpAfter, r.shieldAfter, r.maxHp)}</span>`;
      }
      const extra = r && !r.missing && (r.heal || r.effects.length) ? `<div class="step-extra">
          ${r.effects.map((e) => `<div class="fx">✦ ${esc(e)}</div>`).join('')}
          ${r.heal ? `<div class="heal">✚ <b>${esc(side.model.name)} cura ${fmt(r.heal.net)}</b> ${r.heal.est ? estBadge('Cura com partes estimadas') : ''}
            <small>(${r.heal.parts.map((p) => `${esc(p.label)}: ${fmt(p.v)}`).join(' · ')}${r.heal.cut ? ` · −${pct(r.heal.cut, 0)} Feridas Dolorosas (${esc(r.heal.cutFrom)})` : ''}${r.heal.wasted > 0.5 ? ` · ${fmt(r.heal.wasted)} acima da vida máxima` : ''})</small>
            <span class="res-hp">${hpBar(r.actorHp, r.actorShield, r.actorMaxHp)}</span></div>` : ''}
          ${!r.heal && r.action.kind === 'summoner' ? `<div class="res-hp"><small>${esc(side.model.name)}:</small> ${hpBar(r.actorHp, r.actorShield, r.actorMaxHp)}</div>` : ''}
        </div>` : '';
      const details = r && !r.missing && (r.comps.length || r.spirit) ? `<details ${this.det(`step-${i}`, false)} data-dk="step-${i}" class="step-det"><summary>como chegou nesse número</summary><div class="scroll">
          ${r.spirit ? compTable(r, r.spirit.comps, `No espírito de ${esc(tName)}`) : ''}${r.comps.length ? compTable(r, r.comps, r.spirit ? `Eco em ${esc(tName)}` : 'Componente') : ''}</div></details>` : '';
      return `<div class="step-card actor-${st.actor}">
        <div class="step-ctrl">
          <span class="step-n">${i + 1}</span>
          <button class="ico-btn actor" data-step-flip="${i}" title="${esc(side.model.name)} ataca — clique para trocar quem ataca"><img src="${champImg(baseModel(st.actor))}" alt=""></button>
          <span class="arrow">→</span>
          <button class="ico-btn tgt ${onSpirit ? 'spirit' : ''}" data-step-target="${i}" ${spiritOk ? '' : 'disabled'} title="${onSpirit ? `Alvo: espírito de ${esc(tName)} — clique para golpear o campeão` : spiritOk ? `Alvo: ${esc(tName)} — clique para golpear o espírito` : `Alvo: ${esc(tName)}`}"><img src="${champImg(oside.model)}" alt="">${onSpirit ? '<span class="spirit-tag">espírito</span>' : spiritOk ? '<span class="spirit-dot" title="espírito disponível"></span>' : ''}</button>
          <button class="ico-btn act" data-step-pick="${i}" title="${esc(act?.label || 'escolher ação')} — clique para trocar"><img src="${act ? this.actionIcon(st.actor, act, side.model) : AA_ICON}" alt=""></button>
          ${possessBtn}
          <span class="act-name" title="${esc(act?.label || '')}">${esc(short(act?.label || ''))}</span>
          <label class="reps" title="Quantas vezes repete (tiques, golpes)">× <input type="number" min="1" max="50" data-step="${i}" data-sf="reps" value="${st.reps || 1}"></label>
          ${isAttack || act?.canCrit ? `<button class="chip-ico ${crit.cls}" data-step-crit="${i}" title="Crítico: ${esc(crit.name)} — clique para trocar"><img src="${crit.img}" alt=""></button>` : ''}
          ${act && act.kind !== 'special' && act.kind !== 'summoner' ? `<button class="chip-ico" data-step-type="${i}" title="${esc(typ.name)} — clique para trocar"><img src="${typ.img}" alt=""></button>` : ''}
          ${isAttack ? `<button class="chip-ico ${st.onHit !== false ? '' : 'off'}" data-step-onhit="${i}" title="Dano ao contato dos itens: ${st.onHit !== false ? 'ligado' : 'desligado'} — clique para ${st.onHit !== false ? 'desligar' : 'ligar'}"><img src="${ONHIT_ICON}" alt=""></button>` : ''}
          <button class="small ghost" data-step-del="${i}" title="Remover este golpe">×</button>
        </div>
        <div class="step-res">${result}</div>
        ${extra}
        ${details}
      </div>`;
    }).join('');

    const dealt = (k) => sim.rows.filter((r) => r.actor === k && !r.missing).reduce((s, r) => s + r.total, 0);
    const healed = (k) => sim.end[k].healed;
    return `<div class="row spread"><h2>Sequência de golpes</h2>
        <div class="row">
          <button data-add-step="A" class="add-step" title="Adicionar golpe de ${esc(baseModel('A').name)}"><img class="ico sm" src="${champImg(baseModel('A'))}" alt=""> + golpe</button>
          <button data-add-step="B" class="add-step" title="Adicionar golpe de ${esc(baseModel('B').name)}"><img class="ico sm" src="${champImg(baseModel('B'))}" alt=""> + golpe</button>
          <button class="ghost" data-example>Exemplo Illaoi × Leona</button>
          <button class="ghost" data-clear-steps>Limpar</button>
        </div></div>
      <p class="muted">Cada linha é um golpe; clique nas imagens para trocar quem ataca, o alvo, a ação, o crítico, o tipo de dano e o dano ao contato (pare o mouse sobre um ícone para ver o que ele faz). Interações como o E da Illaoi, a R do Mordekaiser e do Sylas e a possessão do Viego são ações da própria sequência e valem a partir do golpe em que acontecem.</p>
      <div class="steps">${stepCards || '<div class="empty">Adicione golpes para simular uma troca.</div>'}</div>
      ${steps.length ? `<div class="scen-total">${['A', 'B'].map((k) => `<div class="who"><img class="ico" src="${champImg(baseModel(k))}" alt=""> ${esc(baseModel(k).name)}: causou <b>${fmt(dealt(k))}</b>${healed(k) ? ` · curou <b>${fmt(healed(k))}</b>` : ''} ${hpBar(sim.end[k].hp, sim.end[k].shield, this.sides[k].stats.total.hp)}</div>`).join('')}</div>` : ''}`;
  }

  /** Viego: escolher o campeão possuído num passo. */
  pickPossess(st, changed) {
    const env = this.env;
    const list = Object.values(env.champList).filter((c) => c.id !== 'Viego').sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    openPicker({
      title: 'Viego possui qual campeão?', placeholder: 'Buscar campeão…',
      entries: list.map((c) => ({ id: c.id, name: c.name, img: env.patch.img.champ(c.image.full), tags: c.tags })),
      onPick: async (id) => { await this.extraModel(id); st.possess = id; changed(); },
    });
  }

  /* ----------------------------- eventos ----------------------------- */
  bind() {
    const root = this.root; const app = this.app; const S = this.state;
    const changed = () => app.saveAndRender();
    const env = this.env;

    $$('[data-champ-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side;
      openChampPicker({
        title: k === 'A' ? 'Escolha o seu campeão' : 'Escolha o campeão inimigo', env, current: S[k].champ,
        onPick: async (id) => {
          S[k].champ = id; S[k].buffsOn = [];
          this.root.querySelector(`.side.${k}`)?.insertAdjacentHTML('afterbegin', '<div class="muted"><span class="spinner"></span> carregando…</div>');
          this.sides[k] = { model: await app.model(id) };
          S[k].ranks = autoRanks(S[k].level, this.sides[k].model);
          changed();
        },
      });
    }));
    $$('[data-item-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side; const i = Number(el.dataset.itemPick);
      openItemShop({ title: `Item ${i + 1} — ${this.sides[k].model.name}`, env, current: S[k].items[i], onPick: (id) => { S[k].items[i] = id; changed(); } });
    }));
    $$('details[data-dk]', root).forEach((el) => el.addEventListener('toggle', () => {
      S.ui ||= {}; S.ui.open ||= {};
      if (S.ui.open[el.dataset.dk] === el.open) return;
      S.ui.open[el.dataset.dk] = el.open;
      localStorage.setItem('lollab-state-v1', JSON.stringify(S)); // só salva: não redesenha a tela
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
$$('[data-sub]', root).forEach((el) => el.addEventListener('click', () => { S.ui ||= {}; S.ui.sub = el.dataset.sub; changed(); }));
    $$('[data-rank-set]', root).forEach((el) => el.addEventListener('click', () => { S[el.dataset.side].ranks[el.dataset.rankSet] = Number(el.dataset.v); changed(); }));
    $$('[data-buff-toggle]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side; const set = new Set(S[k].buffsOn); const id = el.dataset.buffToggle;
      if (set.has(id)) set.delete(id); else set.add(id);
      S[k].buffsOn = [...set]; changed();
    }));
    $$('[data-preset]', root).forEach((el) => el.addEventListener('click', () => {
      const [k, id] = el.dataset.preset.split(':');
      const p = this.presets?.[k]?.find((x) => x.id === id); if (!p) return;
      S.steps = JSON.parse(JSON.stringify(p.steps)); changed();
    }));
    $$('[data-field="startHpPct"]', root).forEach((el) => el.addEventListener('input', () => {
      const lab = el.closest('.cond-hp')?.querySelector('b'); if (lab) lab.textContent = `${el.value}%`;
    }));
        $$('[data-k="overviewCrit"]', root).forEach((el) => el.addEventListener('change', () => { S.overviewCrit = el.value; changed(); }));
    $$('[data-step]', root).forEach((el) => el.addEventListener('change', () => {
      const st = S.steps[Number(el.dataset.step)]; const f = el.dataset.sf;
      st[f] = el.type === 'checkbox' ? el.checked : f === 'reps' ? Number(el.value) : el.value;
      if (f === 'actor') st.actionId = this.sides[st.actor].actions[0]?.id;
      changed();
    }));
    $$('[data-step-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const i = Number(el.dataset.stepPick); const st = S.steps[i];
      const side = this.stepSides?.[i] || this.sides[st.actor];
      const entries = side.actions.map((a) => ({ id: a.id, name: a.label.replace(/^(Item|Runa|Feitiço) · /, ''), img: this.actionIcon(st.actor, a, side.model),
        sub: SOURCE_LABEL[a.kind] || a.kind, tags: [SOURCE_LABEL[a.kind] || a.kind] }));
      const kinds = [...new Set(entries.map((e) => e.sub))];
      openPicker({ title: `Ação de ${side.model.name}`, placeholder: 'Buscar ação…', entries, filters: kinds.map((x) => ({ value: x, label: x })),
        onPick: async (id) => {
          st.actionId = id;
          const act = side.actions.find((x) => x.id === id);
          if (act?.trigger === 'possess' && !st.possess) { this.pickPossess(st, changed); return; }
          changed();
        } });
    }));
    $$('[data-step-possess]', root).forEach((el) => el.addEventListener('click', () => this.pickPossess(S.steps[Number(el.dataset.stepPossess)], changed)));
    $$('[data-abil-slot]', root).forEach((el) => el.addEventListener('click', () => {
      const t = { k: el.dataset.abilSide, slot: el.dataset.abilSlot };
      this.tipOpen = this.tipOpen && this.tipOpen.k === t.k && this.tipOpen.slot === t.slot ? null : t;
      this.render();
    }));
    $('[data-abil-close]', root)?.addEventListener('click', () => { this.tipOpen = null; this.render(); });
    $$('[data-lane-pick]', root).forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.side;
      openPicker({ title: 'Rota', entries: LANES.map((l) => ({ id: l.id, name: l.label, img: laneIcon(l.id) })),
        onPick: (id) => { S[k].lane = id; changed(); } });
    }));
    $$('[data-step-crit]', root).forEach((el) => el.addEventListener('click', () => {
      const st = S.steps[Number(el.dataset.stepCrit)];
      openPicker({ title: 'Crítico neste golpe', entries: CRIT_OPTS.map((o) => ({ id: o.id, name: o.name, img: o.img, cls: o.cls })), onPick: (id) => { st.crit = id; changed(); } });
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
  return { onhit: 'ao contato', spellblade: 'lâmina encantada', active: 'ativo', proc: 'efeito' }[t] || t;
}

function hpBar(hp, shield, max) {
  const hpP = clamp(hp / max, 0, 1) * 100; const shP = clamp(shield / max, 0, 1 - hp / max) * 100;
  return `<div class="hpbar" title="${fmt(hp)} / ${fmt(max)}"><div class="hp" style="width:${hpP}%"></div>${shield > 0 ? `<div class="sh" style="left:${hpP}%;width:${shP}%"></div>` : ''}</div><small>${fmt(hp)} / ${fmt(max)}${shield > 0 ? ` +${fmt(shield)} escudo` : ''}</small>`;
}
