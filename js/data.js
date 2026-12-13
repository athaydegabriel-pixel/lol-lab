// Carregamento de dados por patch: Data Dragon (oficial da Riot) + CommunityDragon (dados extraídos do jogo).
import { getJSON, cmpPatch } from './util.js';

export const DD = 'https://ddragon.leagueoflegends.com';
export const CD = 'https://raw.communitydragon.org';
export const LANG = 'pt_BR';
export const MIN_PATCH = '11.8'; // antes disso os textos oficiais não batem com as fórmulas do CommunityDragon

export async function listVersions() {
  const all = await getJSON(`${DD}/api/versions.json`);
  return all.filter((v) => /^\d+\.\d+\.\d+$/.test(v) && cmpPatch(v, MIN_PATCH) >= 0);
}

/** Um patch carregado: sabe montar as URLs das duas fontes e guarda o que já baixou. */
export class Patch {
  constructor(ver, isLatest) {
    this.ver = ver; // ex.: 16.24.1 (Data Dragon)
    this.short = ver.split('.').slice(0, 2).join('.'); // ex.: 16.24 (CommunityDragon)
    this.isLatest = isLatest;
    this._cdBase = null;
  }

  /** O CommunityDragon guarda cada patch numa pasta "16.24". O patch mais novo às vezes só existe como "latest". */
  cdBase() {
    if (!this._cdBase) {
      this._cdBase = (async () => {
        try {
          const r = await fetch(`${CD}/${this.short}/game/data/characters/annie/annie.bin.json`, { method: 'HEAD' });
          if (r.ok) return this.short;
        } catch { /* cai para latest */ }
        return this.isLatest ? 'latest' : this.short;
      })();
    }
    return this._cdBase;
  }

  async cd(path) { return `${CD}/${await this.cdBase()}/${path}`; }
  dd(path) { return `${DD}/cdn/${this.ver}/${path}`; }

  championList() { return getJSON(this.dd(`data/${LANG}/champion.json`)).then((j) => j.data); }
  async champion(id) { return (await getJSON(this.dd(`data/${LANG}/champion/${id}.json`))).data[id]; }
  async championBin(id) {
    const low = id.toLowerCase();
    try { return await getJSON(await this.cd(`game/data/characters/${low}/${low}.bin.json`)); } catch { return null; }
  }
  items() { return getJSON(this.dd(`data/${LANG}/item.json`)).then((j) => j.data); }
  async itemsBin() {
    try { return await getJSON(await this.cd('game/items.cdtb.bin.json')); } catch { return null; }
  }
  runes() { return getJSON(this.dd(`data/${LANG}/runesReforged.json`)); }
  summoners() { return getJSON(this.dd(`data/${LANG}/summoner.json`)).then((j) => j.data); }
  /** Arquivo "shared" do jogo: traz as fórmulas dos feitiços de invocador (grande, carregado em segundo plano). */
  async sharedBin() {
    try { return await getJSON(await this.cd('game/shared.cdtb.bin.json')); } catch { return null; }
  }
  async perksBin() {
    try { return await getJSON(await this.cd('game/perks.cdtb.bin.json')); } catch { return null; }
  }
  async perkStyles() {
    try { return await getJSON(await this.cd('plugins/rcp-be-lol-game-data/global/pt_br/v1/perkstyles.json')); } catch { return null; }
  }
  async perksInfo() {
    try { return await getJSON(await this.cd('plugins/rcp-be-lol-game-data/global/pt_br/v1/perks.json')); } catch { return null; }
  }

  img = {
    champ: (file) => this.dd(`img/champion/${file}`),
    spell: (file) => this.dd(`img/spell/${file}`),
    passive: (file) => this.dd(`img/passive/${file}`),
    item: (id) => this.dd(`img/item/${id}.png`),
    rune: (icon) => `${DD}/cdn/img/${icon}`,
  };
}

/** Itens válidos no Summoner's Rift, compráveis, sem variações de outros modos. */
export function riftItems(items) {
  const out = {};
  for (const [id, it] of Object.entries(items)) {
    if (!it.maps?.['11']) continue;
    if (!it.gold?.purchasable) continue;
    if (it.requiredChampion || it.requiredAlly) continue;
    if (Number(id) >= 100000) continue; // cópias de outros modos (Arena etc.)
    if (it.inStore === false) continue;
    if ((it.tags || []).includes('Consumable') || (it.tags || []).includes('Trinket')) continue;
    out[id] = it;
  }
  return out;
}

/** Índice dos registros do CommunityDragon por "caminho" e pelo último trecho do caminho, em minúsculas. */
export function indexBin(bin) {
  const byTail = new Map();
  if (!bin) return byTail;
  for (const [k, v] of Object.entries(bin)) {
    if (!v || typeof v !== 'object') continue;
    byTail.set(k.toLowerCase(), v);
    const tail = k.split('/').pop().toLowerCase();
    if (!byTail.has(tail) || v.mSpell) byTail.set(tail, v);
  }
  return byTail;
}
