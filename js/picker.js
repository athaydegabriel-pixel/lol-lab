// Janela de escolha com ícones e busca (campeões e itens).
import { esc } from './util.js';

/**
 * openPicker({ title, entries:[{id, name, img, sub, tags:[]}], filters:[{value,label}], onPick(id) })
 */
export function openPicker({ title, entries, filters = [], onPick, placeholder = 'Buscar…' }) {
  document.querySelector('.picker-overlay')?.remove();
  const ov = document.createElement('div');
  ov.className = 'picker-overlay';
  ov.innerHTML = `<div class="picker" role="dialog" aria-label="${esc(title)}">
    <div class="picker-head">
      <h3>${esc(title)}</h3>
      <input type="search" placeholder="${esc(placeholder)}" class="picker-search">
      ${filters.length ? `<select class="picker-filter"><option value="">Todos</option>${filters.map((f) => `<option value="${esc(f.value)}">${esc(f.label)}</option>`).join('')}</select>` : ''}
      <button class="small ghost picker-close" title="Fechar">✕</button>
    </div>
    <div class="picker-grid"></div>
  </div>`;
  document.body.appendChild(ov);
  const grid = ov.querySelector('.picker-grid');
  const search = ov.querySelector('.picker-search');
  const filter = ov.querySelector('.picker-filter');
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const draw = () => {
    const q = norm(search.value.trim());
    const f = filter?.value || '';
    const list = entries.filter((e) => (!q || norm(e.name).includes(q)) && (!f || (e.tags || []).includes(f)));
    grid.innerHTML = list.map((e) => `<button class="pick" data-id="${esc(e.id)}" title="${esc(e.name)}">
        <img loading="lazy" class="${esc(e.cls || '')}" src="${esc(e.img)}" alt=""><span>${esc(e.name)}</span>${e.sub ? `<small>${esc(e.sub)}</small>` : ''}</button>`).join('')
      || '<div class="empty">Nada encontrado.</div>';
  };
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (ev) => {
    if (ev.target === ov || ev.target.closest('.picker-close')) { close(); return; }
    const b = ev.target.closest('.pick');
    if (b) { close(); onPick(b.dataset.id); }
  });
  search.addEventListener('input', draw);
  search.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { const first = grid.querySelector('.pick'); if (first) { close(); onPick(first.dataset.id); } }
  });
  filter?.addEventListener('change', draw);
  draw();
  search.focus();
}
