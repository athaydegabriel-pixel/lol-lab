// Ícones oficiais do jogo e do cliente (CommunityDragon), usados no lugar de textos.
const CDL = 'https://raw.communitydragon.org/latest';
const STAT = `${CDL}/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/statsicon`;
const FLOAT = `${CDL}/game/assets/ux/floatingtext`;
const CS = `${CDL}/plugins/rcp-fe-lol-champ-select/global/default`;

/** Ícones de atributos (os mesmos dos textos do jogo e da loja). */
export const STAT_ICON = {
  ad: `${STAT}/scalead.png`, ap: `${STAT}/scaleap.png`, armor: `${STAT}/scalearmor.png`, mr: `${STAT}/scalemr.png`,
  hp: `${STAT}/scalehealth.png`, maxHp: `${STAT}/scalehealth.png`, as: `${STAT}/scaleas.png`, ms: `${STAT}/scalems.png`,
  haste: `${STAT}/scaleah.png`, mana: `${STAT}/scalemana.png`, manaRegen: `${STAT}/scalemanaregen.png`, hpRegen: `${STAT}/scalehpregen.png`,
  critChance: `${STAT}/scalecrit.png`, critDamage: `${STAT}/scalecritmult.png`, lifesteal: `${STAT}/scalels.png`, omnivamp: `${STAT}/scalesv.png`,
  lethality: `${STAT}/scaleapen.png`, armorPenPct: `${STAT}/scaleapen.png`, magicPen: `${STAT}/scalempen.png`, magicPenPct: `${STAT}/scalempen.png`,
  tenacity: `${STAT}/scaletenacity.png`, range: `${STAT}/scalerange.png`, adaptive: `${STAT}/scaleadaptiveforce.png`,
  healShield: `${STAT}/scalehealshield.png`, cooldown: `${STAT}/scalecooldown.png`,
};

/** Dano: ícones dos números flutuantes do jogo. */
export const DMG_ICON = {
  physical: `${FLOAT}/enhancedphysicaldamageicon.png`,
  magic: `${FLOAT}/enhancedmagicdamageicon.png`,
  true: `${FLOAT}/enhancedtruedamageicon.png`,
  adaptive: `${STAT}/scaleadaptiveforce.png`,
};
export const ONHIT_ICON = `${STAT}/onhit.png`;
export const CRIT_ICON = `${STAT}/scalecrit.png`; // chance de crítico
export const CRIT_HIT_ICON = `${FLOAT}/criticon.png`; // número de acerto crítico

/** Rotas (seleção de campeões do cliente). */
const LANE_FILE = { top: 'top', jungle: 'jungle', mid: 'middle', bot: 'bottom', support: 'utility' };
export const laneIcon = (id) => `${CS}/svg/position-${LANE_FILE[id] || 'top'}.svg`;

/** Classes de campeão (seleção de campeões do cliente). */
export const CLASS_ICON = {
  Fighter: `${CS}/class-icon-fighter.png`, Tank: `${CS}/class-icon-tank.png`, Mage: `${CS}/class-icon-mage.png`,
  Assassin: `${CS}/class-icon-assassin.png`, Marksman: `${CS}/class-icon-marksman.png`, Support: `${CS}/class-icon-support.png`,
};
export const CLASS_PT = { Fighter: 'Lutador', Tank: 'Tanque', Mage: 'Mago', Assassin: 'Assassino', Marksman: 'Atirador', Support: 'Suporte' };

/** Fundo da página de runas do cliente: árvore + runa-chave (sem árvore secundária). */
export const runeBackground = (style, keystone) => {
  const name = { 8000: 'precision', 8100: 'domination', 8200: 'sorcery', 8300: 'inspiration', 8400: 'resolve' }[style];
  return name ? `${CDL}/plugins/rcp-be-lol-game-data/global/default/v1/perk-images/styles/${name}/p${style}_s0_k${keystone || 0}.jpg` : '';
};

/** <img> pequeno com o texto no "title" (aparece ao parar o mouse). */
export const ico = (src, title, cls = 'gi') => `<img class="${cls}" src="${src}" alt="${title.replace(/"/g, '&quot;')}" title="${title.replace(/"/g, '&quot;')}">`;
