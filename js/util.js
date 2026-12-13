// Utilitários gerais: busca com cache, formatação, comparação de patches e texto do jogo.

const memo = new Map();

/** Busca JSON com cache em memória (uma requisição por URL). */
export function getJSON(url) {
  if (memo.has(url)) return memo.get(url);
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
    return r.json();
  });
  memo.set(url, p);
  p.catch(() => memo.delete(url));
  return p;
}

/** Compara "16.24" com "15.7" etc. Aceita "16.24.1". */
export function cmpPatch(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  return (pa[0] - pb[0]) || (pa[1] - pb[1]);
}

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmt(n, d = 0) {
  if (n == null || Number.isNaN(n) || !Number.isFinite(n)) return '—';
  return Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
}
export const pct = (n, d = 1) => (n == null || Number.isNaN(n) ? '—' : `${fmt(n * 100, d)}%`);

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerpLevel = (a, b, lvl) => a + (b - a) * (clamp(lvl, 1, 18) - 1) / 17;

// Etiquetas do texto do jogo que viram <span class="t-...">; as demais são removidas.
const KNOWN_TAGS = new Set([
  'magicdamage', 'physicaldamage', 'truedamage', 'status', 'scalearmor', 'scalemr', 'scalead', 'scaleap',
  'scalehealth', 'scalemana', 'keywordmajor', 'keyword', 'keywordstealth', 'passive', 'active', 'spellname',
  'attention', 'healing', 'shield', 'speed', 'onhit', 'rarityLegendary'.toLowerCase(), 'raritygeneric', 'raritymythic',
  'stats', 'unique', 'li', 'font', 'b', 'i', 'rules', 'flavortext', 'lifesteal', 'spellpassive', 'spellactive',
  'recast', 'gold', 'buildingdamage', 'scalelevel', 'magicpenetration', 'armorpenetration', 'abilityhaste', 'lol-uikit-tooltipped-keyword',
]);

/** Converte o texto com marcações do jogo em HTML seguro. */
export function gameText(raw) {
  if (!raw) return '';
  const parts = String(raw).split(/(<[^>]+>)/g);
  let out = '';
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('<')) {
      if (/^<br\s*\/?>$/i.test(part)) { out += '<br>'; continue; }
      const m = part.match(/^<\/?\s*([a-zA-Z-]+)/);
      if (!m) continue;
      const name = m[1].toLowerCase();
      if (!KNOWN_TAGS.has(name)) continue;
      out += part.startsWith('</') ? '</span>' : `<span class="t-${esc(name)}">`;
    } else {
      out += esc(part);
    }
  }
  // Fecha spans que ficaram abertos (texto do jogo às vezes vem desbalanceado).
  const opens = (out.match(/<span/g) || []).length;
  const closes = (out.match(/<\/span>/g) || []).length;
  if (closes > opens) {
    let extra = closes - opens;
    out = out.replace(/<\/span>/g, (m) => (extra-- > 0 ? '' : m));
  }
  return out + '</span>'.repeat(Math.max(0, opens - closes));
}

export const stripTags = (s) => String(s ?? '').replace(/<[^>]+>/g, '');

export function debounce(fn, ms = 120) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const DAMAGE_TYPES = {
  physical: { label: 'Físico', cls: 'dt-physical' },
  magic: { label: 'Mágico', cls: 'dt-magic' },
  true: { label: 'Verdadeiro', cls: 'dt-true' },
  adaptive: { label: 'Adaptativo', cls: 'dt-adaptive' },
};

/** Traduções das etiquetas que o Data Dragon só entrega em inglês. */
export const ROLE_PT = {
  Fighter: 'Lutador', Tank: 'Tanque', Mage: 'Mago', Assassin: 'Assassino', Marksman: 'Atirador', Support: 'Suporte',
};
export const ITEM_TAG_PT = {
  Active: 'Ativo', Armor: 'Armadura', ArmorPenetration: 'Penetração de Armadura', AttackSpeed: 'Velocidade de Ataque',
  Aura: 'Aura', Boots: 'Botas', Consumable: 'Consumível', CooldownReduction: 'Aceleração de Habilidade', AbilityHaste: 'Aceleração de Habilidade',
  CriticalStrike: 'Acerto Crítico', Damage: 'Dano de Ataque', GoldPer: 'Renda de Ouro', Health: 'Vida', HealthRegen: 'Regeneração de Vida',
  Jungle: 'Selva', Lane: 'Rota', LifeSteal: 'Roubo de Vida', MagicPenetration: 'Penetração Mágica', MagicResist: 'Resistência Mágica',
  Mana: 'Mana', ManaRegen: 'Regeneração de Mana', Movement: 'Velocidade de Movimento', NonbootsMovement: 'Velocidade de Movimento (sem botas)',
  OnHit: 'Efeito ao Contato', Slow: 'Lentidão', SpellBlock: 'Resistência Mágica', SpellDamage: 'Poder de Habilidade',
  SpellVamp: 'Omnivampirismo', Stealth: 'Invisibilidade', Tenacity: 'Tenacidade', Trinket: 'Amuleto', Vision: 'Visão',
};
export const tPT = (map, key) => map[key] || key;
