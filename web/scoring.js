/* Custom league scoring (#scoring): set your league's points for every stat, and with "Custom" picked
   in the top bar every fantasy number on the site uses them (rankings, projections, start or sit,
   waivers, trades, player pages, history, draft kit...). Rules are saved in this browser only
   (fumbull.scoring). Presets, plus a copy of a linked Sleeper league's scoring. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const PA = ['0', '1-6', '7-13', '14-20', '21-27', '28-34', '35+'];
const GROUPS = [
  ['Passing', [['pyd', 'Per passing yard', 0.01], ['ptd', 'Passing TD', 1], ['int', 'Interception thrown', 1]]],
  ['Rushing', [['ryd', 'Per rushing yard', 0.01], ['rtd', 'Rushing TD', 1]]],
  ['Receiving', [['rec', 'Per catch', 0.25], ['reyd', 'Per receiving yard', 0.01], ['retd', 'Receiving TD', 1], ['tep', 'Extra per catch for TEs (TE premium)', 0.25], ['rbrec', 'Extra per catch for RBs', 0.25]]],
  ['Other', [['fl', 'Fumble lost', 1]]],
  ['Kicking', [['fg0', 'Field goal, 0-39 yards', 1], ['fg40', 'Field goal, 40-49', 1], ['fg50', 'Field goal, 50+', 1], ['xp', 'Extra point made', 1], ['fgmiss', 'Field goal missed', 1], ['xpmiss', 'Extra point missed', 1]]],
  ['Team defense (D/ST)', [['dsk', 'Sack', 0.5], ['dint', 'Interception', 1], ['fr', 'Fumble recovery', 1], ['sfty', 'Safety', 1], ['blk', 'Blocked kick', 1], ['dtd', 'Defense or return TD', 1]]]
];
const PRESETS = {
  ppr: ['PPR', {}],
  half: ['Half PPR', { rec: 0.5 }],
  std: ['Standard', { rec: 0 }],
  six: ['6-point passing TDs', { ptd: 6 }],
  tep: ['TE premium', { tep: 0.5 }],
  sf: ['Pass-heavy (6 pt TD, 0.05 a yard)', { ptd: 6, pyd: 0.05 }]
};
let msg = '';

// Sleeper's scoring_settings -> Fumbull's rules (missing keys keep Fumbull's defaults)
function fromSleeper(s) {
  const o = {}, put = (k, v) => { if (typeof v === 'number') o[k] = v; };
  put('pyd', s.pass_yd); put('ptd', s.pass_td); put('int', s.pass_int); put('ryd', s.rush_yd); put('rtd', s.rush_td);
  put('rec', s.rec); put('reyd', s.rec_yd); put('retd', s.rec_td); put('fl', s.fum_lost); put('tep', s.bonus_rec_te); put('rbrec', s.bonus_rec_rb);
  put('fg0', s.fgm_30_39 ?? s.fgm_20_29); put('fg40', s.fgm_40_49); put('fg50', s.fgm_50p ?? s.fgm_50_59); put('xp', s.xpm); put('fgmiss', s.fgmiss); put('xpmiss', s.xpmiss);
  put('dsk', s.sack); put('dint', s.int); put('fr', s.fum_rec); put('sfty', s.safe); put('blk', s.blk_kick); put('dtd', s.def_td ?? s.def_st_td);
  const pa = ['pts_allow_0', 'pts_allow_1_6', 'pts_allow_7_13', 'pts_allow_14_20', 'pts_allow_21_27', 'pts_allow_28_34', 'pts_allow_35p'].map((k, i) => typeof s[k] === 'number' ? s[k] : F.SC_DEF.pa[i]);
  o.pa = pa;
  return o;
}
const saved = () => F.store.get('scoring', {});
const diff = () => { const c = F.SCU, d = F.SC_DEF, o = {}; for (const k in d) if (JSON.stringify(c[k]) !== JSON.stringify(d[k])) o[k] = c[k]; return o; };

function preview() {
  const old = F.fmt, D = F.D, top = D.players.filter(p => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) && p.wk.length >= 3);
  const cust = p => p.wk.reduce((a, w) => a + (F.fmt === 'custom' ? F.pts(w) : 0), 0);
  if (old !== 'custom') return '';
  const rows = top.map(p => ({ p, c: cust(p) / p.wk.length, r: p.wk.reduce((a, w) => a + (w.ppr || 0), 0) / p.wk.length })).sort((a, b) => b.c - a.c).slice(0, 12);
  const rk = new Map(top.map(p => [p.id, p.wk.reduce((a, w) => a + (w.ppr || 0), 0) / p.wk.length]).sort((a, b) => b[1] - a[1]).map(([id], i) => [id, i + 1]));
  return `<div class="card flush scroll"><h2>Top 12 with your rules</h2><table><thead><tr><th>#</th><th class="l">Player</th><th>Pos</th><th>Custom per game</th><th>PPR per game</th><th>PPR rank</th></tr></thead><tbody>${rows.map((x, i) => `<tr><td>${i + 1}</td><td class="l">${F.pLink(x.p)}</td><td>${esc(x.p.pos)}</td><td><b>${F.f1(x.c)}</b></td><td>${F.f1(x.r)}</td><td>${rk.get(x.p.id)}</td></tr>`).join('')}</tbody></table><p class="note">Skill players with 3 or more games, this season.</p></div>`;
}

function view() {
  const c = F.SCU, on = F.fmt === 'custom', sl = F.SL;
  const field = ([k, l, st]) => `<label class="sc-f"><span>${esc(l)}</span><input type="number" step="${st}" inputmode="decimal" data-sc="${k}" value="${c[k]}" aria-label="${esc(l)} points"></label>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Custom scoring</h1>
    <p>Enter your league's points for each stat. With <b>Custom</b> picked in the scoring menu at the top, every fantasy number on Fumbull uses these rules: rankings, projections, start or sit, waivers, trades, player pages, history and the draft kit.</p>
    <p class="mt pl-links">${on ? '<span class="btn on" aria-current="true">✓ Custom scoring is on</span>' : '<button class="btn on" data-scon>Use custom scoring</button>'} ${on ? `<button class="btn" data-scoff="ppr">Back to PPR</button>` : ''}</p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card"><h2>Start from</h2><div class="pl-links sc-pre">${Object.entries(PRESETS).map(([k, [l]]) => `<button class="btn ghost" data-scpre="${k}">${esc(l)}</button>`).join('')}${sl?.sc ? `<button class="btn" data-scsl>Copy ${esc(sl.lname)} (Sleeper)</button>` : ''}</div>
      <p class="note">${sl?.sc ? 'Your linked Sleeper league\'s scoring can be copied in one click.' : 'Link your Sleeper league in the <a href="#fantasy">Fantasy hub</a> to copy its scoring in one click.'}${msg ? ` <b role="status">${esc(msg)}</b>` : ''}</p></div>
    <div class="sc-grid">${GROUPS.map(([g, fs]) => `<fieldset class="card sc-card"><legend><h2>${esc(g)}</h2></legend>${fs.map(field).join('')}${g.startsWith('Team') ? `<p class="sc-sub">Points allowed</p><div class="sc-pa">${PA.map((l, i) => `<label class="sc-f"><span>${l}</span><input type="number" step="1" inputmode="decimal" data-scpa="${i}" value="${c.pa[i]}" aria-label="Points for allowing ${l} points"></label>`).join('')}</div>` : ''}</fieldset>`).join('')}</div>
    <p class="mt pl-links"><button class="btn ghost" data-screset>Reset to the defaults</button></p>
    <div id="sc-prev">${preview()}</div>
    <p class="note">Saved in this browser only (no cookies). Not counted: bonuses for big games, first downs, return yards and individual defensive players. Two-point conversions and kick return TDs count the standard way. Phone alerts use the closest of PPR, half or standard.</p>
  </div></section>`;
}

let t = null;
document.addEventListener('input', e => {
  if (location.hash !== '#scoring') return;
  const i = e.target; if (!('sc' in i.dataset) && !('scpa' in i.dataset)) return;
  const v = parseFloat(i.value); if (!Number.isFinite(v)) return;
  const o = { ...saved() };
  if ('scpa' in i.dataset) { o.pa = [...(o.pa || F.SC_DEF.pa)]; o.pa[+i.dataset.scpa] = v; } else o[i.dataset.sc] = v;
  F.scoringSet(o);
  clearTimeout(t); t = setTimeout(() => {
    const key = 'sc' in i.dataset ? `[data-sc="${i.dataset.sc}"]` : `[data-scpa="${i.dataset.scpa}"]`;
    if (F.fmt !== 'custom') { F.setFmt('custom'); document.querySelector(key)?.focus(); return; }
    const pv = document.getElementById('sc-prev'); if (pv) pv.innerHTML = preview();
  }, 400);
});
document.addEventListener('click', e => {
  if (location.hash !== '#scoring') return;
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset; msg = '';
  if ('scon' in d) { if (!localStorage.getItem('fumbull.scoring')) F.scoringSet({}); return F.setFmt('custom'); }
  if ('scoff' in d) return F.setFmt(d.scoff);
  if ('scpre' in d) { F.scoringSet({ ...PRESETS[d.scpre][1] }); msg = `Loaded ${PRESETS[d.scpre][0]}.`; return F.setFmt('custom'); }
  if ('scsl' in d) { F.scoringSet(fromSleeper(F.SL.sc)); msg = `Copied ${F.SL.lname}'s scoring.`; return F.setFmt('custom'); }
  if ('screset' in d) { F.scoringSet({}); msg = 'Back to the defaults (PPR).'; F.route(true); }
});

F.pages.push({ id: 'scoring', match: h => h === 'scoring', nav: 'fantasy', need: null, view });
F.search.push(q => /scor|custom|te premium|league rules/.test(q) ? [{ href: '#scoring', l: 'Custom scoring', s: 'Use your league\'s scoring everywhere' }] : []);
}
