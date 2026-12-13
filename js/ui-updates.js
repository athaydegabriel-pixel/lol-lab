// Atualizações: compara um patch com o anterior (campeões, itens e runas) usando o Data Dragon e o CommunityDragon.
import { $, $$, esc, fmt, stripTags } from './util.js';
import { listVersions, Patch, riftItems } from './data.js';
import { loadChampionModel, prettyCalc } from './champion.js';
import { itemStats } from './gear.js';
import { STAT_LABELS } from './calc.js';
import { openPicker } from './picker.js';

const CHAMP_STATS = {
  hp: 'Vida', hpperlevel: 'Vida por nível', mp: 'Mana', mpperlevel: 'Mana por nível', movespeed: 'Velocidade de Movimento',
  armor: 'Armadura', armorperlevel: 'Armadura por nível', spellblock: 'Resistência Mágica', spellblockperlevel: 'RM por nível',
  attackrange: 'Alcance de ataque', hpregen: 'Regen. de Vida', hpregenperlevel: 'Regen. de Vida por nível', mpregen: 'Regen. de Mana',
  mpregenperlevel: 'Regen. de Mana por nível', attackdamage: 'Dano de Ataque', attackdamageperlevel: 'Dano de Ataque por nível',
  attackspeedperlevel: 'Vel. de Ataque por nível (%)', attackspeed: 'Velocidade de Ataque',
};

/** Link das notas oficiais. A partir de 2026 (DDragon 16.x) a Riot numera os patches pelo ano: 16.N → 26.N. */
export function patchNotesUrl(short) {
  const [maj, min] = short.split('.').map(Number);
  if (maj >= 16) return `https://www.leagueoflegends.com/pt-br/news/game-updates/patch-${maj + 10}-${min}-notes/`;
  if (maj <= 14) return `https://www.leagueoflegends.com/pt-br/news/game-updates/patch-${maj}-${min}-notes/`;
  return 'https://www.leagueoflegends.com/pt-br/news/tags/patch-notes/';
}
export function patchLabel(short) {
  const [maj, min] = short.split('.').map(Number);
  return maj >= 16 ? `${maj + 10}.${min}` : short; // 2026: 26.N
}

const arrow = (a, b, better = 'up') => {
  const up = b > a;
  const good = better === 'up' ? up : !up;
  return `<span class="${good ? 'diff-up' : 'diff-down'}">${fmt(a, 3)} → ${fmt(b, 3)}</span>`;
};
const textOf = (s) => stripTags(String(s || '').replace(/<br\s*\/?>/gi, ' ')).replace(/\s+/g, ' ').trim();

export class UpdatesView {
  constructor(root, app) { this.root = root; this.app = app; this.sel = null; this.cache = new Map(); this.abil = {}; }

  async render() {
    if (!this.versions) {
      this.root.innerHTML = '<div class="empty"><span class="spinner"></span> Carregando lista de patches…</div>';
      const all = await listVersions();
      const seen = new Set(); this.versions = [];
      for (const v of all) { const s = v.split('.').slice(0, 2).join('.'); if (!seen.has(s)) { seen.add(s); this.versions.push(v); } }
    }
    if (!this.sel) this.sel = this.app.env?.patch.ver && this.versions.includes(this.app.env.patch.ver) ? this.app.env.patch.ver : this.versions[0];
    const bySeason = {};
    for (const v of this.versions) (bySeason[v.split('.')[0]] ||= []).push(v);
    const short = (v) => v.split('.').slice(0, 2).join('.');
    this.root.innerHTML = `<div class="card">
        <h2>Atualizações por patch</h2>
        <p class="muted">${this.versions.length} patches localizados (de ${short(this.versions[this.versions.length - 1])} até ${short(this.versions[0])}). Escolha um para ver o que mudou em relação ao anterior, direto dos dados do jogo.</p>
        <div class="row upd-pick">
          <label>Temporada <select data-season>${Object.keys(bySeason).sort((a, b) => b - a).map((s) => `<option value="${s}" ${s === this.sel.split('.')[0] ? 'selected' : ''}>${2010 + Number(s)}${Number(s) < 16 ? ` (patches ${s}.x)` : ''}</option>`).join('')}</select></label>
          <label>Patch <select data-patch>${bySeason[this.sel.split('.')[0]].map((v) => `<option value="${esc(v)}" ${v === this.sel ? 'selected' : ''}>${esc(patchLabel(short(v)))}</option>`).join('')}</select></label>
        </div>
      </div>
      <div class="card" style="margin-top:.8rem" id="upd-body"><div class="empty"><span class="spinner"></span> Comparando…</div></div>`;
    $('[data-season]', this.root).addEventListener('change', (e) => { this.sel = bySeason[e.target.value][0]; this.render(); });
    $('[data-patch]', this.root).addEventListener('change', (e) => { this.sel = e.target.value; this.render(); });
    const idx = this.versions.indexOf(this.sel);
    const prev = this.versions[idx + 1];
    const body = $('#upd-body', this.root);
    if (!prev) { body.innerHTML = '<p class="muted">Este é o patch mais antigo da lista: não há anterior para comparar.</p>'; return; }
    try {
      const d = await this.diff(this.sel, prev);
      if (this.sel !== this.versions[idx]) return;
      body.innerHTML = this.diffHTML(d);
      this.bindBody(body, d);
    } catch (e) {
      console.error(e);
      body.innerHTML = `<div class="notice">Não consegui comparar: ${esc(e.message)}</div>`;
    }
  }

  async load(ver) {
    if (!this.cache.has(ver)) {
      const p = new Patch(ver, ver === this.versions[0]);
      this.cache.set(ver, Promise.all([p.championList(), p.items(), p.runes()]).then(([champs, items, runes]) => ({ p, champs, items, runes })));
    }
    return this.cache.get(ver);
  }

  async diff(ver, prevVer) {
    const [N, O] = await Promise.all([this.load(ver), this.load(prevVer)]);
    const out = { ver, prevVer, N, O, champs: [], newChamps: [], items: [], newItems: [], goneItems: [], runes: [], notes: [] };
    // Campeões: atributos base
    const zeroPL = (cs) => Object.values(cs).filter((c) => c.stats && c.stats.hpperlevel === 0).length / Object.keys(cs).length > 0.5;
    const skipPL = zeroPL(N.champs) || zeroPL(O.champs);
    if (skipPL) out.notes.push('O Data Dragon deste patch veio com os atributos "por nível" zerados (erro conhecido da Riot): esses campos foram ignorados na comparação.');
    for (const [id, c] of Object.entries(N.champs)) {
      const o = O.champs[id];
      if (!o) { out.newChamps.push(c); continue; }
      const ch = [];
      for (const k of Object.keys(CHAMP_STATS)) {
        if (skipPL && /perlevel/.test(k)) continue;
        const a = Number(o.stats?.[k] ?? 0); const b = Number(c.stats?.[k] ?? 0);
        if (Math.abs(a - b) > 1e-6) ch.push({ k, a, b });
      }
      if (ch.length) out.champs.push({ c, ch });
    }
    // Itens (Summoner's Rift)
    const ni = riftItems(N.items); const oi = riftItems(O.items);
    for (const [id, it] of Object.entries(ni)) {
      const o = oi[id];
      if (!o) { out.newItems.push({ id, it }); continue; }
      const ch = [];
      if ((o.gold?.total ?? 0) !== (it.gold?.total ?? 0)) ch.push({ label: 'Preço', a: o.gold.total, b: it.gold.total, better: 'down' });
      const sa = itemStats(o); const sb = itemStats(it);
      for (const k of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
        const a = sa[k] || 0; const b = sb[k] || 0;
        if (Math.abs(a - b) > 1e-6) ch.push({ label: STAT_LABELS[k] || k, a, b, better: 'up' });
      }
      const ta = textOf(o.description); const tb = textOf(it.description);
      if (ta !== tb) ch.push({ text: true, a: ta, b: tb });
      if (ch.length) out.items.push({ id, it, ch });
    }
    for (const [id, it] of Object.entries(oi)) if (!ni[id]) out.goneItems.push({ id, it });
    // Runas: textos
    const flat = (trees) => { const m = {}; for (const t of trees) for (const s of t.slots) for (const r of s.runes) m[r.id] = { ...r, tree: t.name }; return m; };
    const nr = flat(N.runes); const or = flat(O.runes);
    for (const [id, r] of Object.entries(nr)) {
      const o = or[id];
      if (!o) { out.runes.push({ r, isNew: true }); continue; }
      const a = textOf(o.longDesc); const b = textOf(r.longDesc);
      if (a !== b) out.runes.push({ r, a, b });
    }
    for (const [id, r] of Object.entries(or)) if (!nr[id]) out.runes.push({ r, gone: true });
    return out;
  }

  diffHTML(d) {
    const short = (v) => v.split('.').slice(0, 2).join('.');
    const p = d.N.p;
    const textDiff = (a, b) => `<details class="step-det"><summary>texto alterado</summary><div class="small-note"><b>Antes:</b> ${esc(a)}</div><div class="small-note"><b>Agora:</b> ${esc(b)}</div></details>`;
    const champRows = d.champs.sort((x, y) => x.c.name.localeCompare(y.c.name, 'pt')).map(({ c, ch }) => `<div class="upd-row"><img src="${p.img.champ(c.image.full)}" alt="">
        <div><b>${esc(c.name)}</b> <button class="small ghost" data-abil="${esc(c.id)}">comparar habilidades</button>
        <ul>${ch.map((x) => `<li>${CHAMP_STATS[x.k]}: ${arrow(x.a, x.b)}</li>`).join('')}</ul><div data-abil-out="${esc(c.id)}"></div></div></div>`).join('');
    const itemRows = d.items.sort((x, y) => x.it.name.localeCompare(y.it.name, 'pt')).map(({ id, it, ch }) => `<div class="upd-row"><img src="${p.img.item(id)}" alt="">
        <div><b>${esc(it.name)}</b><ul>${ch.filter((x) => !x.text).map((x) => `<li>${esc(x.label)}: ${arrow(x.a, x.b, x.better)}</li>`).join('')}</ul>
        ${ch.filter((x) => x.text).map((x) => textDiff(x.a, x.b)).join('')}</div></div>`).join('');
    const simpleRows = (list, img) => list.map(({ id, it }) => `<div class="upd-row"><img src="${img(id)}" alt=""><div><b>${esc(it.name)}</b><div class="muted small-note">${esc(textOf(it.plaintext || it.description).slice(0, 200))}</div></div></div>`).join('');
    const runeRows = d.runes.map(({ r, a, b, isNew, gone }) => `<div class="upd-row"><img src="${p.img.rune(r.icon)}" alt=""><div><b>${esc(r.name)}</b> <span class="muted">${esc(r.tree)}</span>
        ${isNew ? ' <span class="pill">nova</span>' : gone ? ' <span class="pill">removida</span>' : textDiff(a, b)}</div></div>`).join('');
    const sec = (title, n, html, empty) => `<div class="upd-sec"><details ${n ? 'open' : ''}><summary>${title} (${n})</summary>${n ? html : `<p class="muted">${empty}</p>`}</details></div>`;
    return `<div class="row spread"><h2>Patch ${esc(patchLabel(short(d.ver)))} <span class="muted">comparado com ${esc(patchLabel(short(d.prevVer)))}</span></h2>
        <div class="row"><a href="${patchNotesUrl(short(d.ver))}" target="_blank" rel="noopener">Notas oficiais da Riot ↗</a>
        <button class="small" data-abil-any>Comparar habilidades de um campeão…</button></div></div>
      <p class="muted">Dados do jogo: Data Dragon ${esc(d.ver)} × ${esc(d.prevVer)}. Mudanças de habilidades (dano, recarga, custo) ficam nos arquivos internos: use "comparar habilidades" para cada campeão. Ajustes feitos só no servidor (sem mudar os arquivos) não aparecem aqui; confira as notas oficiais.</p>
      ${d.notes.map((n) => `<div class="notice">${esc(n)}</div>`).join('')}
      ${d.newChamps.length ? `<div class="upd-sec"><b>Campeões novos:</b> ${d.newChamps.map((c) => `<span class="who"><img class="ico" src="${p.img.champ(c.image.full)}" alt=""> ${esc(c.name)}</span>`).join(' ')}</div>` : ''}
      ${sec('Campeões com atributos base alterados', d.champs.length, champRows, 'Nenhuma mudança nos atributos base.')}
      ${sec('Itens alterados', d.items.length, itemRows, 'Nenhum item alterado no Summoner\'s Rift.')}
      ${sec('Itens novos', d.newItems.length, simpleRows(d.newItems, p.img.item), 'Nenhum item novo.')}
      ${sec('Itens removidos', d.goneItems.length, simpleRows(d.goneItems, (id) => d.O.p.img.item(id)), 'Nenhum item removido.')}
      ${sec('Runas', d.runes.length, runeRows, 'Nenhuma runa mudou de texto.')}`;
  }

  bindBody(body, d) {
    const run = async (id) => {
      let out = $(`[data-abil-out="${CSS.escape(id)}"]`, body);
      if (!out) {
        // campeão sem mudança de atributos: mostra o resultado no topo
        out = $('#abil-free', body) || body.insertAdjacentElement('afterbegin', Object.assign(document.createElement('div'), { id: 'abil-free' }));
      }
      out.innerHTML = '<span class="spinner"></span> baixando os arquivos do jogo dos dois patches…';
      try { out.innerHTML = await this.abilityDiff(id, d); } catch (e) { out.innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
    };
    $$('[data-abil]', body).forEach((b) => b.addEventListener('click', () => run(b.dataset.abil)));
    $('[data-abil-any]', body)?.addEventListener('click', () => {
      const list = Object.values(d.N.champs).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
      openPicker({ title: 'Comparar habilidades de…', placeholder: 'Buscar campeão…', entries: list.map((c) => ({ id: c.id, name: c.name, img: d.N.p.img.champ(c.image.full) })), onPick: run });
    });
  }

  /** Compara valores internos, recargas e custos de cada habilidade entre os dois patches. */
  async abilityDiff(id, d) {
    if (!d.O.champs[id]) return '<p class="muted">Campeão novo neste patch: não há versão anterior.</p>';
    const [mN, mO] = await Promise.all([loadChampionModel(d.N.p, id), loadChampionModel(d.O.p, id)]);
    const rows = [];
    for (const slot of ['P', 'Q', 'W', 'E', 'R']) {
      const a = mO.slots[slot]; const b = mN.slots[slot];
      if (!a || !b) continue;
      const ch = [];
      const list = (s) => (s.cooldown || []).join(' / ');
      if (list(a) !== list(b)) ch.push(`Recarga: ${esc(list(a))} → <b>${esc(list(b))}</b>`);
      const cost = (s) => (s.cost || []).join(' / ');
      if (cost(a) !== cost(b)) ch.push(`Custo: ${esc(cost(a))} → <b>${esc(cost(b))}</b>`);
      const dvA = a.src?.dv || {}; const dvB = b.src?.dv || {};
      const max = slot === 'P' ? 1 : (b.maxRank ?? 5);
      const show = (v) => (Array.isArray(v) ? v.slice(1, max + 1).map((x) => fmt(Number(x), 3)).join(' / ') : fmt(Number(v), 3));
      for (const k of new Set([...Object.keys(dvA), ...Object.keys(dvB)])) {
        if (k.startsWith('{')) continue;
        const x = dvA[k] == null ? '—' : show(dvA[k]); const y = dvB[k] == null ? '—' : show(dvB[k]);
        if (x !== y) ch.push(`<span title="${esc(k)}">${esc(prettyName(k))}</span>: ${esc(x)} → <b>${esc(y)}</b>`);
      }
      const ta = textOf(a.dd?.tooltip || a.dd?.description); const tb = textOf(b.dd?.tooltip || b.dd?.description);
      if (ta && tb && ta !== tb) ch.push('texto da habilidade alterado');
      if (ch.length) rows.push(`<li><img class="ico sm" src="${b.icon}" alt=""> <b>${slot === 'P' ? 'Passiva' : slot} — ${esc(b.name)}</b><ul>${ch.map((c) => `<li>${c}</li>`).join('')}</ul></li>`);
    }
    return rows.length ? `<div class="small-note"><b>Habilidades de ${esc(mN.name)}:</b><ul>${rows.join('')}</ul></div>`
      : `<p class="muted">Habilidades de ${esc(mN.name)}: nenhum valor interno, recarga ou custo mudou.</p>`;
  }
}

function prettyName(k) { const t = prettyCalc(k); return t ? t.charAt(0).toUpperCase() + t.slice(1) : k; }
