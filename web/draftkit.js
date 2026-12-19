/* Draft kit for 2027 fantasy drafts (#draft): rankings with tiers, a printable cheat sheet, and a draft day helper
   (mark picks as they happen in your real draft; the full mock draft against bots is mockdraft.js).
   Built in the browser from this season's points (players.json) and last season's (data/history/trends.json),
   with a simple age curve. Value over replacement (VOR) sets the overall order; tiers break where the
   projected points drop off. League size and scoring come from the page (scoring from the top bar).
   Saved in this browser: fumbull.dk (settings, crossed-off players, mock draft picks). */
{
const F = window.Fumbull;
const SEASON_NEXT = () => F.D.meta.season + 1;
let TR = null, trBusy = null;
const trLoad = () => trBusy ||= F.trLoad().then(d => (TR = d));
const S = Object.assign({ tab: 'rank', teams: 12, slot: 1, pos: 'ALL', crossed: [], picks: [] }, F.store.get('dk', {}));
const save = () => F.store.set('dk', S);
const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
// starters per team for replacement level: 1 QB, 2 RB, 2 WR, 1 TE, 1 flex (counted as half RB, half WR), 1 K, 1 DEF, plus bench depth
const REP0 = { QB: 1.2, RB: 3, WR: 3.5, TE: 1.2, K: 1, DEF: 1 };
// superflex: about two QBs start per team, so the replacement QB is much deeper
const repOf = () => F.sf() ? { ...REP0, QB: 2.2 } : REP0;

// last season's points per game in the chosen format, from trends.json
function lastSeason(id) {
  const r = TR?.players[id]; if (!r) return null;
  const ix = Object.fromEntries(TR.cols.map((c, i) => [c, i + 2])), last = r[2].filter(x => x[0] === F.D.meta.season - 1).pop();
  if (!last || !last[ix.games]) return null;
  const std = last[ix.fantasy_points], ppr = last[ix.fantasy_points_ppr], rec = last[ix.receptions];
  const fp = F.fpOf(std, ppr, rec, F.fmt === 'custom' ? Object.fromEntries(TR.cols.map(c => [c, last[ix[c]]])) : null, F.D.P[id]?.pos);
  return { g: last[ix.games], ppg: fp / last[ix.games] };
}
// simple age curve for next season (age next September)
const ageF = (pos, age) => {
  if (!age) return 1;
  const a = age + 1, peak = { QB: 36, RB: 27, WR: 30, TE: 31 }[pos];
  if (!peak) return 1;
  if (a <= 23) return 1.05;
  return a <= peak ? 1 : Math.max(0.7, 1 - 0.08 * (a - peak));
};

let BOARD = null, boardKey = '';
function board() {
  const key = F.fmt + S.teams + (TR ? 1 : 0) + (F.sf() ? 'sf' : '');
  if (BOARD && boardKey === key) return BOARD;
  const rows = [];
  for (const p of F.D.players) {
    if (!POS.includes(p.pos)) continue;
    const g = p.wk.length, cur = g ? F.ppg(p) : 0, prev = ['K', 'DEF'].includes(p.pos) ? null : lastSeason(p.id);
    const wCur = g, wPrev = prev ? prev.g * 0.5 : 0;
    if (wCur + wPrev < 4) continue;
    const ppg = (cur * wCur + (prev ? prev.ppg * wPrev : 0)) / (wCur + wPrev);
    const af = ageF(p.pos, +p.age || 0);
    rows.push({ p, pos: p.pos, ppg: ppg * af, proj: ppg * af * 17, cur, prev: prev?.ppg, af, g });
  }
  for (const pos of POS) {
    const list = rows.filter(r => r.pos === pos).sort((a, b) => b.proj - a.proj);
    const rep = list[Math.min(list.length - 1, Math.round(repOf()[pos] * S.teams) - 1)]?.proj || 0;
    list.forEach((r, i) => { r.prank = i + 1; r.vor = r.proj - rep; });
    // tiers: a new tier starts where the drop to the next player is well above the typical drop near the top
    const top = list.slice(0, Math.round(repOf()[pos] * S.teams * 1.5));
    const gaps = top.slice(1).map((r, i) => top[i].proj - r.proj), typ = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
    let tier = 1; list.forEach((r, i) => { if (i && tier < 9 && list[i - 1].proj - r.proj > Math.max(typ * 1.8, 6) && i < top.length) tier++; r.tier = i < top.length ? tier : null; });
  }
  rows.sort((a, b) => b.vor - a.vor);
  rows.forEach((r, i) => { r.rank = i + 1; });
  boardKey = key;
  return (BOARD = rows);
}

const { esc } = F;
const crossed = id => S.crossed.includes(id) || S.picks.includes(id);
const settings = () => `<div class="controls">
  <label class="small">League size <select id="dk-teams">${[8, 10, 12, 14, 16].map(n => `<option ${S.teams === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <span class="small mute">Scoring: <b>${F.FMT[F.fmt]}</b> (change it in the top bar)</span></div>`;

function rankTab(B) {
  const list = B.filter(r => S.pos === 'ALL' || r.pos === S.pos).slice(0, 250);
  return `${settings()}<div class="controls">${F.seg('dkpos', ['ALL', ...POS], S.pos, 'Position')}</div>
  <div class="card flush scroll"><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th>Tier</th><th>Team</th><th>Age in ${SEASON_NEXT()}</th><th>${F.D.meta.season} per game</th><th>${F.D.meta.season - 1} per game</th><th>${SEASON_NEXT()} proj</th><th>Value</th></tr></thead>
  <tbody>${list.map(r => `<tr class="${crossed(r.p.id) ? 'dk-x' : ''}"><td>${S.pos === 'ALL' ? r.rank : r.prank}</td><td class="l stk">${F.pLink(r.p)}</td><td>${esc(r.pos)}${r.prank}</td><td>${r.tier ? `<span class="dk-t t${Math.min(r.tier, 6)}">${r.tier}</span>` : ''}</td><td>${F.tLink(r.p.team)}</td><td>${r.p.age ? +r.p.age + 1 : '–'}</td><td>${F.f1(r.cur)}</td><td>${r.prev != null ? F.f1(r.prev) : '–'}</td><td><b>${Math.round(r.proj)}</b></td><td>${Math.round(r.vor)}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">${SEASON_NEXT()} projection: points per game from ${F.D.meta.season} and ${F.D.meta.season - 1} (last season counts half), weighted by games played, times 17 games, adjusted for age next season (a small bump for players 23 and under, a decline past each position's typical peak). Value is points over a replacement-level starter in a ${S.teams}-team league, which sets the overall order. Rookies and free-agent moves aren't in yet; we'll refresh this when ${SEASON_NEXT()} rosters settle. Average draft position (ADP) isn't included yet: Sleeper's public API doesn't offer it, and there's no real ADP for ${SEASON_NEXT()} until summer mock drafts start.</p>`;
}

function sheetTab(B) {
  const col = pos => { const list = B.filter(r => r.pos === pos && r.tier); let t = 0;
    return `<div class="dk-col"><h3>${pos}</h3>${list.map(r => `${r.tier !== t ? `<div class="dk-th">Tier ${t = r.tier}</div>` : ''}<button class="dk-pl${crossed(r.p.id) ? ' x' : ''}" data-dkx="${esc(r.p.id)}" aria-pressed="${crossed(r.p.id)}"><span>${r.prank}. ${esc(r.p.name)}</span><small>${esc(r.p.team)} · ${Math.round(r.proj)}</small></button>`).join('')}</div>`; };
  return `${settings()}<div class="controls"><button class="btn" data-dkprint>Print</button><button class="btn" data-dkclear>Clear crossed-off</button><span class="small mute">Tap a player to cross them off as they're drafted.</span></div>
  <div class="card dk-sheet"><h2 class="dk-ph">Fumbull ${SEASON_NEXT()} cheat sheet · ${F.FMT[F.fmt]} · ${S.teams} teams</h2><div class="dk-cols">${['QB', 'RB', 'WR', 'TE'].map(col).join('')}</div><div class="dk-cols two">${['K', 'DEF'].map(col).join('')}</div></div>`;
}

function mockTab(B) {
  const N = S.teams, n = S.picks.length, rounds = 16, total = N * rounds;
  const teamOf = i => { const rd = Math.floor(i / N), k = i % N; return rd % 2 ? N - k : k + 1; };
  const mine = S.picks.filter((_, i) => teamOf(i) === S.slot).map(id => B.find(r => r.p.id === id)).filter(Boolean);
  const have = Object.fromEntries(POS.map(p => [p, mine.filter(r => r.pos === p).length]));
  const rd = Math.floor(n / N) + 1, onClock = n < total ? teamOf(n) : null, mineNow = onClock === S.slot;
  const need = r => { const h = have[r.pos];
    if (['K', 'DEF'].includes(r.pos)) return rd < 14 ? 0.05 : h ? 0.1 : 1.5;
    if ((r.pos === 'QB' || r.pos === 'TE') && h >= 1) return h >= 2 ? 0.1 : 0.4;
    if (r.pos === 'RB' && h >= 5) return 0.5; if (r.pos === 'WR' && h >= 6) return 0.5; return 1; };
  const avail = B.filter(r => !S.picks.includes(r.p.id));
  const recs = [...avail].sort((a, b) => b.vor * need(b) - a.vor * need(a)).slice(0, 3);
  const list = avail.filter(r => S.pos === 'ALL' || r.pos === S.pos).slice(0, 40);
  const nextMine = (() => { for (let i = n; i < total; i++) if (teamOf(i) === S.slot) return i; return null; })();
  return `${settings()}<div class="controls"><label class="small">Your pick <select id="dk-slot">${Array.from({ length: N }, (_, i) => `<option ${S.slot === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
    <button class="btn" data-dkundo ${n ? '' : 'disabled'}>Undo last pick</button><button class="btn" data-dkreset>Start over</button></div>
  <div class="grid2">
    <div class="card"><h2>${onClock ? `Round ${rd}, pick ${n % N + 1}: ${mineNow ? '<span class="dk-you">you\'re on the clock</span>' : `team ${onClock}`}` : 'Draft complete'}</h2>
      <p class="mute small">${onClock && !mineNow && nextMine != null ? `Your next pick is overall #${nextMine + 1}, ${nextMine - n} pick${nextMine - n > 1 ? 's' : ''} away. Mark other teams' picks as they happen, or let the auto-pick stand in for them.` : 'Snake draft, 16 rounds.'}</p>
      ${onClock ? `<h3>${mineNow ? 'Fumbull suggests' : 'Best available'}</h3><ol class="dk-recs">${recs.map(r => `<li>${F.pLink(r.p)} <span class="mute small">${esc(r.pos)}${r.prank} · ${Math.round(r.proj)} proj${r.tier ? ` · tier ${r.tier}` : ''}</span> <button class="btn" data-dkpick="${esc(r.p.id)}">Draft</button></li>`).join('')}</ol>
      ${mineNow ? '' : `<button class="btn" data-dkauto>Auto-pick for team ${onClock}</button> <button class="btn" data-dkautoto>Auto-pick until my turn</button>`}` : ''}</div>
    <div class="card"><h2>Your team (pick ${S.slot})</h2>${mine.length ? `<ul class="mt-list">${mine.map(r => `<li>${esc(r.pos)} · ${F.pLink(r.p)} <span class="mute small">${Math.round(r.proj)} proj</span></li>`).join('')}</ul><p class="small mute">${POS.map(p => `${p} ${have[p]}`).join(' · ')}</p>` : '<p class="mute">No picks yet.</p>'}</div>
  </div>
  <div class="controls">${F.seg('dkpos', ['ALL', ...POS], S.pos, 'Position')}</div>
  <div class="card flush scroll"><table><thead><tr><th>#</th><th class="l stk">Available</th><th>Pos</th><th>Tier</th><th>Proj</th><th></th></tr></thead><tbody>${list.map(r => `<tr><td>${r.rank}</td><td class="l stk">${F.pLink(r.p)} <span class="mute small">${esc(r.p.team)}</span></td><td>${esc(r.pos)}${r.prank}</td><td>${r.tier || ''}</td><td>${Math.round(r.proj)}</td><td>${onClock ? `<button class="btn" data-dkpick="${esc(r.p.id)}">Draft</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">Auto-picks take the best value with a little positional sense (one QB and one TE early, kickers and defenses in the last rounds). Saved in this browser.</p>`;
}

function draftView() {
  const B = board(), tabs = { rank: 'Rankings and tiers', sheet: 'Cheat sheet', mock: 'Draft day helper' };
  const body = S.tab === 'sheet' ? sheetTab(B) : S.tab === 'mock' ? mockTab(B) : rankTab(B);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a>${F.modeBar('redraft')}<h1>${SEASON_NEXT()} draft kit</h1><p>Early rankings and tiers for ${SEASON_NEXT()} fantasy drafts, a printable cheat sheet, and a draft day helper, in ${F.FMT[F.fmt]} scoring. Built from this season and last, so rookies and offseason moves come later. Dynasty or keeper league? See the <a href="#dynasty">dynasty and keeper tools</a>.</p><p class="mt pl-links"><a class="btn on" href="#mockdraft"><span class="bi" aria-hidden="true">🤖</span>Mock draft against bots</a></p></div></section>
  <section class="sec"><div class="wrap"><div class="tabs" role="tablist">${Object.entries(tabs).map(([k, v]) => `<button role="tab" aria-selected="${S.tab === k}" data-dktab="${k}" class="${S.tab === k ? 'on' : ''}">${v}</button>`).join('')}</div>${body}</div></section>`;
}

// auto-pick for whoever is on the clock: best value with the same positional sense as the suggestions
function autoPick() {
  const B = board(), N = S.teams, n = S.picks.length, rd = Math.floor(n / N) + 1;
  const teamOf = i => { const r = Math.floor(i / N), k = i % N; return r % 2 ? N - k : k + 1; };
  const t = teamOf(n), have = {}; S.picks.forEach((id, i) => { if (teamOf(i) === t) { const r = B.find(x => x.p.id === id); if (r) have[r.pos] = (have[r.pos] || 0) + 1; } });
  const w = r => ['K', 'DEF'].includes(r.pos) ? (rd >= 14 && !have[r.pos] ? 1.5 : 0.01) : (r.pos === 'QB' || r.pos === 'TE') && have[r.pos] ? 0.2 : 1;
  const best = B.filter(r => !S.picks.includes(r.p.id)).sort((a, b) => b.vor * w(b) - a.vor * w(a))[0];
  if (best) S.picks.push(best.p.id);
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-dktab],[data-dkpos],[data-dkx],[data-dkpick],[data-dkundo],[data-dkreset],[data-dkauto],[data-dkautoto],[data-dkclear],[data-dkprint]');
  if (!t || !location.hash.startsWith('#draft')) return;
  const d = t.dataset;
  if (d.dkprint !== undefined) { window.print(); return; }
  if (d.dktab) S.tab = d.dktab;
  else if (d.dkpos) S.pos = d.dkpos;
  else if (d.dkx) S.crossed = S.crossed.includes(d.dkx) ? S.crossed.filter(x => x !== d.dkx) : [...S.crossed, d.dkx];
  else if (d.dkpick) { if (!S.picks.includes(d.dkpick)) S.picks.push(d.dkpick); }
  else if (d.dkundo !== undefined) S.picks.pop();
  else if (d.dkreset !== undefined) S.picks = [];
  else if (d.dkclear !== undefined) S.crossed = [];
  else if (d.dkauto !== undefined) autoPick();
  else if (d.dkautoto !== undefined) { const N = S.teams; let guard = 0;
    while (guard++ < 400 && S.picks.length < N * 16) { const i = S.picks.length, r = Math.floor(i / N), k = i % N; if ((r % 2 ? N - k : k + 1) === S.slot) break; autoPick(); } }
  save(); F.route(true);
});
document.addEventListener('change', e => {
  if (e.target.id === 'dk-teams') { S.teams = +e.target.value; S.slot = Math.min(S.slot, S.teams); S.picks = []; save(); F.route(true); }
  if (e.target.id === 'dk-slot') { S.slot = +e.target.value; save(); F.route(true); }
});

// shared with the dynasty tools (dynasty.js): the board for a league size, and the loader for last season's numbers
F.draftBoard = teams => { const keep = S.teams; S.teams = teams || keep; const b = board(); S.teams = keep; return b; };
F.draftLoad = () => TR ? null : trLoad();
F.pages.push({ id: 'draft', match: h => h === 'draft', nav: 'fantasy', need: () => TR ? null : trLoad(), view: draftView });
F.search.push(q => /draft|cheat|mock|tier|rank/.test(q) ? [{ href: '#draft', l: `${SEASON_NEXT()} draft kit`, s: 'Rankings, tiers, cheat sheet, draft day helper' }] : []);
}
