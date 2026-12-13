// Aplicação: seletor de patch, abas e estado salvo no navegador.
import { $, $$, esc } from './util.js';
import { listVersions, Patch, riftItems } from './data.js';
import { loadChampionModel } from './champion.js';
import { loadRegistry, shardRows } from './gear.js';
import { Panel, DEFAULT_STATE } from './ui-panel.js';
import { ChampionsView, ItemsView, RunesView, aboutHTML } from './ui-browse.js';
import { UpdatesView } from './ui-updates.js';

const STORAGE = 'lollab-state-v1';

class App {
  constructor() {
    this.env = null;
    this.models = new Map();
    this.view = 'panel';
    this.state = this.loadState();
    this.panel = new Panel($('#view-panel'), this);
    this.champs = new ChampionsView($('#view-champs'), this);
    this.items = new ItemsView($('#view-items'), this);
    this.runes = new RunesView($('#view-runes'), this);
    this.updates = new UpdatesView($('#view-updates'), this);
  }

  loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE));
      if (s?.A && s?.B && Array.isArray(s.steps)) return s;
    } catch { /* estado inválido */ }
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  saveAndRender() {
    localStorage.setItem(STORAGE, JSON.stringify(this.state));
    this.renderView();
  }

  status(msg, err = false) { const el = $('#status'); el.textContent = msg; el.classList.toggle('err', err); }

  async init() {
    try {
      const versions = await listVersions();
      const sel = $('#patch-select');
      const saved = localStorage.getItem('lollab-patch');
      sel.innerHTML = versions.map((v, i) => `<option value="${esc(v)}">${esc(v.split('.').slice(0, 2).join('.'))}${i === 0 ? ' (atual)' : ''}</option>`).join('');
      if (saved && versions.includes(saved)) sel.value = saved;
      sel.addEventListener('change', () => { localStorage.setItem('lollab-patch', sel.value); this.setPatch(sel.value, versions[0]); });
      $$('.tabs button').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.view)));
      await this.setPatch(sel.value, versions[0]);
    } catch (e) {
      console.error(e);
      this.status(`Erro ao carregar: ${e.message}`, true);
    }
  }

  async setPatch(ver, latest) {
    this.status('Carregando patch…');
    $('#view-panel').innerHTML = '<div class="empty"><span class="spinner"></span> Carregando dados do patch…</div>';
    const patch = new Patch(ver, ver === latest);
    this.models.clear();
    const [registry, champList, items, trees, perksBin, perkStyles, summoners] = await Promise.all([
      loadRegistry(patch.short), patch.championList(), patch.items(), patch.runes(), patch.perksBin(), patch.perkStyles(),
      patch.summoners().catch(() => ({})),
    ]);
    this.lanes ||= await fetch('data/lanes.json').then((r) => r.json()).then((j) => j.lanes).catch(() => ({}));
    const runeNames = {};
    for (const t of trees) for (const s of t.slots) for (const r of s.runes) runeNames[r.id] = r.name;
    this.env = {
      patch, registry, champList, allItems: riftItems(items), rawItems: items, trees, perksBin, runeNames,
      shardRows: shardRows(perkStyles), itemsBin: null, itemsBinReady: false,
      summoners: Object.fromEntries(Object.entries(summoners).filter(([, s]) => (s.modes || []).includes('CLASSIC'))),
      sharedBin: null, sharedBinReady: false,
      season: Number(ver.split('.')[0]),
      lanes: this.lanes,
    };
    // Os dados internos dos itens são grandes (~16 MB): carregam em segundo plano.
    const env = this.env;
    patch.itemsBin().then((bin) => {
      if (this.env !== env) return;
      env.itemsBin = bin; env.itemsBinReady = true;
      this.panel.build(); this.renderView();
    });
    // Fórmulas dos feitiços de invocador (~9 MB): também em segundo plano.
    patch.sharedBin().then((bin) => {
      if (this.env !== env) return;
      env.sharedBin = bin; env.sharedBinReady = true;
      this.renderView();
    });
    // Campeões que não existem neste patch voltam para o padrão.
    for (const k of ['A', 'B']) if (!champList[this.state[k].champ]) this.state[k].champ = DEFAULT_STATE[k].champ in champList ? DEFAULT_STATE[k].champ : Object.keys(champList)[0];
    await this.panel.loadModels();
    const cdBase = await patch.cdBase();
    this.status(`Data Dragon ${ver} · CommunityDragon ${cdBase}${perksBin ? '' : ' (sem dados internos de runas)'}`);
    this.renderView();
  }

  async model(id) {
    const key = `${this.env.patch.ver}:${id}`;
    if (!this.models.has(key)) this.models.set(key, loadChampionModel(this.env.patch, id));
    return this.models.get(key);
  }

  async setChampion(sideKey, id) {
    this.state[sideKey].champ = id; this.state[sideKey].buffsOn = []; this.state[sideKey].inter = {};
    this.panel.sides[sideKey] = { model: await this.model(id) };
    this.show('panel');
    this.saveAndRender();
  }

  show(view) {
    this.view = view;
    $$('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
    this.renderView();
  }

  renderView() {
    if (!this.env) return;
    try {
      if (this.view === 'panel') this.panel.render();
      else if (this.view === 'champs') this.champs.render();
      else if (this.view === 'items') this.items.render();
      else if (this.view === 'runes') this.runes.render();
      else if (this.view === 'updates') { if (!this.updates.rendered) { this.updates.rendered = true; this.updates.render(); } }
      else if (this.view === 'about') {
        $('#view-about').innerHTML = aboutHTML(this.env);
        this.env.patch.cdBase().then((b) => { const el = $('#cd-base'); if (el) el.textContent = b; });
      }
    } catch (e) {
      console.error(e);
      $(`#view-${this.view}`).innerHTML = `<div class="notice">Erro ao montar esta tela: ${esc(e.message)}</div>`;
    }
  }
}

new App().init();
