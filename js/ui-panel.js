// Painel 1 contra 1: dois campeões, itens, runas, estados, visão geral e sequência de cenário.
import { $, $$, esc, fmt, pct, gameText, DAMAGE_TYPES, clamp, stripTags, ROLE_PT, ITEM_TAG_PT, tPT } from './util.js';
import { openPicker } from './picker.js';

const SHARD_ICON = {
  5008: 'StatModsAdaptiveForceIcon', 5005: 'StatModsAttackSpeedIcon', 5007: 'StatModsCDRScalingIcon', 5010: 'StatModsMovementSpeedIcon',
  5001: 'StatModsHealthPlusIcon', 5011: 'StatModsHealthScalingIcon', 5013: 'StatModsTenacityIcon', 5002: 'StatModsArmorIcon', 5003: 'StatModsMagicResIcon',
};
const shardImg = (id) => `https://ddragon.leagueoflegends.com/cdn/img/perk-images/StatMods/${SHARD_ICON[id] || 'StatModsAdaptiveForceIcon'}.png`;
import { prepareSide, overview, simulate, defenseOf, buffValues, SOURCE_LABEL } from './engine.js';
import { renderTooltip, SLOTS } from './champion.js';
import { shardRows, SHARD_NAMES } from './gear.js';

export const DEFAULT_STATE = {
  A: {
    champ: 'Illaoi', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: ['3071', '3053', '', '', '', ''],
    runes: { primaryStyle: 8000, keystone: 8010, primary: [], secondaryStyle: 8400, secondary: [], shards: [5008, 5008, 5011] },
    buffsOn: [], manual: { armor: 0, mr: 0, shield: 0, pctRed: 0, flatRed: 0 }, startHpPct: 100, stacks: 0, runeStacks: 0,
  },
  B: {
    champ: 'Leona', level: 11, ranks: { Q: 3, W: 5, E: 1, R: 2 }, items: ['3190', '', '', '', '', ''],
    runes: { primaryStyle: 8400, keystone: 8439, primary: [], secondaryStyle: 8300, secondary: [], shards: [5008, 5008, 5011] },
    buffsOn: ['reg:leona-w'], manual: { armor: 0, mr: 0, shield: 0, pctRed: 0, flatRed: 0 }, startHpPct: 100, stacks: 0, runeStacks: 0,
  },
  steps: [
    { actor: 'A', actionId: 'illaoi-w-real', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'AA', reps: 1, crit: 'exp', onHit: true },
    { actor: 'A', actionId: 'illaoi-tentaculo', reps: 1, crit: 'exp', onHit: true },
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
    for (const k of ['A', 'B']) {
      const champ = this.state[k].champ;
      this.sides[k] = { model: await this.app.model(champ) };
    }
  }

  build() {
    const env = this.env;
    for (const k of ['A', 'B']) {
      const st = this.state[k];
      const model = this.sides[k]?.model;
      if (!model) continue;
      this.fixRunes(st.runes);
      const side = {
        key: k, model, level: clamp(Number(st.level) || 1, 1, 18), ranks: { ...st.ranks }, items: [...st.items],
        runes: st.runes, buffsOn: new Set(st.buffsOn), manual: st.manual, startHpPct: st.startHpPct, stacks: Number(st.stacks) || 0,
        runeStacks: Number(st.runeStacks) || 0,
      };
      this.sides[k] = prepareSide(side, env);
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
        <p class="muted">Cada ação aplicada uma vez no oponente com vida cheia e os estados ligados (armadura, escudo, reduções). Ataque básico já inclui efeitos "ao acertar" dos itens.</p>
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
    const statRows = [
      ['Vida', b.hp, t.hp - b.hp, t.hp], ['Mana', b.mana, t.mana - b.mana, t.mana], ['Dano de Ataque', b.ad, t.ad - b.ad, t.ad],
      ['Poder de Habilidade', 0, t.ap, t.ap], ['Armadura', b.armor, t.armor - b.armor, t.armor], ['Resistência Mágica', b.mr, t.mr - b.mr, t.mr],
    ];
    const notes = [...(s.notes || [])];
    if (!m.hasFormulas) notes.push('Este patch não tem as fórmulas deste campeão no CommunityDragon: só atributos.');
    const ehpP = (t.hp) * (1 + Math.max(0, def.armor) / 100);
    const ehpM = (t.hp) * (1 + Math.max(0, def.mr) / 100);
    return `<div class="card side ${k}">
      <div class="side-title row spread">
        <div class="champ-pick">
          <span class="tag">${k === 'A' ? 'Seu campeão' : 'Inimigo'}</span>
          <button class="champ-btn" data-side="${k}" data-champ-pick title="Trocar campeão">
            <img src="${env.patch.img.champ(m.dd.image.full)}" alt="">
            <span><b>${esc(m.name)}</b> <span class="swap">trocar ▾</span><br><span class="muted">${esc(m.title)} · ${m.isRanged ? 'longo alcance' : 'corpo a corpo'}</span></span>
          </button>
        </div>
      </div>
      <hr class="sep">
      <div class="row">
        <label>Nível <input type="number" min="1" max="18" value="${s.level}" data-side="${k}" data-level></label>
        <input type="range" min="1" max="18" value="${s.level}" data-side="${k}" data-level style="flex:1">
      </div>
      <div class="row" style="margin-top:.4rem">
        <div class="ranks">${['Q', 'W', 'E', 'R'].map(rankSel).join('')}</div>
        <button class="small" data-side="${k}" data-autorank>ranks automáticos</button>
      </div>
      <h4 style="margin-top:.8rem">Itens</h4>
      <div class="items">${[0, 1, 2, 3, 4, 5].map(itemSlot).join('')}</div>
      <div class="muted item-names">${itemNames.length ? itemNames.map(esc).join(' · ') : 'Clique num quadrado para escolher um item.'}</div>
      <details style="margin-top:.7rem" ${this.runesOpen?.[k] ? 'open' : ''} data-runes-box="${k}"><summary>Runas ${this.runeSummary(s)}</summary>${this.runesHTML(s)}</details>
      <details open><summary>Estado e defesa</summary>${this.stateHTML(s, def)}</details>
      <details open><summary>Atributos (nível ${s.level})</summary>
        <table class="stats-table">
          <tr><th>Atributo</th><th>Base</th><th>Bônus</th><th>Total</th></tr>
          ${statRows.map(([l, bv, bo, tv]) => `<tr><td>${l}</td><td>${fmt(bv)}</td><td class="bonus">${bo ? '+' + fmt(bo) : ''}</td><td>${fmt(tv)}</td></tr>`).join('')}
          <tr><td>Velocidade de Ataque</td><td>${fmt(b.attackSpeed, 3)}</td><td class="bonus">+${pct(t.as)}</td><td>${fmt(t.attackSpeed, 3)}${t.attackSpeedUncapped > 2.5 ? ' (limite)' : ''}</td></tr>
          <tr><td>Chance de Crítico</td><td></td><td></td><td>${pct(t.critChance, 0)} · dano ${pct(s.critMult, 0)}</td></tr>
          <tr><td>Letalidade / % Pen. Armadura</td><td></td><td></td><td>${fmt(t.lethality)} / ${pct(t.armorPenPct, 0)}</td></tr>
          <tr><td>Pen. Mágica / % Pen. Mágica</td><td></td><td></td><td>${fmt(t.magicPen)} / ${pct(t.magicPenPct, 0)}</td></tr>
          <tr><td>Aceleração de Habilidade</td><td></td><td></td><td>${fmt(t.haste)}</td></tr>
          <tr><td>Velocidade de Movimento</td><td></td><td></td><td>${fmt(t.ms)}</td></tr>
          <tr><td>Vida efetiva (físico / mágico)</td><td></td><td></td><td>${fmt(ehpP)} / ${fmt(ehpM)}</td></tr>
        </table>
        <p class="muted">Vida efetiva usa armadura e RM com os estados ligados, sem penetração do oponente. Força adaptativa virou ${s.stats.adaptiveTo === 'ad' ? 'Dano de Ataque' : 'Poder de Habilidade'}.</p>
      </details>
      ${s.championNotes ? `<p class="notice" style="margin-top:.6rem">${esc(s.championNotes)}</p>` : ''}
      ${notes.length ? `<p class="notice" style="margin-top:.6rem">${notes.map(esc).join('<br>')}</p>` : ''}
    </div>`;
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
      return `<tr><td>${esc(r.action.label)} ${r.est ? estBadge(note) : ''}<br><span class="badge-src">${SOURCE_LABEL[r.action.kind] || r.action.kind}</span>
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
    const actionOpts = (k, cur) => {
      const acts = sideOf(k).actions;
      const groups = {};
      for (const a of acts) (groups[SOURCE_LABEL[a.kind] || a.kind] ||= []).push(a);
      return Object.entries(groups).map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((a) => `<option value="${esc(a.id)}" ${a.id === cur ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</optgroup>`).join('');
    };
    const stepRows = steps.map((st, i) => {
      const acts = sideOf(st.actor).actions;
      if (!acts.some((a) => a.id === st.actionId)) st.actionId = acts[0]?.id;
      return `<div class="step">
        <span class="step-n">${i + 1}</span>
        <select data-step="${i}" data-sf="actor"><option value="A" ${st.actor === 'A' ? 'selected' : ''}>${esc(sideOf('A').model.name)}</option><option value="B" ${st.actor === 'B' ? 'selected' : ''}>${esc(sideOf('B').model.name)}</option></select>
        <select data-step="${i}" data-sf="actionId">${actionOpts(st.actor, st.actionId)}</select>
        <label title="Quantas vezes repete (tiques, golpes)">× <input type="number" min="1" max="50" data-step="${i}" data-sf="reps" value="${st.reps || 1}"></label>
        <select data-step="${i}" data-sf="crit" title="Crítico (só ataques)"><option value="exp" ${st.crit === 'exp' ? 'selected' : ''}>crítico esperado</option><option value="none" ${st.crit === 'none' ? 'selected' : ''}>sem crítico</option><option value="always" ${st.crit === 'always' ? 'selected' : ''}>sempre crítico</option></select>
        <select data-step="${i}" data-sf="typeOverride" title="Forçar tipo de dano"><option value="">tipo automático</option>${['physical', 'magic', 'true'].map((t) => `<option value="${t}" ${st.typeOverride === t ? 'selected' : ''}>${DAMAGE_TYPES[t].label}</option>`).join('')}</select>
        <label title="Aplicar efeitos ao acertar dos itens no ataque básico"><input type="checkbox" data-step="${i}" data-sf="onHit" ${st.onHit !== false ? 'checked' : ''}> ao acertar</label>
        <button class="small ghost" data-step-del="${i}" title="remover">×</button>
      </div>`;
    }).join('');

    const sim = simulate(this.sides, steps, this.env.registry.settings);
    const resRows = sim.rows.map((r) => {
      if (r.missing) return `<tr><td colspan="9" class="muted">Passo ${r.i + 1}: ação não disponível.</td></tr>`;
      const head = `<tr><td><b>${r.i + 1}</b></td><td><span class="actor-${r.actor}">${esc(this.sides[r.actor].model.name)}</span> → ${esc(r.action.label)}${r.step.reps > 1 ? ` ×${r.step.reps}` : ''}</td>
        <td></td><td class="num">${fmt(r.raw)}</td><td></td><td></td><td></td><td class="num"><b>${fmt(r.total)}</b></td><td>${hpBar(r.hpAfter, r.shieldAfter, r.maxHp)}</td></tr>`;
      const subs = r.comps.map((c) => `<tr class="sub"><td></td><td><span class="badge-src">${esc(SOURCE_LABEL[c.source] || c.source)}</span> ${esc(c.label.replace(/^(Item|Runa) · /, ''))} ${c.est ? estBadge(c.note) : ''}${c.note && !c.est ? `<br><small>${esc(c.note)}</small>` : ''}</td>
        <td>${typeBadge(c.type)}</td><td class="num">${fmt(c.raw)}</td>
        <td class="num">${c.effRes != null ? `${fmt(c.effRes)} → ×${c.mult.toFixed(3)}` : '—'}${c.amp ? `<br>+${pct(c.amp)} (${esc(c.ampNotes.join(', '))})` : ''}</td>
        <td class="num">${c.flatRed ? '-' + fmt(c.flatRed) : ''}${c.afterRes - c.final - c.flatRed > 0.5 ? ` -${fmt(c.afterRes - c.final - c.flatRed)}%` : ''}</td>
        <td class="num">${c.absorbed ? fmt(c.absorbed) : ''}</td><td class="num">${fmt(c.final)}</td><td class="num">${fmt(c.hpAfter)}</td></tr>`).join('');
      return head + subs;
    }).join('');
    const endA = sim.end.A; const endB = sim.end.B;
    const dealt = (k) => sim.rows.filter((r) => r.actor === k && !r.missing).reduce((s, r) => s + r.total, 0);
    return `<div class="row spread"><h2>Cenário (sequência de golpes)</h2>
        <div class="row">
          <button data-add-step="A">+ passo de ${esc(this.sides.A.model.name)}</button>
          <button data-add-step="B">+ passo de ${esc(this.sides.B.model.name)}</button>
          <button class="ghost" data-example>Exemplo Illaoi × Leona</button>
          <button class="ghost" data-clear-steps>Limpar</button>
        </div></div>
      <p class="muted">Monte a ordem dos golpes dos dois lados. Cada passo usa a vida, o escudo e os estados que sobraram do passo anterior (ex.: o escudo da Leona é consumido e depois a vida cai).</p>
      <div class="steps">${stepRows || '<div class="empty">Adicione passos para simular uma troca.</div>'}</div>
      ${steps.length ? `<div class="scroll" style="margin-top:.8rem"><table class="result">
        <tr><th>#</th><th>Ação / componente</th><th>Tipo</th><th class="num">Bruto</th><th class="num">Resist. efetiva → multiplicador</th><th class="num">Reduções</th><th class="num">Escudo absorveu</th><th class="num">Dano final</th><th>Vida do alvo</th></tr>
        ${resRows}
        <tr class="total"><td></td><td>${esc(this.sides.A.model.name)} causou ${fmt(dealt('A'))} · ${esc(this.sides.B.model.name)} causou ${fmt(dealt('B'))}</td><td colspan="5"></td>
          <td colspan="2">${esc(this.sides.A.model.name)}: ${fmt(endA.hp)} vida, ${fmt(endA.shield)} escudo<br>${esc(this.sides.B.model.name)}: ${fmt(endB.hp)} vida, ${fmt(endB.shield)} escudo</td></tr>
      </table></div>` : ''}`;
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
    $$('[data-runes-box]', root).forEach((el) => el.addEventListener('toggle', () => { (this.runesOpen ||= {})[el.dataset.runesBox] = el.open; }));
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
      const k = el.dataset.side; S[k].level = clamp(Number(el.value) || 1, 1, 18);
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
