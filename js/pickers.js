// Seletores grandes, no mesmo estilo das páginas Itens e Campeões: filtros por ícone e seções.
import { esc, fmt, stripTags } from './util.js';
import { STAT_ICON, CLASS_ICON, CLASS_PT, laneIcon } from './icons.js';
import { shopItemsOf, itemCategory, SHOP_SECTIONS, SHOP_STATS, itemClasses } from './ui-browse.js';

const LANE_IDS = [['top', 'Topo'], ['jungle', 'Selva'], ['mid', 'Meio'], ['bot', 'Atirador'], ['support', 'Suporte']];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Moldura comum: abre, fecha com Esc/clique fora e devolve os elementos. */
function overlay(title, bodyHTML, cls) {
  document.querySelector('.picker-overlay')?.remove();
  const ov = document.createElement('div');
  ov.className = 'picker-overlay';
  ov.innerHTML = `<div class="picker big ${cls}" role="dialog" aria-label="${esc(title)}">
    <div class="picker-head"><h3>${esc(title)}</h3><input type="search" placeholder="Buscar…" class="picker-search">
      <button class="small ghost picker-close" title="Fechar">✕</button></div>${bodyHTML}</div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (ev) => { if (ev.target === ov || ev.target.closest('.picker-close')) close(); });
  return { ov, close, search: ov.querySelector('.picker-search') };
}

/** Itens: atributos à esquerda (como a loja), classes no topo, seções lendário/épico/básico… */
export function openItemShop({ title, env, onPick, current }) {
  const items = shopItemsOf(env);
  const st = { stats: new Set(), cls: '', q: '' };
  const { ov, close, search } = overlay(title, `<div class="ps-body">
      <aside class="shop-stats">${SHOP_STATS.map((s) => `<button class="stat-btn" data-stat="${s.id}" title="${esc(s.label)}"><img src="${s.img || STAT_ICON[s.id]}" alt=""></button>`).join('')}</aside>
      <div class="ps-main"><div class="class-row">${Object.keys(CLASS_ICON).map((c) => `<button class="class-btn" data-cls="${c}" title="Recomendado para ${CLASS_PT[c]} (estimado pelos atributos)"><img src="${CLASS_ICON[c]}" alt=""></button>`).join('')}
        ${current ? '<button class="small ghost" data-none title="Esvaziar este espaço">esvaziar</button>' : ''}</div>
        <div class="ps-list"></div><div class="ps-info muted">Passe o mouse num item para ver o resumo.</div></div></div>`, 'shop-picker');
  const list = ov.querySelector('.ps-list'); const info = ov.querySelector('.ps-info');
  const draw = () => {
    const q = norm(st.q);
    const ok = ([, it]) => (!q || norm(it.name).includes(q) || norm(it.colloq).includes(q) || norm(it.plaintext).includes(q))
      && [...st.stats].every((sid) => SHOP_STATS.find((x) => x.id === sid).tags.some((t) => (it.tags || []).includes(t)))
      && (!st.cls || itemClasses(it).has(st.cls));
    const by = {};
    for (const e of Object.entries(items).sort((a, b) => a[1].gold.total - b[1].gold.total)) if (ok(e)) (by[itemCategory(e[1], items)] ||= []).push(e);
    list.innerHTML = SHOP_SECTIONS.filter(([id]) => by[id]?.length).map(([id, label]) => `<div class="ps-sec"><h4>${label}</h4><div class="ps-grid">${by[id].map(([iid, it]) => `<button class="shop-it ${String(current) === iid ? 'on' : ''}" data-id="${iid}" title="${esc(it.name)} — ${fmt(it.gold.total)} de ouro"><img src="${env.patch.img.item(iid)}" alt=""><span class="gold">${fmt(it.gold.total)}</span></button>`).join('')}</div></div>`).join('')
      || '<div class="empty">Nenhum item com esses filtros.</div>';
  };
  ov.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-id]'); if (b) { close(); onPick(b.dataset.id); return; }
    if (ev.target.closest('[data-none]')) { close(); onPick(''); return; }
    const sb = ev.target.closest('[data-stat]');
    if (sb) { const id = sb.dataset.stat; if (st.stats.has(id)) st.stats.delete(id); else st.stats.add(id); sb.classList.toggle('on'); draw(); }
    const cb = ev.target.closest('[data-cls]');
    if (cb) { st.cls = st.cls === cb.dataset.cls ? '' : cb.dataset.cls; ov.querySelectorAll('[data-cls]').forEach((x) => x.classList.toggle('on', x.dataset.cls === st.cls)); draw(); }
  });
  ov.addEventListener('mouseover', (ev) => {
    const b = ev.target.closest('[data-id]'); if (!b) return;
    const it = items[b.dataset.id];
    info.innerHTML = `<b>${esc(it.name)}</b> · ${fmt(it.gold.total)} de ouro<br>${esc(stripTags(it.description || '').replace(/\s+/g, ' ').slice(0, 260))}`;
  });
  search.addEventListener('input', () => { st.q = search.value; draw(); });
  search.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { const f = list.querySelector('[data-id]'); if (f) { close(); onPick(f.dataset.id); } } });
  draw(); search.focus();
}

/** Campeões: classes e rotas recomendadas como filtros; a rota no Counter continua livre. */
export function openChampPicker({ title, env, onPick, current, lane }) {
  const lanes = env.lanes || {};
  const st = { cls: '', lane: lane || '', q: '' };
  const { ov, close, search } = overlay(title, `<div class="ps-main">
      <div class="class-row">${Object.keys(CLASS_ICON).map((c) => `<button class="class-btn" data-cls="${c}" title="${CLASS_PT[c]}"><img src="${CLASS_ICON[c]}" alt=""></button>`).join('')}
        <span class="sep-v"></span>${LANE_IDS.map(([id, l]) => `<button class="class-btn lane ${st.lane === id ? 'on' : ''}" data-lane="${id}" title="Rota recomendada: ${l}"><img src="${laneIcon(id)}" alt=""></button>`).join('')}</div>
      <div class="ps-grid champs"></div>
      <div class="muted small-note">Rotas recomendadas: posições mais comuns de cada campeão (fonte: Meraki Analytics / wiki). O filtro só ajuda a achar o campeão; a rota do teste continua livre.</div></div>`, 'champ-picker');
  const grid = ov.querySelector('.ps-grid');
  const draw = () => {
    const q = norm(st.q);
    const list = Object.values(env.champList).sort((a, b) => a.name.localeCompare(b.name, 'pt'))
      .filter((c) => (!q || norm(c.name).includes(q)) && (!st.cls || c.tags.includes(st.cls)) && (!st.lane || (lanes[c.id] || []).includes(st.lane)));
    grid.innerHTML = list.map((c) => `<button class="cs-champ ${c.id === current ? 'on' : ''}" data-id="${c.id}" title="${esc(c.name)}">
        <img src="${env.patch.img.champ(c.image.full)}" alt=""><span>${esc(c.name)}</span>
        <span class="cs-lanes">${(lanes[c.id] || []).map((l) => `<img src="${laneIcon(l)}" alt="">`).join('')}</span></button>`).join('') || '<div class="empty">Nenhum campeão com esses filtros.</div>';
  };
  ov.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-id]'); if (b) { close(); onPick(b.dataset.id); return; }
    const cb = ev.target.closest('[data-cls]');
    if (cb) { st.cls = st.cls === cb.dataset.cls ? '' : cb.dataset.cls; ov.querySelectorAll('[data-cls]').forEach((x) => x.classList.toggle('on', x.dataset.cls === st.cls)); draw(); }
    const lb = ev.target.closest('[data-lane]');
    if (lb) { st.lane = st.lane === lb.dataset.lane ? '' : lb.dataset.lane; ov.querySelectorAll('[data-lane]').forEach((x) => x.classList.toggle('on', x.dataset.lane === st.lane)); draw(); }
  });
  search.addEventListener('input', () => { st.q = search.value; draw(); });
  search.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { const f = grid.querySelector('[data-id]'); if (f) { close(); onPick(f.dataset.id); } } });
  draw(); search.focus();
}
