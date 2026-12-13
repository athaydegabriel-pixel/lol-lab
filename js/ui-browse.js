// Enciclopédia: campeões (com valores por rank e dados internos), itens e runas do patch escolhido.
import { abilityFactsHTML, attackFactsHTML, resourcePT } from './info.js';
const AA_MELEE_ICON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/gameplay/meleeactive.png';
const AA_RANGED_ICON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/gameplay/rangedactive.png';
import { $, $$, esc, fmt, pct, gameText, DAMAGE_TYPES, ROLE_PT, ITEM_TAG_PT, tPT } from './util.js';
import { SLOTS, renderTooltip, prettyCalc } from './champion.js';
import { evalCalc, dataValues, growth, STAT_LABELS } from './calc.js';
import { prepareSide } from './engine.js';
import { openPicker } from './picker.js';
import { STAT_ICON, DMG_ICON, ONHIT_ICON, CLASS_ICON, CLASS_PT, runeBackground, ico, laneIcon } from './icons.js';
const LANES_PT = [['top', 'Topo'], ['jungle', 'Selva'], ['mid', 'Meio'], ['bot', 'Atirador'], ['support', 'Suporte']];
import { stripTags } from './util.js';

const SORT_ICON = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0b1016"/><path d="M10 7v18M6 21l4 4 4-4M22 25V7M18 11l4-4 4 4" stroke="#c8aa6e" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>');
const SHARD_FILE = {
  5008: 'StatModsAdaptiveForceIcon', 5005: 'StatModsAttackSpeedIcon', 5007: 'StatModsCDRScalingIcon', 5010: 'StatModsMovementSpeedIcon',
  5001: 'StatModsHealthPlusIcon', 5011: 'StatModsHealthScalingIcon', 5013: 'StatModsTenacityIcon', 5002: 'StatModsArmorIcon', 5003: 'StatModsMagicResIcon',
};

/** Nome interno traduzido, com o original do jogo no "title" (passar o mouse). */
const ptName = (n) => {
  const t = prettyCalc(String(n));
  const nice = t && t !== n ? t.charAt(0).toUpperCase() + t.slice(1) : n;
  return `<span class="int-name" title="${esc(n)}">${esc(nice)}</span>`;
};
import { itemStats, perkSource, perkRecord, SHARD_NAMES } from './gear.js';

const typeBadge = (t) => (DMG_ICON[t] ? ico(DMG_ICON[t], `Dano ${(DAMAGE_TYPES[t]?.label || t).toLowerCase()}`, 'gi dmg') : `<span class="dt">${esc(t)}</span>`);

/* ================================ CAMPEÕES ================================ */
const CHAMP_SORTS = [
  { id: 'name', label: 'Nome (A–Z)', fn: (a, b) => a.name.localeCompare(b.name, 'pt') },
  { id: 'name-desc', label: 'Nome (Z–A)', fn: (a, b) => b.name.localeCompare(a.name, 'pt') },
  { id: 'diff', label: 'Dificuldade', fn: (a, b) => (a.info?.difficulty ?? 0) - (b.info?.difficulty ?? 0) || a.name.localeCompare(b.name, 'pt') },
  { id: 'range', label: 'Alcance de ataque', fn: (a, b) => b.stats.attackrange - a.stats.attackrange || a.name.localeCompare(b.name, 'pt') },
  { id: 'hp', label: 'Vida no nível 1', fn: (a, b) => b.stats.hp - a.stats.hp || a.name.localeCompare(b.name, 'pt') },
];
export class ChampionsView {
  constructor(root, app) { this.root = root; this.app = app; this.filter = ''; this.role = ''; this.sort = 'name'; this.selected = null; }

  render() {
    const env = this.app.env;
    if (!this.selected) this.selected = this.app.state?.A?.champ || null;
    this.root.innerHTML = `<div class="browse">
      <aside class="browse-side card">
        <div class="side-tools">
          <input type="search" placeholder="Buscar campeão…" value="${esc(this.filter)}" data-f>
          <button class="sort-btn" data-sort title="Ordenar por: ${esc(CHAMP_SORTS.find((s) => s.id === this.sort).label)}">⇅</button>
        </div>
        <div class="class-row">${Object.keys(CLASS_ICON).map((c) => `<button class="class-btn ${this.role === c ? 'on' : ''}" data-role="${c}" title="${CLASS_PT[c]}"><img src="${CLASS_ICON[c]}" alt="${CLASS_PT[c]}"></button>`).join('')}</div>
        <div class="class-row">${LANES_PT.map(([id, l]) => `<button class="class-btn lane ${this.lane === id ? 'on' : ''}" data-lane-f="${id}" title="Rota recomendada: ${l}"><img src="${laneIcon(id)}" alt="${l}"></button>`).join('')}</div>
        <div class="champ-grid" data-grid></div>
        <div class="muted small-note" data-count></div>
      </aside>
      <section class="browse-main" id="champ-detail">${this.selected ? '<div class="empty"><span class="spinner"></span></div>' : '<div class="empty">Escolha um campeão à esquerda.</div>'}</section>
    </div>`;
    const grid = $('[data-grid]', this.root);
    const draw = () => {
      const list = Object.values(env.champList).sort(CHAMP_SORTS.find((s) => s.id === this.sort).fn);
      const q = this.filter.toLowerCase();
      const lanes = env.lanes || {};
      const shown = list.filter((c) => (!q || c.name.toLowerCase().includes(q)) && (!this.role || c.tags.includes(this.role)) && (!this.lane || (lanes[c.id] || []).includes(this.lane)));
      grid.innerHTML = shown.map((c) => `<button class="cs-champ ${c.id === this.selected ? 'on' : ''}" data-id="${esc(c.id)}" title="${esc(c.name)} — ${esc(c.title)}">
        <img loading="lazy" src="${env.patch.img.champ(c.image.full)}" alt=""><span>${esc(c.name)}</span>
        <span class="cs-lanes">${(lanes[c.id] || []).map((l) => `<img src="${laneIcon(l)}" alt="">`).join('')}</span></button>`).join('') || '<div class="empty">Nenhum campeão.</div>';
      $('[data-count]', this.root).textContent = `${shown.length} de ${list.length} campeões · patch ${env.patch.ver}`;
      $$('.cs-champ', grid).forEach((el) => el.addEventListener('click', () => {
        this.selected = el.dataset.id;
        $$('.cs-champ', grid).forEach((b) => b.classList.toggle('on', b === el));
        this.showDetail();
      }));
    };
    draw();
    $('[data-f]', this.root).addEventListener('input', (e) => { this.filter = e.target.value; draw(); });
    $$('[data-lane-f]', this.root).forEach((b) => b.addEventListener('click', () => {
      this.lane = this.lane === b.dataset.laneF ? '' : b.dataset.laneF;
      $$('[data-lane-f]', this.root).forEach((x) => x.classList.toggle('on', x.dataset.laneF === this.lane));
      draw();
    }));
    $$('[data-role]', this.root).forEach((b) => b.addEventListener('click', () => {
      this.role = this.role === b.dataset.role ? '' : b.dataset.role;
      $$('[data-role]', this.root).forEach((x) => x.classList.toggle('on', x.dataset.role === this.role));
      draw();
    }));
    $('[data-sort]', this.root).addEventListener('click', () => openPicker({
      title: 'Ordenar campeões por', entries: CHAMP_SORTS.map((s) => ({ id: s.id, name: s.label, img: SORT_ICON })),
      onPick: (id) => { this.sort = id; this.render(); },
    }));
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
      ${statLine('Regen. de Vida (5s)', s.hpregen, s.hpregenperlevel)}${s.mpregen ? statLine(`Regen. de ${resourcePT(model.dd.partype)} (5s)`, s.mpregen, s.mpregenperlevel) : ''}
      <tr><td>Velocidade de Ataque</td><td>${fmt(s.attackspeed, 3)}</td><td>+${fmt(s.attackspeedperlevel, 2)}%</td><td>${fmt((model.asRatio ?? s.attackspeed) * growth(0, s.attackspeedperlevel / 100, 18) + s.attackspeed, 3)}</td></tr>
      <tr><td>Velocidade de Movimento</td><td>${s.movespeed}</td><td></td><td>${s.movespeed}</td></tr>
      <tr><td>Alcance do ataque</td><td>${s.attackrange}</td><td></td><td>${s.attackrange}</td></tr>
    </table>
    <h4 style="margin-top:.6rem"><img class="gi" src="${model.isRanged ? AA_RANGED_ICON : AA_MELEE_ICON}" alt=""> Ataque básico</h4>
    ${attackFactsHTML(model)}`;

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
        ${abilityFactsHTML(sl, model)}
        ${valueRows ? `<h4 style="margin-top:.5rem">Dano base por rank (sem escalonamentos)</h4>
          <div class="scroll"><table class="result"><tr><th>Componente</th>${rankCols.map((r) => `<th class="num">${slot === 'P' ? 'base' : 'rank ' + r}</th>`).join('')}</tr>${valueRows}</table></div>` : ''}
        ${sl.rec ? `<details style="margin-top:.4rem"><summary>Valores internos do jogo (o que não aparece no texto oficial)</summary>
          ${dvRows ? `<div class="scroll"><table class="result"><tr><th>Valor</th>${(slot === 'P' ? [1] : rankCols).map((r) => `<th class="num">${slot === 'P' ? '' : 'rank ' + r}</th>`).join('')}</tr>${dvRows}</table></div>` : '<p class="muted">Sem valores nomeados.</p>'}
          <p class="muted">Fórmulas: ${calcNames.map(ptName).join(', ') || 'nenhuma'}</p>
          <p class="muted small-note">Passe o mouse num nome para ver o original do jogo.</p>
        </details>` : '<p class="muted">Sem dados do CommunityDragon para esta habilidade neste patch.</p>'}
      </div></div>`;
    }).join('');

    box.innerHTML = `<div class="card">
      <div class="row"><img src="${env.patch.img.champ(model.dd.image.full)}" style="width:72px;height:72px;border-radius:8px" alt="">
        <div><h2>${esc(model.name)}</h2><div class="muted">${esc(model.title)} · ${model.dd.tags.map((t) => `${CLASS_ICON[t] ? `<img class="gi" src="${CLASS_ICON[t]}" alt="">` : ''} ${tPT(ROLE_PT, t)}`).join(', ')} · ${model.isRanged ? 'longo alcance' : 'corpo a corpo'}${(env.lanes?.[model.id] || []).length ? ` · rotas: ${env.lanes[model.id].map((l) => `<img class="gi" src="${laneIcon(l)}" alt="" title="${LANES_PT.find((x) => x[0] === l)?.[1]}"> ${LANES_PT.find((x) => x[0] === l)?.[1]}`).join(', ')}` : ''} · recurso: ${esc(resourcePT(model.dd.partype))}</div>
        <button class="small" data-to-panel="A">Usar como meu campeão</button> <button class="small" data-to-panel="B">Usar como inimigo</button></div></div>
      <hr class="sep">
      <div class="champ-info"><div>${stats}</div><div><p class="muted">${esc(model.dd.lore || model.dd.blurb || '')}</p>
        <p class="muted">Os textos abaixo mostram os valores no nível 18 com todas as habilidades no máximo, sem itens. "*" = valor com partes estimadas.</p></div></div>
      ${slots}
    </div>`;
    $$('[data-to-panel]', box).forEach((el) => el.addEventListener('click', () => this.app.setChampion(el.dataset.toPanel, model.id)));
  }
}

function zeroStats() {
  return { ap: 0, ad: 0, armor: 0, mr: 0, as: 0, ms: 0, hp: 0, maxHp: 0, currentHp: 0, mana: 0, critChance: 0, critDamage: 0, haste: 0, lethality: 0 };
}

/* ================================ ITENS (estilo loja) ================================ */
// Filtros de atributo da loja: ícone oficial + etiquetas do Data Dragon que contam.
const SHOP_STATS = [
  { id: 'ad', label: 'Dano de Ataque', tags: ['Damage'] },
  { id: 'as', label: 'Velocidade de Ataque', tags: ['AttackSpeed'] },
  { id: 'critChance', label: 'Acerto Crítico', tags: ['CriticalStrike'] },
  { id: 'lethality', label: 'Letalidade e Penetração de Armadura', tags: ['ArmorPenetration'] },
  { id: 'lifesteal', label: 'Roubo de Vida', tags: ['LifeSteal'] },
  { id: 'onhit', label: 'Efeitos ao Contato', tags: ['OnHit'], img: ONHIT_ICON },
  { id: 'ap', label: 'Poder de Habilidade', tags: ['SpellDamage'] },
  { id: 'mana', label: 'Mana e Regeneração de Mana', tags: ['Mana', 'ManaRegen'] },
  { id: 'magicPen', label: 'Penetração Mágica', tags: ['MagicPenetration'] },
  { id: 'haste', label: 'Aceleração de Habilidade', tags: ['AbilityHaste', 'CooldownReduction'] },
  { id: 'hp', label: 'Vida', tags: ['Health'] },
  { id: 'hpRegen', label: 'Regeneração de Vida', tags: ['HealthRegen'] },
  { id: 'armor', label: 'Armadura', tags: ['Armor'] },
  { id: 'mr', label: 'Resistência Mágica', tags: ['SpellBlock'] },
  { id: 'ms', label: 'Velocidade de Movimento', tags: ['NonbootsMovement', 'Boots'] },
  { id: 'omnivamp', label: 'Vampirismo', tags: ['SpellVamp'] },
  { id: 'tenacity', label: 'Tenacidade', tags: ['Tenacity'] },
];
/** Classe recomendada (estimada a partir das etiquetas do item, como os filtros de classe da loja). */
function itemClasses(it) {
  const t = new Set(it.tags || []);
  const out = new Set();
  const dmg = t.has('Damage'); const ap = t.has('SpellDamage');
  const def = t.has('Health') || t.has('Armor') || t.has('SpellBlock');
  if (t.has('CriticalStrike') || (t.has('AttackSpeed') && dmg)) out.add('Marksman');
  if (t.has('ArmorPenetration') || (dmg && t.has('Stealth'))) out.add('Assassin');
  if (dmg && (def || t.has('AbilityHaste')) && !t.has('CriticalStrike')) out.add('Fighter');
  if (ap || t.has('MagicPenetration')) out.add('Mage');
  if (def && !dmg && !ap) out.add('Tank');
  if (t.has('GoldPer') || t.has('Aura') || (t.has('ManaRegen') && !dmg) || /heal|shield|aliad/i.test(stripTags(it.description || '')) && !dmg && (ap || t.has('ManaRegen'))) out.add('Support');
  return out;
}
const ITEM_SORTS = [
  { id: 'price', label: 'Preço (menor primeiro)', fn: (a, b) => a[1].gold.total - b[1].gold.total || a[1].name.localeCompare(b[1].name, 'pt') },
  { id: 'price-desc', label: 'Preço (maior primeiro)', fn: (a, b) => b[1].gold.total - a[1].gold.total || a[1].name.localeCompare(b[1].name, 'pt') },
  { id: 'name', label: 'Nome (A–Z)', fn: (a, b) => a[1].name.localeCompare(b[1].name, 'pt') },
];

/** Itens da loja do Summoner's Rift, incluindo botas, sentinelas e consumíveis. */
export function shopItemsOf(env) {
  const out = {};
  for (const [id, it] of Object.entries(env.rawItems || env.allItems)) {
    if (!it.maps?.['11'] || !it.gold?.purchasable || it.requiredChampion || it.requiredAlly || Number(id) >= 100000 || it.inStore === false) continue;
    out[id] = it;
  }
  return out;
}
/** Categoria da loja: lendário, épico, básico, inicial, botas, outros. */
export function itemCategory(it, items) {
  const tags = it.tags || [];
  if (tags.includes('Boots')) return 'boots';
  if (tags.includes('Consumable') || tags.includes('Trinket') || (tags.includes('Vision') && it.gold.total <= 100)) return 'other';
  const hasFrom = (it.from || []).some((x) => items[x]); const hasInto = (it.into || []).some((x) => items[x]);
  if (!hasFrom && !hasInto && it.gold.total <= 500) return 'starter';
  if (/<rarityMythic>/i.test(it.description || '') && !hasInto) return 'mythic';
  if (!hasFrom) return 'basic';
  if (hasInto) return 'epic';
  return 'legendary';
}
export const SHOP_SECTIONS = [
  ['mythic', 'Míticos'], ['legendary', 'Lendários'], ['epic', 'Épicos'], ['basic', 'Básicos'], ['starter', 'Iniciais'], ['boots', 'Botas'], ['other', 'Sentinelas, consumíveis e outros'],
];
export { SHOP_STATS, itemClasses };

export class ItemsView {
  constructor(root, app) { this.root = root; this.app = app; this.filter = ''; this.stats = new Set(); this.cls = ''; this.sort = 'price'; this.open = null; }

  shopItems() { return shopItemsOf(this.app.env); }
  category(id, it, items) { return itemCategory(it, items); }

  render() {
    const env = this.app.env;
    const items = this.shopItems();
    const sortFn = ITEM_SORTS.find((s) => s.id === this.sort).fn;
    const q = this.filter.toLowerCase();
    const all = Object.entries(items).sort(sortFn);
    const ok = ([, it]) => (!q || it.name.toLowerCase().includes(q) || (it.plaintext || '').toLowerCase().includes(q) || (it.colloq || '').toLowerCase().includes(q))
      && [...this.stats].every((sid) => SHOP_STATS.find((x) => x.id === sid).tags.some((t) => (it.tags || []).includes(t)))
      && (!this.cls || itemClasses(it).has(this.cls));
    const shown = all.filter(ok);
    const SECTIONS = SHOP_SECTIONS;
    const byCat = {}; for (const e of shown) (byCat[this.category(e[0], e[1], items)] ||= []).push(e);
    const cell = ([id, it]) => `<button class="shop-it ${this.open === id ? 'on' : ''}" data-it="${esc(id)}" title="${esc(it.name)} — ${fmt(it.gold.total)} de ouro">
        <img src="${env.patch.img.item(id)}" alt=""><span class="gold">${fmt(it.gold.total)}</span></button>`;
    this.root.innerHTML = `<div class="shop">
      <aside class="shop-stats card">${SHOP_STATS.map((s) => `<button class="stat-btn ${this.stats.has(s.id) ? 'on' : ''}" data-stat="${s.id}" title="${esc(s.label)}"><img src="${s.img || STAT_ICON[s.id]}" alt="${esc(s.label)}"></button>`).join('')}
        ${this.stats.size ? '<button class="small ghost" data-stat-clear title="Limpar filtros de atributo">×</button>' : ''}</aside>
      <section class="shop-main card">
        <div class="side-tools">
          <input type="search" placeholder="Buscar item…" value="${esc(this.filter)}" data-f>
          <button class="sort-btn" data-sort title="Ordenar por: ${esc(ITEM_SORTS.find((s) => s.id === this.sort).label)}">⇅</button>
        </div>
        <div class="class-row">${Object.keys(CLASS_ICON).map((c) => `<button class="class-btn ${this.cls === c ? 'on' : ''}" data-cls="${c}" title="Recomendado para ${CLASS_PT[c]} (estimado pelos atributos do item)"><img src="${CLASS_ICON[c]}" alt="${CLASS_PT[c]}"></button>`).join('')}</div>
        <div class="muted small-note">${shown.length} itens · Summoner's Rift · patch ${esc(env.patch.ver)}${env.itemsBinReady ? '' : ' · <span class="spinner"></span> carregando dados internos…'}</div>
        ${SECTIONS.filter(([k]) => byCat[k]?.length).map(([k, label]) => `<div class="shop-sec"><div class="shop-sec-title">${label}</div><div class="shop-grid">${byCat[k].map(cell).join('')}</div></div>`).join('') || '<div class="empty">Nenhum item com esses filtros.</div>'}
      </section>
      <aside class="shop-detail card" id="item-detail">${this.open && items[this.open] ? this.detailHTML(this.open, items[this.open], items) : '<div class="empty">Clique num item para ver atributos, receita e em que ele se transforma.</div>'}</aside>
    </div>`;
    const f = $('[data-f]', this.root);
    f.addEventListener('input', (e) => { this.filter = e.target.value; const pos = e.target.selectionStart; this.render(); const el = $('[data-f]', this.root); el.focus(); el.setSelectionRange(pos, pos); });
    $$('[data-stat]', this.root).forEach((b) => b.addEventListener('click', () => { const s = b.dataset.stat; this.stats.has(s) ? this.stats.delete(s) : this.stats.add(s); this.render(); }));
    $('[data-stat-clear]', this.root)?.addEventListener('click', () => { this.stats.clear(); this.render(); });
    $$('[data-cls]', this.root).forEach((b) => b.addEventListener('click', () => { this.cls = this.cls === b.dataset.cls ? '' : b.dataset.cls; this.render(); }));
    $('[data-sort]', this.root).addEventListener('click', () => openPicker({
      title: 'Ordenar itens por', entries: ITEM_SORTS.map((s) => ({ id: s.id, name: s.label, img: SORT_ICON })), onPick: (id) => { this.sort = id; this.render(); },
    }));
    const bindOpen = (scope) => $$('[data-it]', scope).forEach((b) => b.addEventListener('click', () => {
      this.open = b.dataset.it;
      $$('.shop-it', this.root).forEach((x) => x.classList.toggle('on', x.dataset.it === this.open));
      const box = $('#item-detail', this.root);
      box.innerHTML = this.detailHTML(this.open, items[this.open], items);
      bindOpen(box);
    }));
    bindOpen(this.root);
  }

  /** Painel da direita: item, receita (ingredientes) e itens em que se transforma. */
  detailHTML(id, it, items) {
    const env = this.app.env;
    const recipe = (rid, depth = 0) => {
      const r = items[rid] || env.rawItems?.[rid]; if (!r) return '';
      const kids = (r.from || []).map((x) => recipe(x, depth + 1)).join('');
      return `<div class="rc-node"><button class="rc-it" data-it="${esc(rid)}" title="${esc(r.name)} — ${fmt(r.gold.total)} de ouro"><img src="${env.patch.img.item(rid)}" alt=""><span class="gold">${fmt(r.gold.total)}</span></button>${kids ? `<div class="rc-kids">${kids}</div>` : ''}</div>`;
    };
    const into = (it.into || []).filter((x) => items[x]);
    return `${this.itemHTML(id, it)}
      ${(it.from || []).length ? `<div class="shop-sec-title">Receita</div><div class="recipe">${recipe(id)}</div><div class="muted small-note">Custo da combinação: ${fmt(it.gold.base)} de ouro</div>` : ''}
      ${into.length ? `<div class="shop-sec-title">Constrói em</div><div class="shop-grid">${into.map((x) => `<button class="shop-it" data-it="${esc(x)}" title="${esc(items[x].name)}"><img src="${env.patch.img.item(x)}" alt=""><span class="gold">${fmt(items[x].gold.total)}</span></button>`).join('')}</div>` : ''}`;
  }

  itemHTML(id, it) {
    const env = this.app.env;
    const st = itemStats(it);
    const statList = Object.entries(st).map(([k, v]) => {
      const pctKeys = ['asPct', 'critChance', 'critDamage', 'armorPenPct', 'magicPenPct', 'msPct', 'lifesteal', 'omnivamp', 'tenacity'];
      const key = { asPct: 'as', msPct: 'ms', msFlat: 'ms' }[k] || k;
      const label = { asPct: 'Velocidade de Ataque', msPct: 'Velocidade de Movimento', msFlat: 'Velocidade de Movimento' }[k] || STAT_LABELS[k] || k;
      return `<div class="it-stat">${STAT_ICON[key] ? ico(STAT_ICON[key], label) : ''} <b>${pctKeys.includes(k) ? pct(v, 0) : fmt(v, 1)}</b> ${esc(label)}</div>`;
    }).join('');
    const reg = env.registry.items[id];
    const rec = env.itemsBin?.[`Items/${id}`];
    const dv = rec ? dataValues(rec) : null;
    const calcs = rec?.mItemCalculations ? Object.keys(rec.mItemCalculations).filter((n) => !n.startsWith('{')) : [];
    return `<div class="it-head"><img src="${env.patch.img.item(id)}" alt=""><div><b class="tip-title">${esc(it.name)}</b><div class="gold-line">${fmt(it.gold.total)} de ouro <span class="muted">· venda ${fmt(it.gold.sell)}</span></div></div></div>
      <div class="it-stats">${statList}</div>
      <div class="game-text" style="margin-top:.4rem">${gameText((it.description || '').replace(/<stats>[\s\S]*?<\/stats>/i, ''))}</div>
      ${reg ? `<div style="margin-top:.3rem">${(reg.procs || []).map((p) => `<span class="pill">no Counter: ${esc(p.label)} ${typeBadge(p.type)}</span>`).join(' ')}${(reg.buffs || []).map((b) => `<span class="pill">estado: ${esc(b.label)}</span>`).join(' ')}</div>` : ''}
      ${dv && Object.keys(dv).length ? `<details style="margin-top:.3rem"><summary>Dados internos</summary>
        <dl class="kv">${Object.entries(dv).map(([k, v]) => `<dt>${ptName(k)}</dt><dd>${Array.isArray(v) ? v.map((x) => fmt(x, 3)).join(' / ') : fmt(v, 3)}</dd>`).join('')}</dl>
        ${calcs.length ? `<p class="muted">Fórmulas: ${calcs.map(ptName).join(', ')}</p>` : ''}</details>` : ''}`;
  }
}

/* ================================ RUNAS (estilo página de runas) ================================ */
const TREE_COLOR = { 8000: '#c8aa6e', 8100: '#d44242', 8200: '#9faafc', 8300: '#49aab9', 8400: '#a1d586' };
export class RunesView {
  constructor(root, app) { this.root = root; this.app = app; this.tree = null; this.keystone = {}; this.sel = null; }

  render() {
    const env = this.app.env;
    const trees = env.trees;
    const tree = trees.find((t) => t.id === this.tree) || trees[0];
    this.tree = tree.id;
    const ks = this.keystone[tree.id] || tree.slots[0].runes[0].id;
    const sel = this.sel && tree.slots.some((s) => s.runes.some((r) => r.id === this.sel)) ? this.sel : ks;
    const selRune = tree.slots.flatMap((s) => s.runes).find((r) => r.id === sel);
    const bg = runeBackground(tree.id, ks);
    const runeBtn = (r, i) => `<button class="rp-rune ${i === 0 ? 'ks' : ''} ${r.id === sel ? 'on' : ''} ${i === 0 && r.id === ks ? 'chosen' : ''}" data-rune="${r.id}" data-row="${i}" title="${esc(r.name)}"><img src="${env.patch.img.rune(r.icon)}" alt=""></button>`;
    const shards = env.shardRows.map((row) => `<div class="rp-row shards">${row.perks.map((id) => {
      const src = perkSource(env.perksBin, id);
      const vals = src ? Object.entries(src.dv).filter(([k]) => !k.startsWith('{')).map(([k, v]) => `${prettyCalc(k)} ${fmt(Number(v), 2)}`).join(', ') : '';
      return `<span class="rp-shard" title="${esc(`${SHARD_NAMES[id] || id}${vals ? ` (${vals})` : ''}`)}"><img src="https://ddragon.leagueoflegends.com/cdn/img/perk-images/StatMods/${SHARD_FILE[id] || 'StatModsAdaptiveForceIcon'}.png" alt=""></span>`;
    }).join('')}</div>`).join('');
    this.root.innerHTML = `
      ${env.perksBin ? '' : '<p class="notice">Este patch não tem os dados internos das runas no CommunityDragon. Só os textos oficiais estão disponíveis.</p>'}
      <div class="rune-screen" style="--tc:${TREE_COLOR[tree.id] || '#c8aa6e'};${bg ? `background-image:linear-gradient(90deg, rgba(1,10,19,.92) 0%, rgba(1,10,19,.55) 45%, rgba(1,10,19,.25) 100%), url('${bg}')` : ''}">
        <div class="rp-trees">${trees.map((t) => `<button class="rp-tree ${t.id === tree.id ? 'on' : ''}" data-tree="${t.id}" title="${esc(t.name)}" style="--tc:${TREE_COLOR[t.id] || '#c8aa6e'}"><img src="${env.patch.img.rune(t.icon)}" alt=""></button>`).join('')}</div>
        <div class="rp-body">
          <div class="rp-col">
            <div class="rp-title"><img src="${env.patch.img.rune(tree.icon)}" alt=""><div><b>${esc(tree.name)}</b><div class="muted small-note">Clique numa runa para ver os detalhes; a runa-chave escolhida muda o fundo, como no cliente.</div></div></div>
            ${tree.slots.map((sl, i) => `<div class="rp-row ${i === 0 ? 'ks-row' : ''}">${sl.runes.map((r) => runeBtn(r, i)).join('')}</div>`).join('')}
            <div class="rp-sub">Fragmentos de atributo</div>${shards}
          </div>
          <div class="rp-detail">${selRune ? this.runeDetail(selRune) : ''}</div>
        </div>
      </div>`;
    $$('[data-tree]', this.root).forEach((b) => b.addEventListener('click', () => { this.tree = Number(b.dataset.tree); this.sel = null; this.render(); }));
    $$('[data-rune]', this.root).forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.rune);
      if (b.dataset.row === '0') this.keystone[this.tree] = id;
      this.sel = id; this.render();
    }));
  }

  runeDetail(r) {
    const env = this.app.env;
    const src = perkSource(env.perksBin, r.id);
    const reg = env.registry.runes[r.id];
    return `<div class="rp-det-head"><img src="${env.patch.img.rune(r.icon)}" alt=""><b class="tip-title">${esc(r.name)}</b></div>
      <div class="game-text">${gameText(r.longDesc || r.shortDesc)}</div>
      ${reg?.procs ? `<div style="margin-top:.4rem">${reg.procs.map((p) => `<span class="pill">no Counter: ${esc(p.label)} ${typeBadge(p.type)}</span>`).join(' ')}</div>` : ''}
      ${reg?.amp ? '<span class="pill">amplificador de dano no Counter</span>' : ''}${reg?.stats ? '<span class="pill">atributos no Counter</span>' : ''}
      ${src && Object.keys(src.dv).length ? `<details style="margin-top:.4rem"><summary>Dados internos</summary><dl class="kv">${Object.entries(src.dv).filter(([k]) => !k.startsWith('{')).map(([k, v]) => `<dt>${ptName(k)}</dt><dd>${fmt(Number(v), 3)}</dd>`).join('')}</dl>
        ${Object.keys(src.calcs).length ? `<p class="muted">Fórmulas: ${Object.keys(src.calcs).filter((n) => !n.startsWith('{')).map(ptName).join(', ')}</p>` : ''}</details>` : ''}`;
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
