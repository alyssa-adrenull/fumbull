/* Incoming rookies (Dynasty → Incoming rookies) and the NFL Draft tracker (#nfldraft).
   Prospects: this season's FBS producers at QB, RB, WR, and TE who are draft eligible (juniors and older, from the
   class year in data/cfb/players.json), ranked by fantasy production. "Declared" comes from data/declared.json,
   filled by hand from the NFL's official underclassmen list (late January). Once the draft starts,
   data/nfldraft.json (scripts/build_nfldraft.py, every 10 minutes during the draft) adds each player's NFL team
   and pick, and the board follows draft order. The rookie mock draft is a fantasy rookie draft on that board.
   Saved in this browser: fumbull.rk27 (mock settings and picks). */
{
const F = window.Fumbull, { esc } = F;
const POS = ['QB', 'RB', 'WR', 'TE'];
const R = Object.assign({ view: 'board', pos: 'ALL', teams: 12, slot: 1, rounds: 3, picks: [] }, F.store.get('rk27', {}));
const save = () => F.store.set('rk27', R);
let C = null, DR = null, DEC = null, busy = null;
const getj = n => F.getJSON(n);
const load = () => busy ||= Promise.all([getj('cfb/players.json'), getj('cfb/teams.json'), getj('nfldraft.json'), getj('declared.json')])
  .then(([p, t, d, dec]) => { C = { p: p || { cats: {}, players: [] }, T: Object.fromEntries((t || []).map(x => [x.id, x])) }; DR = d || { picks: [] }; DEC = dec || { ids: [], names: [] }; });
const CLS = { 1: 'Fr', 2: 'So', 3: 'Jr', 4: 'Sr', 5: '5th' };
const YEAR = () => F.D.meta.season + 1;

function board() {
  const cats = C.p.cats, ix = c => Object.fromEntries((cats[c] || []).map((k, i) => [k, i]));
  const g = (st, c, k) => st[c]?.[ix(c)[k]] || 0;
  const rec = F.fmt === 'ppr' ? 1 : F.fmt === 'half' ? 0.5 : F.fmt === 'custom' ? (F.SCU?.rec ?? 1) : 0;
  const pts = st => g(st, 'passing', 'YDS') / 25 + g(st, 'passing', 'TD') * 4 - g(st, 'passing', 'INT') * 2 + g(st, 'rushing', 'YDS') / 10 + g(st, 'rushing', 'TD') * 6 + g(st, 'receiving', 'REC') * rec + g(st, 'receiving', 'YDS') / 10 + g(st, 'receiving', 'TD') * 6;
  const drafted = Object.fromEntries((DR.picks || []).map(p => [String(p[7]), p]));
  const decIds = new Set((DEC.ids || []).map(String)), decNames = new Set((DEC.names || []).map(s => s.toLowerCase()));
  const hasCls = C.p.players.some(p => p[5] != null);
  let rows = C.p.players.filter(p => POS.includes(p[2]) && (!hasCls || p[5] >= 3 || drafted[String(p[0])])).map(p => ({
    id: String(p[0]), name: p[1], pos: p[2], team: C.T[p[3]], cls: p[5], st: p[4], pts: pts(p[4]),
    pick: drafted[String(p[0])], dec: decIds.has(String(p[0])) || decNames.has(p[1].toLowerCase()),
  })).filter(r => r.pts >= 60 || r.pick);
  // players picked in the draft whom the college stats don't cover (FCS, or no fantasy stats) still show
  const seen = new Set(rows.map(r => r.id));
  for (const p of DR.picks || []) if (POS.includes(p[5]) && !seen.has(String(p[7]))) rows.push({ id: String(p[7]), name: p[4], pos: p[5], team: { school: p[6] }, pts: 0, pick: p, dec: true });
  // cross-position value: production against the best at the position, with position weights (QBs count more in superflex)
  const top = Object.fromEntries(POS.map(ps => [ps, Math.max(1, ...rows.filter(r => r.pos === ps).map(r => r.pts))]));
  const W = { QB: F.sf() ? 1 : 0.72, RB: 1, WR: 1, TE: 0.75 };
  rows.forEach(r => { r.prod = r.pts / top[r.pos] * 100 * W[r.pos]; r.v = r.pick ? Math.max(0, 100 - r.pick[0] * 0.35) * 0.65 + r.prod * 0.35 : r.prod; });
  const started = (DR.picks || []).length > 0;
  rows.sort((a, b) => started && !!b.pick - !!a.pick ? !!b.pick - !!a.pick : b.v - a.v);
  return { rows, started, hasCls };
}

const line = r => { const g = (c, k) => { const ix = (C.p.cats[c] || []).indexOf(k); return ix < 0 ? 0 : r.st?.[c]?.[ix] || 0; };
  return !r.st ? '' : r.pos === 'QB' ? `${g('passing', 'YDS')} pass yds, ${g('passing', 'TD')} TD, ${g('rushing', 'YDS')} rush yds` : r.pos === 'RB' ? `${g('rushing', 'YDS')} rush yds, ${g('rushing', 'TD')} TD, ${g('receiving', 'REC')} rec` : `${g('receiving', 'REC')} rec, ${g('receiving', 'YDS')} yds, ${g('receiving', 'TD')} TD`; };
const who = r => `${r.team?.id ? `<a href="#prospect-${esc(r.id)}">${F.nm(r.name)}</a>` : F.nm(r.name)}${r.dec ? ' <span class="pill good">Declared</span>' : ''}`;
const school = r => r.team?.id ? `<a href="#college-t-${r.team.id}">${esc(r.team.school)}</a>` : esc(r.team?.school || '');
const nflPick = p => p ? `${F.tLink(p[3])} <span class="mute small">Rd ${p[1]}, #${p[0]}</span>` : '<span class="mute">–</span>';

function boardView(B) {
  const list = B.rows.filter(r => R.pos === 'ALL' || r.pos === R.pos).slice(0, 150);
  return `<div class="card flush scroll"><h2>${YEAR()} rookie big board</h2><table><thead><tr><th>#</th><th class="l stk">Prospect</th><th>Pos</th><th class="l">School</th><th>Class</th><th class="l">${YEAR() - 1} season</th><th>Fantasy pts</th><th class="l">NFL team</th><th>Value</th></tr></thead><tbody>
    ${list.map((r, i) => `<tr><td>${i + 1}</td><td class="l stk">${who(r)}</td><td>${r.pos}</td><td class="l">${school(r)}</td><td>${CLS[r.cls] || '–'}</td><td class="l small">${esc(line(r))}</td><td>${r.pts ? F.f1(r.pts) : '–'}</td><td class="l">${nflPick(r.pick)}</td><td><b>${F.f1(r.v)}</b></td></tr>`).join('') || '<tr><td colspan="9" class="empty">No prospects yet. College stats load with the next college data update.</td></tr>'}</tbody></table>
    <p class="note">${B.hasCls ? 'Draft eligible: juniors, seniors, and fifth-year players. ' : 'Class years arrive with the next college data update; until then every producer is listed. '}Value blends college fantasy production (${F.FMT[F.fmt]}, against the best at the position${F.sf() ? ', superflex' : ''}) and, once the draft starts, draft capital, which takes over the order. "Declared" follows the NFL's official list of underclassmen, published in late January. College data provided by <a href="https://collegefootballdata.com" rel="noopener">CollegeFootballData.com</a>; not official NCAA data.</p></div>`;
}

// fantasy rookie mock draft: you pick on your turn, the other teams take the best available
function mockView(B) {
  const pool = B.rows.slice(0, 120), total = R.teams * R.rounds;
  const owner = n => { const rd = Math.floor(n / R.teams), i = n % R.teams; return rd % 2 ? R.teams - i : i + 1; }; // snake
  const taken = new Set(R.picks);
  // let the others pick until it's your turn
  while (R.picks.length < total && owner(R.picks.length) !== R.slot) { const best = pool.find(r => !taken.has(r.id)); if (!best) break; R.picks.push(best.id); taken.add(best.id); }
  save();
  const byId = Object.fromEntries(pool.map(r => [r.id, r]));
  const mine = R.picks.map((id, n) => ({ n, r: byId[id] })).filter(x => owner(x.n) === R.slot);
  const done = R.picks.length >= total, avail = pool.filter(r => !taken.has(r.id)).slice(0, 40);
  const sel = (k, vals, cur, l) => `<label>${l} <select data-rkset="${k}">${vals.map(v => `<option${v === cur ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`;
  return `<div class="controls">${sel('teams', [8, 10, 12, 14, 16], R.teams, 'Teams')}${sel('slot', Array.from({ length: R.teams }, (_, i) => i + 1), R.slot, 'Your pick')}${sel('rounds', [2, 3, 4, 5], R.rounds, 'Rounds')}<button class="btn sm" data-rkreset>Restart</button></div>
  <div class="grid2"><div class="card flush scroll"><h2>${done ? 'Draft complete' : `Pick ${Math.floor(R.picks.length / R.teams) + 1}.${String(R.picks.length % R.teams + 1).padStart(2, '0')}: you're on the clock`}</h2>
    ${done ? '' : `<table><thead><tr><th class="l">Best available</th><th>Pos</th><th>Value</th><th><span class="vh">Draft</span></th></tr></thead><tbody>${avail.map(r => `<tr><td class="l">${who(r)} <span class="mute small">${school(r)}</span></td><td>${r.pos}</td><td>${F.f1(r.v)}</td><td><button class="btn sm" data-rkpick="${esc(r.id)}">Draft</button></td></tr>`).join('')}</tbody></table>`}</div>
    <div class="stack"><div class="card"><h2>Your rookies</h2>${mine.length ? `<ol>${mine.map(x => `<li>${x.r ? `${who(x.r)} <span class="mute small">${x.r.pos} · pick ${Math.floor(x.n / R.teams) + 1}.${String(x.n % R.teams + 1).padStart(2, '0')}</span>` : ''}</li>`).join('')}</ol>` : '<p class="mute">Your picks show here.</p>'}</div>
    <div class="card flush scroll"><h2>Every pick</h2><table><tbody>${R.picks.map((id, n) => { const r = byId[id]; return `<tr class="${owner(n) === R.slot ? 'me' : ''}"><td>${Math.floor(n / R.teams) + 1}.${String(n % R.teams + 1).padStart(2, '0')}</td><td class="l">${r ? who(r) : ''}</td><td>${r?.pos || ''}</td><td class="l small">Team ${owner(n)}</td></tr>`; }).join('')}</tbody></table></div></div></div>
  <p class="note">A snake rookie draft on the big board above. The other teams take the best value left. Your settings and picks stay in this browser.</p>`;
}

F.incomingTab = () => {
  if (!C) { load().then(() => F.route(true)); return F.loadingHTML ? F.loadingHTML('Loading prospects…') : ''; }
  const B = board();
  return `<div class="controls">${F.seg('rkview', [['board', 'Big board'], ['mock', 'Rookie mock draft']], R.view, 'View')}${R.view === 'board' ? F.seg('rkpos', ['ALL', ...POS], R.pos, 'Position') : ''}</div>
  <p class="small"><a href="#nfldraft">${B.started ? '🔴 Follow the NFL Draft live' : `${YEAR()} NFL Draft tracker and draft order →`}</a></p>
  ${R.view === 'mock' ? mockView(B) : boardView(B)}`;
};

// ---- #nfldraft: the draft as it happens ----
function draftView() {
  const picks = DR.picks || [], y = YEAR();
  const fant = new Set(POS);
  let body;
  if (picks.length) {
    const rds = [...new Set(picks.map(p => p[1]))];
    const list = picks.filter(p => R.pos === 'ALL' || p[5] === R.pos);
    body = `<div class="controls">${F.seg('rkpos', ['ALL', ...POS, 'K'], R.pos, 'Position')}</div>
    ${rds.map(rd => { const ps = list.filter(p => p[1] === rd); return ps.length ? `<div class="card flush scroll"><h2>Round ${rd}</h2><table><thead><tr><th>#</th><th class="l">Team</th><th class="l stk">Player</th><th>Pos</th><th class="l">College</th></tr></thead><tbody>${ps.map(p => `<tr class="${fant.has(p[5]) ? 'me' : ''}"><td>${p[0]}</td><td class="l">${F.tLink(p[3])}</td><td class="l stk">${p[7] ? `<a href="#college-p-${esc(p[7])}">${F.nm(p[4])}</a>` : F.nm(p[4])}</td><td>${esc(p[5])}</td><td class="l">${esc(p[6] || '')}</td></tr>`).join('')}</tbody></table></div>` : ''; }).join('')}
    <p class="note">Picks from CollegeFootballData.com, checked every 10 minutes during the draft (last ${esc((DR.updated || '').replace('T', ' ').replace('Z', ' UTC'))}). Highlighted: fantasy positions. See the <a href="#dynasty">rookie big board</a> for fantasy values.</p>`;
  } else {
    // projected order: worst record first (the playoffs reshuffle the last 14 picks)
    const ts = [...F.D.teams].sort((a, b) => (a.w + a.t / 2) / Math.max(1, a.w + a.l + a.t) - (b.w + b.t / 2) / Math.max(1, b.w + b.l + b.t) || (a.pf - a.pa) - (b.pf - b.pa));
    body = `<div class="card flush scroll"><h2>Projected first-round order</h2><table><thead><tr><th>#</th><th class="l">Team</th><th>Record</th></tr></thead><tbody>${ts.map((t, i) => `<tr><td>${i + 1}</td><td class="l">${F.tLink(t.id)} ${esc(t.name)}</td><td>${t.w}-${t.l}${t.t ? '-' + t.t : ''}</td></tr>`).join('')}</tbody></table>
      <p class="note">By current record, worst first, with point differential as a rough tiebreaker. The real order also uses strength of schedule and the playoffs, and trades move picks. Picks appear here live once the draft starts.</p></div>`;
  }
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#dynasty">← Dynasty and keeper tools</a><p class="pv-k">${picks.length ? 'Live' : 'April 29 to May 1'}</p><h1>${y} NFL Draft</h1><p>On the National Mall in Washington, D.C. ${picks.length ? `${picks.length} picks so far.` : 'Every pick shows up here as it happens, updated every 10 minutes.'}</p><p class="mt pl-links"><a class="btn" href="#pickvalue"><span class="bi" aria-hidden="true">💱</span>Draft pick trade value chart</a> <a class="btn" href="#offseason"><span class="bi" aria-hidden="true">📝</span>Offseason hub</a></p></div></section>
  <section class="sec"><div class="wrap stack">${body}</div></section>`;
}
F.draftHref = '#nfldraft';
F.rk27 = { load, ready: () => !!C, board: () => board(), line: r => line(r), C: () => C, CLS };
F.pages.push({ id: 'nfldraft', match: h => h === 'nfldraft', nav: 'fantasy', need: () => C ? null : load(), view: draftView });

document.addEventListener('click', e => {
  if (!/^#(dynasty|nfldraft)/.test(location.hash)) return;
  const b = e.target.closest('[data-rkview],[data-rkpos],[data-rkpick],[data-rkreset]'); if (!b) return;
  const d = b.dataset;
  if (d.rkview) R.view = d.rkview; else if (d.rkpos) R.pos = d.rkpos; else if (d.rkpick) R.picks.push(d.rkpick); else R.picks = [];
  save(); F.route(true);
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.rkset; if (!k) return;
  R[k] = +e.target.value; if (R.slot > R.teams) R.slot = R.teams; R.picks = []; save(); F.route(true);
});
F.search.push(q => /nfl draft|draft order|prospect|incoming rookie|big board|rookie mock/.test(q) ? [{ href: '#nfldraft', l: `${YEAR()} NFL Draft`, s: 'Draft order and live picks' }, { href: '#dynasty', l: 'Incoming rookies', s: 'Big board and rookie mock draft (Dynasty tab)' }] : []);
}
