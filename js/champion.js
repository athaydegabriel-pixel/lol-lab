// Modelo de campeão: junta o Data Dragon (textos, atributos) com o CommunityDragon (fórmulas) do mesmo patch.
import { dataValues, makeSource, evalCalc } from './calc.js';
import { indexBin } from './data.js';
import { stripTags, fmt } from './util.js';

export const SLOTS = ['P', 'Q', 'W', 'E', 'R'];
export const SLOT_NAMES = { P: 'Passiva', Q: 'Q', W: 'W', E: 'E', R: 'R (Ultimate)' };

const DMG_TAGS = { magicdamage: 'magic', physicaldamage: 'physical', truedamage: 'true' };

/** Lê "{{ spell.illaoiq:tentacledamagetotal*100 }}" -> { ref:'illaoiq', name:'tentacledamagetotal', mul:100 } */
export function parsePlaceholder(expr) {
  let e = expr.trim();
  let ref = null; let mul = 1;
  const m = e.match(/^spell\.([^:]+):(.+)$/i);
  if (m) { ref = m[1].toLowerCase(); e = m[2]; }
  const mm = e.match(/^(.+?)\s*\*\s*(-?[\d.]+)$/);
  if (mm) { e = mm[1]; mul = Number(mm[2]); }
  return { ref, name: e.trim(), mul };
}

/** Descobre o tipo de vida usado por um dano percentual a partir do texto ao redor. */
function hpBasisFrom(text) {
  const t = text.toLowerCase();
  if (/vida (perdida|que falta|ausente)|missing health/.test(t)) return 'missing';
  if (/vida atual|current health/.test(t)) return 'current';
  if (/vida m[aá]xima|max(imum)? health/.test(t)) return 'max';
  return null;
}

export async function loadChampionModel(patch, id) {
  const [dd, bin] = await Promise.all([patch.champion(id), patch.championBin(id)]);
  const idx = indexBin(bin);
  const root = bin && Object.entries(bin).find(([k, v]) => v?.__type === 'CharacterRecord' && /\/root$/i.test(k))?.[1];

  const spellRec = (keyOrName) => {
    if (!keyOrName) return null;
    const k = keyOrName.toLowerCase();
    const r = idx.get(k) || idx.get(k.split('/').pop());
    return r?.mSpell ? r.mSpell : null;
  };

  const model = {
    id, dd, bin, root,
    stats: mergeStats(dd.stats, root),
    name: dd.name, title: dd.title,
    isRanged: (dd.stats.attackrange ?? 0) >= 300,
    asRatio: root?.attackSpeedRatioModifiable?.baseValue ?? null,
    adaptiveApWeight: root?.mAdaptiveForceToAbilityPowerWeight ?? (dd.info.magic > dd.info.attack ? 1 : 0),
    hasFormulas: !!bin,
    slots: {},
  };

  // Referências cruzadas do tipo "spell.illaoiq:..." procuram outras habilidades do mesmo campeão.
  const sources = {};
  const refs = (name) => {
    const low = name.toLowerCase();
    if (sources[low]) return sources[low];
    const rec = spellRec(low);
    if (!rec) return null;
    sources[low] = makeSource({ name: low, dv: dataValues(rec), calcs: rec.mSpellCalculations, effectAmount: rec.mEffectAmount, refs });
    return sources[low];
  };

  const ddSpells = dd.spells || [];
  for (const slot of SLOTS) {
    let rec = null; let ddSpell = null; let maxRank;
    if (slot === 'P') {
      rec = spellRec(root?.mCharacterPassiveSpell);
      maxRank = 1;
    } else {
      const i = 'QWER'.indexOf(slot);
      ddSpell = ddSpells[i];
      rec = spellRec(root?.spells?.[i]) || spellRec(root?.spellNames?.[i]) || spellRec(ddSpell?.id);
      maxRank = ddSpell?.maxrank ?? (slot === 'R' ? 3 : 5);
    }
    const src = makeSource({
      name: slot,
      dv: dataValues(rec),
      calcs: rec?.mSpellCalculations || {},
      effectAmount: rec?.mEffectAmount,
      refs,
      dd: ddSpell,
    });
    if (ddSpell) sources[ddSpell.id.toLowerCase()] = src;
    model.slots[slot] = {
      slot,
      name: slot === 'P' ? dd.passive.name : ddSpell?.name,
      icon: slot === 'P' ? patch.img.passive(dd.passive.image.full) : patch.img.spell(ddSpell?.image.full),
      tooltip: slot === 'P' ? dd.passive.description : ddSpell?.tooltip,
      description: slot === 'P' ? dd.passive.description : ddSpell?.description,
      cooldown: ddSpell?.cooldown, cost: ddSpell?.cost, range: ddSpell?.range, costType: ddSpell?.costType,
      maxRank,
      rec, src,
      extra: rec ? hiddenInfo(rec) : null,
    };
  }
  model.actions = buildActions(model);
  model.autoBuffs = buildAutoBuffs(model);
  return model;
}

/**
 * Atributos base: os do arquivo do jogo (CommunityDragon) têm prioridade, porque o Data Dragon às vezes vem
 * com erros (ex.: no 16.24 todos os campeões aparecem com 0 de dano de ataque por nível).
 */
function mergeStats(ddStats, root) {
  const s = { ...ddStats };
  if (!root) return s;
  const num = (...keys) => {
    for (const k of keys) {
      const v = root[k];
      if (typeof v === 'number') return v;
      if (v && typeof v.baseValue === 'number') return v.baseValue;
    }
    return undefined;
  };
  const set = (key, v) => { if (v !== undefined && Number.isFinite(v)) s[key] = v; };
  set('hp', num('baseHPModifiable', 'baseHP'));
  set('hpperlevel', num('hpPerLevelModifiable', 'hpPerLevel'));
  set('attackdamage', num('baseDamageModifiable', 'baseDamage'));
  set('attackdamageperlevel', num('damagePerLevelModifiable', 'damagePerLevel'));
  set('armor', num('baseArmorModifiable', 'baseArmor'));
  set('armorperlevel', num('armorPerLevelModifiable', 'armorPerLevel'));
  set('spellblock', num('baseMR', 'baseSpellBlock'));
  set('spellblockperlevel', num('mrPerLevel', 'spellBlockPerLevel'));
  set('movespeed', num('baseMoveSpeedModifiable', 'baseMoveSpeed'));
  set('attackrange', num('attackRangeModifiable', 'attackRange'));
  set('attackspeedperlevel', num('attackSpeedPerLevelModifiable', 'attackSpeedPerLevel'));
  const regen = num('baseStaticHPRegenModifiable', 'baseStaticHPRegen');
  if (regen !== undefined) s.hpregen = regen * 5;
  const regenL = num('hpRegenPerLevelModifiable', 'hpRegenPerLevel');
  if (regenL !== undefined) s.hpregenperlevel = regenL * 5;
  const par = root.primaryAbilityResource;
  if (par && (par.arType ?? 0) === 0) {
    const mb = par.arBase ?? par['{726ee5cd}']?.baseValue;
    const ml = par.arPerLevel ?? par['{6216bf7b}']?.baseValue;
    if (Number.isFinite(mb)) s.mp = mb;
    if (Number.isFinite(ml)) s.mpperlevel = ml;
  }
  return s;
}

/** Informações que não aparecem no texto da habilidade ("passiva oculta"): valores internos e fórmulas sem uso no texto. */
function hiddenInfo(rec) {
  const dv = rec.DataValues || rec.mDataValues || [];
  const calcs = Object.keys(rec.mSpellCalculations || {});
  return {
    dataValueNames: dv.map((x) => x.name ?? x.mName).filter(Boolean),
    calcNames: calcs,
    castTime: rec.mCastTime ?? rec.spellCastTime ?? null,
    missileSpeed: rec.missileSpeed ?? null,
    castRange: rec.castRange ?? null,
    flags: rec.mAffectsTypeFlags ?? null,
  };
}

/**
 * Lista de ações de dano do campeão: ataque básico + cada fórmula de dano das habilidades.
 * O tipo de dano vem das etiquetas do texto oficial (<magicDamage>, <physicalDamage>, <trueDamage>).
 */
function buildActions(model) {
  const actions = [{
    id: 'AA', slot: 'AA', kind: 'attack', label: 'Ataque básico', type: 'physical', canCrit: true, onHit: true,
  }];
  for (const slot of SLOTS) {
    const s = model.slots[slot];
    // Tipo provável quando o texto não marca o dano: procura "Dano Mágico/Físico/Verdadeiro" na descrição.
    const desc = stripTags(`${s.tooltip || ''} ${s.description || ''}`).toLowerCase();
    let fallbackType = model.dd.info.attack > model.dd.info.magic ? 'physical' : 'magic';
    if (/dano verdadeiro|true damage/.test(desc)) fallbackType = 'true';
    if (/dano f[ií]sico|physical damage/.test(desc)) fallbackType = 'physical';
    if (/dano m[áa]gico|magic damage/.test(desc)) fallbackType = 'magic';
    const seen = new Set();
    const tip = s.tooltip || '';
    const re = /<(magicDamage|physicalDamage|trueDamage)>([\s\S]*?)<\/\1>/gi;
    let m;
    while ((m = re.exec(tip))) {
      const type = DMG_TAGS[m[1].toLowerCase()];
      const inner = m[2];
      const ph = [...inner.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)];
      for (const p of ph) {
        const parsed = parsePlaceholder(p[1]);
        if (/^spellmodifier/.test(parsed.name)) continue;
        // ignora multiplicadores de exibição (ex.: amp*100%) que não são o dano em si
        if (parsed.mul !== 1) continue;
        const key = `${parsed.ref || ''}:${parsed.name}:${type}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const basis = hpBasisFrom(stripTags(inner.slice(inner.indexOf(p[0]))));
        const ownSrc = parsed.ref ? (s.src.refs(parsed.ref) || s.src) : s.src;
        const realName = Object.keys(ownSrc.calcs).find((n) => n.toLowerCase() === parsed.name.toLowerCase())
          || Object.keys(ownSrc.dv).find((n) => n === parsed.name.toLowerCase());
        if (!realName) continue; // valor que não existe nas fórmulas deste patch (ex.: textos antigos "e1", "f1")
        const typeLabel = { magic: 'mágico', physical: 'físico', true: 'verdadeiro' }[type];
        actions.push({
          id: `${slot}:${parsed.ref || ''}:${parsed.name}:${type}`,
          slot, kind: 'ability', calc: parsed.name, ref: parsed.ref, type, hpBasis: basis,
          label: `${slot === 'P' ? 'Passiva' : slot} · ${s.name} — ${prettyCalc(realName)}${countTypes(tip, parsed.name) > 1 ? ` (${typeLabel})` : ''}`,
          fromTooltip: true,
        });
      }
    }
    // Fórmulas de dano que não aparecem marcadas no texto (comum na passiva).
    const hasTagged = [...seen].length > 0;
    for (const calcName of Object.keys(s.src.calcs)) {
      if (!/damage|dmg|dano/i.test(calcName)) continue;
      if (/increase|amp|tooltiponly|reduction|cap|threshold|crit|mult|ratio|scal|percent(?!.*damage)/i.test(calcName)) continue;
      if ([...seen].some((k) => k.split(':')[1].toLowerCase() === calcName.toLowerCase())) continue;
      if (hasTagged && slot !== 'P') continue;
      actions.push({
        id: `${slot}::${calcName}:auto`, slot, kind: 'ability', calc: calcName, ref: null, type: fallbackType, hpBasis: null,
        label: `${slot === 'P' ? 'Passiva' : slot} · ${s.name} — ${prettyCalc(calcName)} (tipo estimado)`,
        typeGuessed: true,
      });
    }
  }
  return actions;
}

/** Estados defensivos detectados automaticamente pelas fórmulas (armadura, resistência, escudo). */
function buildAutoBuffs(model) {
  const out = [];
  for (const slot of SLOTS) {
    const s = model.slots[slot];
    const fx = {};
    for (const calcName of Object.keys(s.src.calcs)) {
      const n = calcName.toLowerCase();
      if (/pen|shred|reduction/.test(n)) continue;
      if (/armor/.test(n) && !fx.armor) fx.armor = calcName;
      else if (/(^|[^a-z])mr|magicres|spellblock|bonusmr/.test(n) && !fx.mr) fx.mr = calcName;
      else if (/shield/.test(n) && !/duration|cooldown|decay/.test(n) && !fx.shield) fx.shield = calcName;
    }
    if (Object.keys(fx).length) {
      out.push({ id: `auto:${slot}`, slot, label: `${slot === 'P' ? 'Passiva' : slot} ativa — ${s.name}`, effects: fx, auto: true });
    }
  }
  return out;
}

/** Quantas etiquetas de tipo de dano diferentes usam o mesmo valor (ex.: Q da Ahri: mágico na ida, verdadeiro na volta). */
function countTypes(tip, name) {
  const types = new Set();
  const re = /<(magicDamage|physicalDamage|trueDamage)>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(tip))) if (m[2].toLowerCase().includes(name.toLowerCase())) types.add(m[1].toLowerCase());
  return types.size;
}

export function prettyCalc(name) {
  if (/^\{/.test(name)) return 'valor interno';
  const words = name
    .replace(/tooltip|calculated|calculation|calc$/gi, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\d]+/g, ' ')
    .split(/\s+/).filter(Boolean)
    .filter((w, i, all) => !(w.length === 1 && /[QWERP]/.test(w) && all.length > 1));
  if (!words.length) return name;
  return translateCalcWords(words) || name;
}

/* Glossário dos nomes internos das fórmulas (vêm em inglês dos arquivos do jogo). */
const CALC_MAIN = { damage: 'Dano', dmg: 'Dano', heal: 'Cura', healing: 'Cura', shield: 'Escudo', slow: 'Lentidão', stun: 'Atordoamento', execute: 'Execução', threshold: 'Limite' };
const CALC_ADJ = {
  total: 'total', max: 'máximo', maximum: 'máximo', min: 'mínimo', minimum: 'mínimo', base: 'base', bonus: 'bônus', additional: 'adicional',
  extra: 'adicional', empowered: 'fortalecido', enhanced: 'aprimorado', single: 'único', multi: 'múltiplo', initial: 'inicial', final: 'final',
  magic: 'mágico', physical: 'físico', true: 'verdadeiro', critical: 'crítico', crit: 'crítico', outer: 'externo', inner: 'interno', first: 'primeiro',
  reduced: 'reduzido', increased: 'aumentado', flat: 'fixo', percent: 'percentual', pct: 'percentual', mixed: 'misto',
};
const CALC_NOUN = {
  blade: 'lâmina', handle: 'cabo', bleed: 'sangramento', fire: 'disparo', burn: 'queimadura', explosion: 'explosão', explode: 'explosão',
  detonation: 'detonação', slam: 'esmagar', tentacle: 'tentáculo', spirit: 'espírito', minion: 'tropa', minions: 'tropas', monster: 'monstro',
  champion: 'campeão', pet: 'mascote', wave: 'onda', bolt: 'raio', orb: 'orbe', shot: 'disparo', passive: 'passiva', active: 'ativo', attack: 'ataque',
  attacks: 'ataques', hit: 'golpe', hits: 'golpes', health: 'vida', missing: 'perdida', current: 'atual', center: 'centro', edge: 'borda',
  return: 'retorno', dash: 'avanço', mark: 'marca', proc: 'ativação', tick: 'tique', ticks: 'tiques', stack: 'acúmulo', stacks: 'acúmulos',
  second: 'segundo', sec: 'segundo', target: 'alvo', area: 'área', aoe: 'área', zone: 'zona', ad: 'DdA', ap: 'PdH', armor: 'armadura',
  mr: 'RM', mana: 'mana', ult: 'ultimate', ultimate: 'ultimate', spell: 'habilidade', ability: 'habilidade', auto: 'ataque básico', on: 'ao',
  onhit: 'ao acertar', dot: 'ao longo do tempo', duration: 'duração', instance: 'instância', projectile: 'projétil', missile: 'projétil',
  beam: 'raio', strike: 'golpe', swing: 'golpe', spin: 'giro', jump: 'salto', leap: 'salto', charge: 'carga', charged: 'carregado',
  storm: 'tempestade', rock: 'rocha', root: 'enraizamento', knock: 'arremesso', trap: 'armadilha', turret: 'torre', clone: 'clone',
  ally: 'aliado', enemy: 'inimigo', self: 'próprio', level: 'nível', rank: 'rank', time: 'tempo', over: 'ao longo do', amount: 'valor', value: 'valor',
  burst: 'explosão', secondary: 'secundário', basic: 'básico', impact: 'impacto', emp: 'fortalecido', empower: 'fortalecido', big: 'grande',
  mini: 'pequeno', small: 'pequeno', cast: 'conjuração', recast: 'reativação', bullet: 'projétil', wall: 'parede', head: 'cabeça', human: 'forma humana',
  swipe: 'golpe', bite: 'mordida', snowball: 'bola de neve', power: 'poder', dragon: 'dragão', lightning: 'relâmpago', plant: 'planta',
  shockwave: 'onda de choque', tower: 'torre', splash: 'respingo', cleave: 'golpe em área', shark: 'tubarão', wolf: 'lobo', packmate: 'companheiro',
  modifier: 'modificador', modified: 'modificado', slash: 'corte', hold: 'segurar', ball: 'bola', melee: 'corpo a corpo', shiv: 'estilete',
  increase: 'aumento', tier: 'nível', blast: 'explosão', chain: 'corrente', sweet: 'ponto', spot: 'ideal', low: 'baixa', high: 'alta', main: 'principal',
  champs: 'campeões', champions: 'campeões', poisoned: 'envenenado', amplification: 'amplificação', drain: 'dreno', stab: 'facada', buff: 'bônus',
  pve: 'monstros', bounce: 'ricochete', feared: 'aterrorizado', falloff: 'redução por distância', three: 'três', one: 'um', net: 'rede',
  upgrade: 'melhoria', hp: 'vida', maxhp: 'vida máxima', ghoul: 'carniçal', spiderling: 'aranhinha', chime: 'sino', chimes: 'sinos', recall: 'retorno',
  passthrough: 'atravessar', tantrum: 'birra', deaths: 'mortes', daughter: 'filha', to: 'em', for: 'para', with: 'com', only: 'só', deal: '', done: 'causado',
  storm: 'tempestade', ground: 'chão', air: 'ar', bomb: 'bomba', mine: 'mina', poison: 'veneno', fear: 'medo', ice: 'gelo', flame: 'chama',
  interrupt: 'interrupção', form: 'forma', rocket: 'foguete', floor: 'piso', individual: 'individual', normal: 'normal', field: 'campo',
  dps: 'por segundo', delayed: 'atrasado', nail: 'prego', restore: 'restauração', combined: 'combinado', primary: 'primário', pounce: 'bote',
  yank: 'puxão', subsequent: 'seguinte', subesquent: 'seguinte', down: 'abaixo', amp: 'amplificação', carry: 'transferido', through: '',
  aoe: 'área', isolated: 'isolado', iso: 'isolado', thunderclap: 'trovão', voidling: 'criatura do Vazio', percentcurrent: 'percentual atual',
  // nomes de valores internos (DataValues)
  cooldown: 'recarga', cd: 'recarga', range: 'alcance', radius: 'raio', speed: 'velocidade', move: 'movimento', movespeed: 'vel. de movimento',
  ms: 'vel. de movimento', as: 'vel. de ataque', ratio: 'proporção', scalar: 'multiplicador', scale: 'escala', scaling: 'escalonamento',
  mult: 'multiplicador', multiplier: 'multiplicador', width: 'largura', length: 'comprimento', delay: 'atraso', window: 'janela', cost: 'custo',
  reduction: 'redução', transfer: 'transferência', vessel: 'recipiente', echo: 'eco', lifetime: 'tempo de vida', spawn: 'surgimento',
  density: 'densidade', leash: 'distância máx.', grace: 'tolerância', before: 'antes', after: 'depois', dormant: 'inativo', disabled: 'desativado',
  pull: 'puxão', knockback: 'arremesso', gravity: 'gravidade', resist: 'resistência', resists: 'resistências', steal: 'roubo', stat: 'atributo',
  soul: 'alma', transform: 'transformação', invuln: 'invulnerabilidade', while: 'durante', attacking: 'atacando', lockout: 'bloqueio',
  count: 'quantidade', number: 'número', chance: 'chance', percentage: 'percentual', heal: 'cura', healing: 'cura', lifesteal: 'roubo de vida',
  omnivamp: 'vampirismo', vamp: 'vampirismo', takedown: 'abate', kill: 'abate', death: 'morte', gold: 'ouro', xp: 'experiência', exp: 'experiência',
  vision: 'visão', reveal: 'revelação', stealth: 'camuflagem', invis: 'invisibilidade', silence: 'silêncio', taunt: 'provocação', charm: 'encanto',
  airborne: 'arremesso', suppress: 'supressão', grounded: 'preso ao chão', cripple: 'mutilação', blind: 'cegueira', energy: 'energia', fury: 'fúria',
  rage: 'fúria', resource: 'recurso', refund: 'reembolso', regen: 'regeneração', regeneration: 'regeneração', haste: 'aceleração', angle: 'ângulo',
  offset: 'deslocamento', distance: 'distância', travel: 'percurso', height: 'altura', size: 'tamanho', mod: 'modificador', grow: 'crescimento',
  growth: 'crescimento', decay: 'decaimento', expire: 'expiração', expiration: 'expiração', buffer: 'margem', threshold: 'limite', cap: 'limite',
  limit: 'limite', ignore: 'ignorar', penetration: 'penetração', pen: 'penetração', lethality: 'letalidade', shred: 'redução', sunder: 'quebra',
  tentacles: 'tentáculos', slams: 'esmagamentos', between: 'entre', echopercent: 'eco percentual', resistance: 'resistência', armour: 'armadura',
  magicresist: 'resistência mágica', spellblock: 'resistência mágica', crit: 'crítico', tooltip: '', display: 'exibição', ui: 'interface',
  num: 'número', pct: 'percentual', bonusad: 'DdA adicional', bonusap: 'PdH adicional', totalad: 'DdA total', ad_ratio: 'proporção de DdA',
  adratio: 'proporção de DdA', apratio: 'proporção de PdH', ghost: 'fantasma', realm: 'reino', zone_vars: 'variáveis da zona', vars: 'variáveis',
  dash_target: 'alvo do avanço', forgiveness: 'tolerância', new: 'novo', enemies: 'inimigos', allies: 'aliados', units: 'unidades', unit: 'unidade',
  movement: 'movimento', percent: 'percentual', bonusarmor: 'armadura adicional', bonushealth: 'vida adicional', maxhealth: 'vida máxima',
  monsters: 'monstros', rectangle: 'retângulo', camo: 'camuflagem', restealth: 'nova camuflagem', hitting: 'acerto', large: 'grande',
  acquisition: 'aquisição', orbit: 'órbita', coefficient: 'coeficiente', reset: 'reinício', casts: 'conjurações', seconds: 'segundos',
  noxian: 'noxiana', might: 'força', repeat: 'repetição', land: 'aterrissagem', interrupted: 'interrompido', tad: 'DdA total',
  rate: 'taxa', structure: 'estrutura', structures: 'estruturas', debuff: 'efeito negativo', aa: 'ataque básico', minionmod: 'modificador de tropa',
  attackspeed: 'vel. de ataque', ad2: 'DdA', duringr: 'durante a R', heals: 'curas', shields: 'escudos', spellvamp: 'vampirismo mágico',
};
const CALC_ALL = { ...CALC_MAIN, ...CALC_ADJ, ...CALC_NOUN, per: 'por' };
/** Divide nomes colados em minúsculas ("basedamage" → base damage) usando o glossário. */
function splitCompound(w) {
  if (CALC_ALL[w] !== undefined || w.length < 6) return [w];
  const best = new Array(w.length + 1).fill(null); best[0] = [];
  for (let i = 0; i < w.length; i++) {
    if (!best[i]) continue;
    for (let j = i + 2; j <= w.length; j++) {
      const part = w.slice(i, j);
      if ((CALC_ALL[part] !== undefined || PT_PREP[part]) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], part];
    }
  }
  if (best[w.length]) return best[w.length];
  const m = w.match(/^([qwer]{1,2})(.{6,})$/); // prefixo da tecla: "rpercent…", "qqbonus…"
  if (m) { const rest = splitCompound(m[2]); if (rest.length > 1) return rest; }
  return [w];
}
const PT_PREP = { per: 'por', while: 'durante', during: 'durante', vs: 'contra', versus: 'contra', to: 'em', for: 'para', with: 'com',
  before: 'antes de', after: 'depois de', between: 'entre', on: 'ao', when: 'quando', over: 'ao longo de', from: 'de', of: 'de', in: 'em' };
const PT_ADJLIKE = new Set(['perdida', 'atual', 'desativado', 'inativo', 'carregado', 'envenenado', 'aterrorizado', 'isolado', 'interrompido',
  'atrasado', 'combinado', 'fortalecido', 'modificado', 'aprimorado', 'causado', 'transferido', 'principal', 'secundário', 'primário', 'básico', 'próprio']);
const PT_FRONT = new Set(['primeiro', 'segundo', 'três', 'um', 'novo', 'pequeno', 'grande']);
/**
 * Põe palavras traduzidas na ordem do português: o último substantivo vira o núcleo
 * ("SpawnRadius" → "raio de surgimento"; "MoveSpeedPercent" → "percentual de velocidade de movimento").
 * Preposições ("while", "per", "vs") dividem o nome em partes traduzidas separadamente.
 */
function ptPhrase(pairs, tr) {
  const segs = [[]]; const preps = [];
  for (const [w, o] of pairs) {
    if (PT_PREP[w]) { preps.push(PT_PREP[w]); segs.push([]); } else segs[segs.length - 1].push([w, o]);
  }
  const seg = (list) => {
    const t = list.map(([w, o]) => ({ txt: tr(w, o), adj: !!CALC_ADJ[w] || PT_ADJLIKE.has(tr(w, o)) })).filter((x) => x.txt);
    if (!t.length) return '';
    let hi = t.length - 1; while (hi > 0 && t[hi].adj) hi--; // núcleo = último substantivo
    let out = t[hi].txt; const trailingAdj = t.slice(hi + 1).map((x) => x.txt);
    const front = [];
    for (let i = hi - 1; i >= 0; i--) {
      if (t[i].adj) out += ' ' + t[i].txt;
      else if (PT_FRONT.has(t[i].txt)) front.unshift(t[i].txt);
      else out += ' de ' + t[i].txt;
    }
    return [...front, out, ...trailingAdj].join(' ');
  };
  return segs.map(seg).reduce((acc, s, i) => (i === 0 ? s : `${acc} ${preps[i - 1]} ${s}`.trim()), '').trim();
}
function translateCalcWords(words0) {
  const words = words0.flatMap((w) => splitCompound(w.toLowerCase()).length > 1 ? splitCompound(w.toLowerCase()) : [w]).filter((w) => !/^calc$/i.test(w));
  const low = words.map((w) => w.toLowerCase());
  const mi = low.findIndex((w) => CALC_MAIN[w]);
  const tr = (w, orig) => CALC_ADJ[w] || CALC_NOUN[w] || orig;
  const before = low.slice(0, mi);
  const afterAll = low.slice(mi + 1).filter((w) => w !== 'amount' && w !== 'value');
  // adjetivos logo depois da palavra principal ("DamageTotal") vão junto dos outros adjetivos
  let cut = 0; while (cut < afterAll.length && CALC_ADJ[afterAll[cut]]) cut++;
  const after = afterAll.slice(cut);
  const adjs = [...before.filter((w) => CALC_ADJ[w]), ...afterAll.slice(0, cut)].map((w) => CALC_ADJ[w]);
  const nounsEn = before.map((w, i) => [w, words[i]]).filter(([w]) => !CALC_ADJ[w]);
  if (mi < 0) return ptPhrase(words.map((w, i) => [low[i], w]), tr);
  let out = CALC_MAIN[low[mi]];
  if (adjs.length) out += ' ' + adjs.join(' ');
  if (nounsEn.length) out += ` (${ptPhrase(nounsEn, tr)})`;
  if (after.length) out += ' ' + after.map((w) => PT_PREP[w] || tr(w, w)).filter(Boolean).join(' ');
  return out;
}

/** Contexto de cálculo de uma habilidade (rank atual, nível e atributos do dono). */
export function abilityCtx(side, slot) {
  const rank = slot === 'P' || slot === 'AA' ? Math.max(1, Math.ceil(side.level / 6)) : (side.ranks[slot] ?? 0);
  return { rank, level: side.level, me: side.stats, statNames: side.statNames, stacks: side.stacks ?? 0, isRanged: side.model.isRanged };
}

/** Substitui {{ ... }} do texto oficial pelos valores calculados no rank/nível escolhidos. */
export function renderTooltip(model, slot, side) {
  const s = model.slots[slot];
  const tip = s.tooltip || s.description || '';
  if (!side) return tip;
  const ctx = abilityCtx(side, slot);
  return tip.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (all, expr) => {
    const p = parsePlaceholder(expr);
    if (/^spellmodifier/i.test(p.name)) return '';
    const src = p.ref ? (s.src.refs(p.ref) || s.src) : s.src;
    // textos antigos: e1, a1, f1 (Data Dragon)
    const legacy = p.name.match(/^e(\d+)$/i);
    if (legacy && s.src.dd?.effectBurn) return s.src.dd.effectBurn[Number(legacy[1])] ?? '?';
    const r = evalCalc(src, p.name, ctx);
    if (r.missing) return '?';
    let v = r.v * p.mul;
    if (r.pct && p.mul === 1) return `${fmt(v * 100, 1)}%`;
    return fmt(v, Math.abs(v) < 10 ? 2 : 0);
  });
}
