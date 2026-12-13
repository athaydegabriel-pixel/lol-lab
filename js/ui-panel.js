// Painel 1 contra 1: dois campeões, itens, runas, estados, visão geral e sequência de cenário.
import { $, $$, esc, fmt, pct, gameText, DAMAGE_TYPES, clamp } from './util.js';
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
    const champOpts = Object.values(env.champList).map((c) => `<option value="${esc(c.name)}">`).join('');
    const itemOpts = [...new Set(Object.values(env.allItems).map((it) => it.name))]
      .sort((a, b) => a.localeCompare(b, 'pt')).map((n) => `<option value="${esc(n)}">`).join('');
    this.root.innerHTML = `
      <datalist id="dl-champs">${champOpts}</datalist>
      <datalist id="dl-items">${itemOpts}</datalist>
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
      return `<div class="item-slot">${it ? `<img src="${env.patch.img.item(id)}" alt="" title="${esc(it.name)}">` : '<span class="ph"></span>'}
        <input list="dl-items" data-side="${k}" data-item="${i}" value="${it ? esc(it.name) : ''}" placeholder="item ${i + 1}">
        ${id ? `<button class="small ghost" data-side="${k}" data-item-clear="${i}" title="remover">×</button>` : ''}</div>`;
    };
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
          <img src="${env.patch.img.champ(m.dd.image.full)}" alt="">
          <div><input list="dl-champs" data-side="${k}" data-champ value="${esc(m.name)}"><div class="muted">${esc(m.title)} · ${m.isRanged ? 'longo alcance' : 'corpo a corpo'}</div></div>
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
      <details style="margin-top:.7rem"><summary>Runas</summary>${this.runesHTML(s)}</details>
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

  runesHTML(s) {
    const k = s.key; const r = this.state[k].runes; const trees = this.env.trees;
    const pri = trees.find((t) => t.id === Number(r.primaryStyle)); const sec = trees.find((t) => t.id === Number(r.secondaryStyle));
    const sel = (attr, opts, cur) => `<select data-side="${k}" ${attr}>${opts.map((o) => `<option value="${o.id}" ${Number(cur) === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
    const secOpts = sec.slots.slice(1).flatMap((sl, row) => sl.runes.map((x) => ({ id: x.id, name: `${x.name} (linha ${row + 1})` })));
    const srows = this.env.shardRows;
    return `<div class="runes-edit" style="margin-top:.5rem">
      <div class="col"><label>Árvore principal</label>${sel('data-rune="primaryStyle"', trees, r.primaryStyle)}
        <label>Runa-chave</label>${sel('data-rune="keystone"', pri.slots[0].runes, r.keystone)}
        ${[1, 2, 3].map((i) => sel(`data-rune="primary" data-idx="${i - 1}"`, pri.slots[i].runes, r.primary[i - 1])).join('')}
      </div>
      <div class="col"><label>Árvore secundária</label>${sel('data-rune="secondaryStyle"', trees.filter((t) => t.id !== pri.id), r.secondaryStyle)}
        ${[0, 1].map((i) => sel(`data-rune="secondary" data-idx="${i}"`, secOpts, r.secondary[i])).join('')}
        <label>Fragmentos</label>
        ${srows.map((row, i) => sel(`data-rune="shards" data-idx="${i}"`, row.perks.map((id) => ({ id, name: `${row.label ? row.label + ': ' : ''}${SHARD_NAMES[id] || id}` })), r.shards[i])).join('')}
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
    const findItem = (name) => Object.entries(this.env.allItems).find(([, it]) => it.name.toLowerCase() === name.trim().toLowerCase())?.[0];

    $$('[data-champ]', root).forEach((el) => el.addEventListener('change', async () => {
      const c = Object.values(this.env.champList).find((x) => x.name.toLowerCase() === el.value.trim().toLowerCase() || x.id.toLowerCase() === el.value.trim().toLowerCase());
      if (!c) { el.value = this.sides[el.dataset.side].model.name; return; }
      const k = el.dataset.side;
      S[k].champ = c.id; S[k].buffsOn = [];
      this.root.querySelector(`.side.${k}`)?.insertAdjacentHTML('afterbegin', '<div class="muted"><span class="spinner"></span> carregando…</div>');
      this.sides[k] = { model: await app.model(c.id) };
      S[k].ranks = autoRanks(S[k].level, this.sides[k].model);
      changed();
    }));
    $$('[data-level]', root).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.side; S[k].level = clamp(Number(el.value) || 1, 1, 18);
      S[k].ranks = autoRanks(S[k].level, this.sides[k].model); changed();
    }));
    $$('[data-rank]', root).forEach((el) => el.addEventListener('change', () => { S[el.dataset.side].ranks[el.dataset.rank] = Number(el.value); changed(); }));
    $$('[data-autorank]', root).forEach((el) => el.addEventListener('click', () => { const k = el.dataset.side; S[k].ranks = autoRanks(S[k].level, this.sides[k].model); changed(); }));
    $$('[data-item]', root).forEach((el) => el.addEventListener('change', () => {
      const id = findItem(el.value); const k = el.dataset.side;
      S[k].items[Number(el.dataset.item)] = id || ''; changed();
    }));
    $$('[data-item-clear]', root).forEach((el) => el.addEventListener('click', () => { S[el.dataset.side].items[Number(el.dataset.itemClear)] = ''; changed(); }));
    $$('[data-rune]', root).forEach((el) => el.addEventListener('change', () => {
      const r = S[el.dataset.side].runes; const f = el.dataset.rune; const v = Number(el.value);
      if (el.dataset.idx != null) { r[f] = [...(r[f] || [])]; r[f][Number(el.dataset.idx)] = v; } else r[f] = v;
      if (f === 'primaryStyle') { r.keystone = null; r.primary = []; }
      if (f === 'secondaryStyle') r.secondary = [];
      if (f === 'secondary') {
        // não permite duas runas da mesma linha
        const trees = this.env.trees; const sec = trees.find((t) => t.id === Number(r.secondaryStyle));
        const rowOf = (id) => sec.slots.findIndex((s) => s.runes.some((x) => x.id === id));
        const other = r.secondary[1 - Number(el.dataset.idx)];
        if (rowOf(other) === rowOf(v)) r.secondary[1 - Number(el.dataset.idx)] = null;
      }
      changed();
    }));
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

function triggerLabel(t) {
  return { onhit: 'ao acertar', spellblade: 'lâmina encantada', active: 'ativo', proc: 'efeito' }[t] || t;
}

function hpBar(hp, shield, max) {
  const hpP = clamp(hp / max, 0, 1) * 100; const shP = clamp(shield / max, 0, 1 - hp / max) * 100;
  return `<div class="hpbar" title="${fmt(hp)} / ${fmt(max)}"><div class="hp" style="width:${hpP}%"></div>${shield > 0 ? `<div class="sh" style="left:${hpP}%;width:${shP}%"></div>` : ''}</div><small>${fmt(hp)} / ${fmt(max)}${shield > 0 ? ` +${fmt(shield)} escudo` : ''}</small>`;
}
