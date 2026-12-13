// Enciclopédia: campeões (com valores por rank e dados internos), itens e runas do patch escolhido.
import { $, $$, esc, fmt, pct, gameText, DAMAGE_TYPES, ROLE_PT, ITEM_TAG_PT, tPT } from './util.js';
import { SLOTS, renderTooltip, prettyCalc } from './champion.js';
import { evalCalc, dataValues, growth, STAT_LABELS } from './calc.js';
import { prepareSide } from './engine.js';

/** Nome interno traduzido, com o original do jogo no "title" (passar o mouse). */
const ptName = (n) => {
  const t = prettyCalc(String(n));
  const nice = t && t !== n ? t.charAt(0).toUpperCase() + t.slice(1) : n;
  return `<span class="int-name" title="${esc(n)}">${esc(nice)}</span>`;
};
import { itemStats, perkSource, perkRecord, SHARD_NAMES } from './gear.js';

const typeBadge = (t) => `<span class="dt ${DAMAGE_TYPES[t]?.cls || ''}">${esc(DAMAGE_TYPES[t]?.label || t)}</span>`;

/* ================================ CAMPEÕES ================================ */
export class ChampionsView {
  constructor(root, app) { this.root = root; this.app = app; this.filter = ''; this.role = ''; this.selected = null; }

  render() {
    const env = this.app.env;
    const list = Object.values(env.champList).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const roles = [...new Set(list.flatMap((c) => c.tags))].sort();
    const shown = list.filter((c) => (!this.filter || c.name.toLowerCase().includes(this.filter.toLowerCase())) && (!this.role || c.tags.includes(this.role)));
    this.root.innerHTML = `
      <div class="toolbar">
        <input type="search" placeholder="Buscar campeão…" value="${esc(this.filter)}" data-f>
        <select data-role><option value="">Todas as funções</option>${roles.map((r) => `<option value="${esc(r)}" ${r === this.role ? 'selected' : ''}>${esc(tPT(ROLE_PT, r))}</option>`).join('')}</select>
        <span class="muted">${shown.length} de ${list.length} campeões no patch ${esc(env.patch.ver)}</span>
      </div>
      <div class="cards">${shown.map((c) => `<div class="c" data-id="${esc(c.id)}"><img loading="lazy" src="${env.patch.img.champ(c.image.full)}" alt=""><div>${esc(c.name)}</div></div>`).join('')}</div>
      <div class="detail" id="champ-detail">${this.selected ? '<div class="empty"><span class="spinner"></span></div>' : '<div class="empty">Clique num campeão para ver habilidades, valores por rank e dados internos.</div>'}</div>`;
    $('[data-f]', this.root).addEventListener('input', (e) => { this.filter = e.target.value; const pos = e.target.selectionStart; this.render(); const el = $('[data-f]', this.root); el.focus(); el.setSelectionRange(pos, pos); });
    $('[data-role]', this.root).addEventListener('change', (e) => { this.role = e.target.value; this.render(); });
    $$('.cards .c', this.root).forEach((el) => el.addEventListener('click', () => { this.selected = el.dataset.id; this.showDetail(); $('#champ-detail', this.root).scrollIntoView({ behavior: 'smooth' }); }));
    if (this.selected) this.showDetail();
  }

  async showDetail() {
    const env = this.app.env; const box = $('#champ-detail', this.root);
    box.innerHTML = '<div class="empty"><span class="spinner"></span> Carregando…</div>';
    const model = await this.app.model(this.selected);
    const s = model.stats;
    // Lado "nu" para calcular valores: sem itens, sem runas.
    const mk = (level, ranks) => prepareSide({ key: 'X', model, level, ranks, items: [], runes: {}, buffsOn: new Set(), manual: {}, startHpPct: 100, stacks: 0, runeStacks: 0 }, { ...env, registry: { ...env.registry, champions: {} } });
    const side18 = mk(18, { Q: 5, W: 5, E: 5, R: 3 });

    const statLine = (label, base, per) => `<tr><td>${label}</td><td>${fmt(base, 2)}</td><td>${per ? '+' + fmt(per, 2) : ''}</td><td>${fmt(growth(base, per || 0, 18), 1)}</td></tr>`;
    const stats = `<table class="stats-table">
      <tr><th>Atributo</th><th>Nível 1</th><th>Por nível</th><th>Nível 18</th></tr>
      ${statLine('Vida', s.hp, s.hpperlevel)}${statLine('Mana / recurso', s.mp, s.mpperlevel)}${statLine('Dano de Ataque', s.attackdamage, s.attackdamageperlevel)}
      ${statLine('Armadura', s.armor, s.armorperlevel)}${statLine('Resistência Mágica', s.spellblock, s.spellblockperlevel)}
      ${statLine('Regen. de Vida (5s)', s.hpregen, s.hpregenperlevel)}
      <tr><td>Velocidade de Ataque</td><td>${fmt(s.attackspeed, 3)}</td><td>+${fmt(s.attackspeedperlevel, 2)}%</td><td>razão ${fmt(model.asRatio ?? s.attackspeed, 3)}</td></tr>
      <tr><td>Velocidade de Movimento</td><td>${s.movespeed}</td><td></td><td></td></tr>
      <tr><td>Alcance</td><td>${s.attackrange}</td><td></td><td></td></tr>
    </table>`;

    const slots = SLOTS.map((slot) => {
      const sl = model.slots[slot];
      const maxRank = slot === 'P' ? 1 : sl.maxRank;
      const acts = model.actions.filter((a) => a.slot === slot);
      const rankCols = Array.from({ length: maxRank }, (_, i) => i + 1);
      const valueRows = acts.map((a) => {
        const src = a.ref ? (sl.src.refs(a.ref) || sl.src) : sl.src;
        const cells = rankCols.map((r) => {
          const v0 = evalCalc(src, a.calc, { rank: r, level: slot === 'P' ? 1 : Math.min(18, r * 2 + 1), me: { base: zeroStats(), total: zeroStats() }, statNames: side18.statNames, stacks: 0, isRanged: model.isRanged });
          return `<td class="num">${v0.pct ? pct(v0.v, 2) : fmt(v0.v)}${v0.est ? '*' : ''}</td>`;
        }).join('');
        return `<tr><td>${esc(a.label.split(' — ').pop())} ${typeBadge(a.type)}</td>${cells}</tr>`;
      }).join('');
      // dados internos
      const dv = sl.rec ? (sl.rec.DataValues || sl.rec.mDataValues || []) : [];
      const dvRows = dv.map((x) => {
        const vals = x.values ?? x.mValues ?? [];
        const show = slot === 'P' ? [vals[1] ?? vals[0]] : rankCols.map((r) => vals[r]);
        return `<tr><td>${ptName(x.name ?? x.mName)}</td>${show.map((v) => `<td class="num">${v == null ? '' : fmt(v, 3)}</td>`).join('')}</tr>`;
      }).join('');
      const calcNames = Object.keys(sl.src.calcs);
      return `<div class="spell"><img src="${sl.icon}" alt=""><div>
        <b>${slot === 'P' ? 'Passiva' : slot} — ${esc(sl.name)}</b>
        <div>${gameText(renderTooltip(model, slot, side18))}</div>
        ${sl.cooldown ? `<div class="meta">Recarga: ${sl.cooldown.join(' / ')}s ${sl.cost?.some(Boolean) ? `· Custo: ${sl.cost.join(' / ')}` : ''} · Alcance: ${(sl.range || []).join(' / ')}</div>` : ''}
        ${valueRows ? `<h4 style="margin-top:.5rem">Dano base por rank (sem escalonamentos)</h4>
          <div class="scroll"><table class="result"><tr><th>Componente</th>${rankCols.map((r) => `<th class="num">${slot === 'P' ? 'base' : 'rank ' + r}</th>`).join('')}</tr>${valueRows}</table></div>` : ''}
        ${sl.rec ? `<details style="margin-top:.4rem"><summary>Dados internos (passiva oculta, valores que não aparecem no texto)</summary>
          ${dvRows ? `<div class="scroll"><table class="result"><tr><th>Valor</th>${(slot === 'P' ? [1] : rankCols).map((r) => `<th class="num">${slot === 'P' ? '' : 'rank ' + r}</th>`).join('')}</tr>${dvRows}</table></div>` : '<p class="muted">Sem valores nomeados.</p>'}
          <p class="muted">Fórmulas: ${calcNames.map(ptName).join(', ') || 'nenhuma'}</p>
          <p class="muted small-note">Passe o mouse num nome para ver o original do jogo.</p>
          <dl class="kv">${sl.extra?.castTime != null ? `<dt>Tempo de conjuração</dt><dd>${fmt(sl.extra.castTime, 3)}s</dd>` : ''}${sl.extra?.missileSpeed ? `<dt>Velocidade do projétil</dt><dd>${fmt(sl.extra.missileSpeed)}</dd>` : ''}</dl>
        </details>` : '<p class="muted">Sem dados do CommunityDragon para esta habilidade neste patch.</p>'}
      </div></div>`;
    }).join('');

    box.innerHTML = `<div class="card">
      <div class="row"><img src="${env.patch.img.champ(model.dd.image.full)}" style="width:72px;height:72px;border-radius:8px" alt="">
        <div><h2>${esc(model.name)}</h2><div class="muted">${esc(model.title)} · ${model.dd.tags.map((t) => tPT(ROLE_PT, t)).join(', ')} · ${model.isRanged ? 'longo alcance' : 'corpo a corpo'} · recurso: ${esc(model.dd.partype)}</div>
        <button class="small" data-to-panel="A">Usar como meu campeão</button> <button class="small" data-to-panel="B">Usar como inimigo</button></div></div>
      <hr class="sep">
      <div class="grid2"><div>${stats}</div><div><p class="muted">${esc(model.dd.lore || model.dd.blurb || '')}</p>
        <p class="muted">Os textos abaixo mostram os valores no nível 18 com todas as habilidades no máximo, sem itens. "*" = valor com partes estimadas.</p></div></div>
      ${slots}
    </div>`;
    $$('[data-to-panel]', box).forEach((el) => el.addEventListener('click', () => this.app.setChampion(el.dataset.toPanel, model.id)));
  }
}

function zeroStats() {
  return { ap: 0, ad: 0, armor: 0, mr: 0, as: 0, ms: 0, hp: 0, maxHp: 0, currentHp: 0, mana: 0, critChance: 0, critDamage: 0, haste: 0, lethality: 0 };
}

/* ================================ ITENS ================================ */
export class ItemsView {
  constructor(root, app) { this.root = root; this.app = app; this.filter = ''; this.tag = ''; this.onlyFinal = true; this.open = null; }

  render() {
    const env = this.app.env;
    const all = Object.entries(env.allItems).sort((a, b) => a[1].gold.total - b[1].gold.total || a[1].name.localeCompare(b[1].name, 'pt'));
    const tags = [...new Set(all.flatMap(([, it]) => (it.tags || []).map((t) => tPT(ITEM_TAG_PT, t))))].sort((a, b) => a.localeCompare(b, 'pt'));
    const shown = all.filter(([, it]) => (!this.filter || it.name.toLowerCase().includes(this.filter.toLowerCase()) || (it.plaintext || '').toLowerCase().includes(this.filter.toLowerCase()))
      && (!this.tag || (it.tags || []).some((t) => tPT(ITEM_TAG_PT, t) === this.tag)) && (!this.onlyFinal || !it.into || it.into.length === 0));
    this.root.innerHTML = `
      <div class="toolbar">
        <input type="search" placeholder="Buscar item…" value="${esc(this.filter)}" data-f>
        <select data-tag><option value="">Todas as categorias</option>${tags.map((t) => `<option value="${esc(t)}" ${t === this.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <label><input type="checkbox" data-final ${this.onlyFinal ? 'checked' : ''}> só itens finais</label>
        <span class="muted">${shown.length} itens · Summoner's Rift · patch ${esc(env.patch.ver)}</span>
        ${env.itemsBinReady ? '' : '<span class="muted"><span class="spinner"></span> carregando dados internos dos itens…</span>'}
      </div>
      <div class="card">${shown.map(([id, it]) => this.itemHTML(id, it)).join('') || '<div class="empty">Nenhum item.</div>'}</div>`;
    const f = $('[data-f]', this.root);
    f.addEventListener('input', (e) => { this.filter = e.target.value; const pos = e.target.selectionStart; this.render(); const el = $('[data-f]', this.root); el.focus(); el.setSelectionRange(pos, pos); });
    $('[data-tag]', this.root).addEventListener('change', (e) => { this.tag = e.target.value; this.render(); });
    $('[data-final]', this.root).addEventListener('change', (e) => { this.onlyFinal = e.target.checked; this.render(); });
  }

  itemHTML(id, it) {
    const env = this.app.env;
    const st = itemStats(it);
    const statList = Object.entries(st).map(([k, v]) => {
      const pctKeys = ['asPct', 'critChance', 'critDamage', 'armorPenPct', 'magicPenPct', 'msPct', 'lifesteal', 'omnivamp', 'tenacity'];
      const label = { asPct: 'Velocidade de Ataque', msPct: 'Velocidade de Movimento', msFlat: 'Velocidade de Movimento' }[k] || STAT_LABELS[k] || k;
      return `<span class="pill">${pctKeys.includes(k) ? pct(v, 0) : fmt(v, 1)} ${esc(label)}</span>`;
    }).join(' ');
    const reg = env.registry.items[id];
    const rec = env.itemsBin?.[`Items/${id}`];
    const dv = rec ? dataValues(rec) : null;
    const calcs = rec?.mItemCalculations ? Object.keys(rec.mItemCalculations).filter((n) => !n.startsWith('{')) : [];
    return `<div class="item-row"><img loading="lazy" src="${env.patch.img.item(id)}" alt=""><div>
      <div class="row spread"><b>${esc(it.name)}</b><span class="muted">${fmt(it.gold.total)} de ouro · id ${esc(id)}</span></div>
      <div>${statList}</div>
      <div style="margin-top:.3rem">${gameText((it.description || '').replace(/<stats>[\s\S]*?<\/stats>/i, ''))}</div>
      ${reg ? `<div style="margin-top:.3rem">${(reg.procs || []).map((p) => `<span class="pill">no painel: ${esc(p.label)} ${typeBadge(p.type)}</span>`).join(' ')}${(reg.buffs || []).map((b) => `<span class="pill">estado: ${esc(b.label)}</span>`).join(' ')}</div>` : ''}
      ${dv && Object.keys(dv).length ? `<details style="margin-top:.3rem"><summary>Dados internos</summary>
        <dl class="kv">${Object.entries(dv).map(([k, v]) => `<dt>${ptName(k)}</dt><dd>${Array.isArray(v) ? v.map((x) => fmt(x, 3)).join(' / ') : fmt(v, 3)}</dd>`).join('')}</dl>
        ${calcs.length ? `<p class="muted">Fórmulas: ${calcs.map(ptName).join(', ')}</p>` : ''}</details>` : ''}
    </div></div>`;
  }
}

/* ================================ RUNAS ================================ */
export class RunesView {
  constructor(root, app) { this.root = root; this.app = app; }

  render() {
    const env = this.app.env;
    const trees = env.trees;
    const runeBlock = (r) => {
      const src = perkSource(env.perksBin, r.id);
      const reg = env.registry.runes[r.id];
      return `<div class="rune"><img loading="lazy" src="${env.patch.img.rune(r.icon)}" alt=""><div>
        <b>${esc(r.name)}</b> <span class="muted">id ${r.id}</span>
        <div>${gameText(r.longDesc || r.shortDesc)}</div>
        ${reg?.procs ? `<div>${reg.procs.map((p) => `<span class="pill">no painel: ${esc(p.label)} ${typeBadge(p.type)}</span>`).join(' ')}</div>` : ''}
        ${reg?.amp ? '<span class="pill">amplificador de dano no painel</span>' : ''}${reg?.stats ? '<span class="pill">atributos no painel</span>' : ''}
        ${src && Object.keys(src.dv).length ? `<details><summary>Dados internos</summary><dl class="kv">${Object.entries(src.dv).filter(([k]) => !k.startsWith('{')).map(([k, v]) => `<dt>${ptName(k)}</dt><dd>${fmt(Number(v), 3)}</dd>`).join('')}</dl>
          ${Object.keys(src.calcs).length ? `<p class="muted">Fórmulas: ${Object.keys(src.calcs).filter((n) => !n.startsWith('{')).map(ptName).join(', ')}</p>` : ''}</details>` : ''}
      </div></div>`;
    };
    const shards = env.shardRows.map((row) => `<div><b>${esc(row.label || 'Fragmento')}</b>: ${row.perks.map((id) => {
      const src = perkSource(env.perksBin, id);
      const vals = src ? Object.entries(src.dv).filter(([k]) => !k.startsWith('{')).map(([k, v]) => `${prettyCalc(k)} ${fmt(Number(v), 2)}`).join(', ') : '';
      return `<span class="pill">${esc(SHARD_NAMES[id] || id)}${vals ? ` (${esc(vals)})` : ''}</span>`;
    }).join(' ')}</div>`).join('');
    this.root.innerHTML = `
      ${env.perksBin ? '' : '<p class="notice">Este patch não tem os dados internos das runas no CommunityDragon. Só os textos oficiais estão disponíveis.</p>'}
      <div class="grid2">${trees.map((t) => `<div class="card tree">
        <div class="tree-head"><img src="${env.patch.img.rune(t.icon)}" alt=""><h2>${esc(t.name)}</h2></div>
        ${t.slots.map((sl, i) => `<h4 style="margin-top:.6rem">${i === 0 ? 'Runas-chave' : `Linha ${i}`}</h4>${sl.runes.map(runeBlock).join('')}`).join('')}
      </div>`).join('')}</div>
      <div class="card"><h2>Fragmentos de atributo</h2>${shards}</div>`;
  }
}

/* ================================ SOBRE ================================ */
export function aboutHTML(env) {
  return `<div class="card stack">
    <h2>Como funciona</h2>
    <p><b>Patch:</b> o seletor no topo troca todos os números do site: atributos dos campeões, valores das habilidades, itens, runas e fragmentos. Os dados vêm do <b>Data Dragon</b> (oficial da Riot: textos, atributos, itens) e do <b>CommunityDragon</b> (fórmulas extraídas dos arquivos do jogo) do mesmo patch.</p>
    <p><b>Exato x estimado:</b> quando a fórmula do jogo é lida e calculada por completo, o número é exato para as condições escolhidas. O selo <span class="badge-est">estimado</span> aparece quando a fórmula depende de algo que o painel não simula sozinho (acúmulos, condições, tipo de dano deduzido, % de vida sem indicação clara). Passe o mouse no selo para ver o motivo.</p>
    <p><b>Ordem do cálculo de cada golpe:</b> dano bruto → resistência efetiva (armadura ou RM, menos % de penetração e depois letalidade ou penetração fixa) → multiplicador 100/(100+resistência) → amplificadores de runas → redução percentual do alvo → redução fixa por golpe → escudo → vida.</p>
    <p><b>Cadastro de fórmulas por patch:</b> a pasta <code>formulas/</code> diz quais fórmulas de itens, runas e campeões são dano, de que tipo e quando acontecem. Os números continuam vindo do patch escolhido. O arquivo <code>formulas/index.json</code> define de qual patch até qual patch cada arquivo vale. Arquivos ativos agora: ${env.registry.files.map((f) => `<code>${esc(f)}</code>`).join(', ')}.</p>
    <p><b>Limites conhecidos:</b> efeitos de controle, cura, tempo de recarga entre golpes e interações muito específicas de cada campeão não são simulados automaticamente. Use os campos de estado manual ou cadastre o caso em <code>formulas/</code>. O seletor começa no patch 11.8: antes disso os textos oficiais e as fórmulas do CommunityDragon não se correspondem.</p>
    <p class="muted">Patch carregado: Data Dragon ${esc(env.patch.ver)} · CommunityDragon <span id="cd-base"></span></p>
  </div>`;
}
