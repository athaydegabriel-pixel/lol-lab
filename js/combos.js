// Combos sugeridos (3 cenários por campeão), montados a partir das habilidades e do dano de cada uma.
// Um campeão pode ter combos escritos à mão no cadastro (formulas/*.json → champions.X.combos).
import { overview } from './engine.js';

/** Ação principal de cada tecla: a de maior dano isolado (sem ações que dependem de outra). */
function mainBySlot(side, other, settings) {
  const rows = overview(side, other, settings, 'exp').filter((r) => r.action.kind === 'ability');
  const best = {};
  for (const r of rows) {
    const s = r.action.slot;
    if (!best[s] || r.final > best[s].final) best[s] = { id: r.action.id, final: r.final, slot: s };
  }
  return best;
}

const step = (actor, actionId, extra = {}) => ({ actor, actionId, reps: 1, crit: 'exp', onHit: true, ...extra });

/**
 * Três cenários: troca curta, all-in (explosão) e luta longa.
 * Interações (E da Illaoi, R do Mordekaiser/Sylas) entram no começo, e os golpes seguintes miram o espírito quando existe.
 */
export function comboPresets(side, other, actor, settings, reg) {
  const custom = reg?.combos;
  if (Array.isArray(custom) && custom.length) {
    return custom.map((c) => ({ id: c.id, label: c.label, desc: c.desc, steps: c.steps.map((x) => step(actor, x.id, x.opts || {})) }));
  }
  const best = mainBySlot(side, other, settings);
  const basics = ['Q', 'W', 'E'].map((s) => best[s]).filter(Boolean).sort((a, b) => b.final - a.final);
  const ult = best.R;
  const specials = side.actions.filter((a) => a.kind === 'special' && !a.needs);
  const spirit = specials.find((a) => a.trigger === 'spirit');
  const opener = specials.filter((a) => ['steal', 'usurp', 'spirit'].includes(a.trigger));
  const ign = side.actions.find((a) => a.id === 'sum:SummonerDot');
  const tgt = spirit ? { target: 'spirit' } : {};
  const AA = (n = 1) => step(actor, 'AA', { reps: n, ...tgt });
  const ab = (b, ex = {}) => step(actor, b.id, { ...tgt, ...ex });

  const trade = [...(spirit ? [step(actor, spirit.id)] : []), ...(basics[0] ? [ab(basics[0])] : []), AA(1), ...(basics[1] ? [ab(basics[1])] : []), AA(1)];
  const allin = [
    ...opener.filter((a) => a.trigger !== 'usurp').map((a) => step(actor, a.id)),
    ...['Q', 'W', 'E'].map((s) => best[s]).filter(Boolean).map((b) => ab(b)),
    AA(2),
    ...(ult ? [ab(ult)] : []),
    ...(ign ? [step(actor, ign.id)] : []),
    AA(1),
  ];
  const long = [
    ...opener.filter((a) => a.trigger !== 'usurp').map((a) => step(actor, a.id)),
    AA(2), ...basics.map((b) => ab(b)), AA(3), ...(ult ? [ab(ult)] : []), ...basics.slice(0, 2).map((b) => ab(b)), AA(3),
    ...(ign ? [step(actor, ign.id)] : []),
  ];
  return [
    { id: 'trade', label: 'Troca curta', desc: 'Duas habilidades de maior dano intercaladas com ataques: a troca típica de rota.', steps: trade },
    { id: 'allin', label: 'All-in', desc: 'Todas as habilidades, ultimate e Incendiar (se tiver): explosão para abater.', steps: allin },
    { id: 'long', label: 'Luta longa', desc: 'Luta de ~8 s: habilidades duas vezes (recargas curtas) e vários ataques básicos.', steps: long },
  ];
}
