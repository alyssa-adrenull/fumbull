/* Rivalry pages (#rivalries, #rivalry-<A>-<B>): the all-time series between two franchises back to 1920, with
   the record home, away, and in the playoffs, decade by decade, the longest streaks, the biggest wins, and the
   classic games (playoff meetings, close finishes, overtime, shootouts, and upsets score highest). Any two
   teams work; the index page lists the famous ones. Data: data/rivalry/<TEAM>.json and index.json from
   scripts/build_rivalries.py (FiveThirtyEight's historical scores before 1999, nfldata from 1999). Player stat
   leaders in the series since 1999 stay on the head-to-head pages (#h2h-<A>-<B>), linked both ways. */
{
const F = window.Fumbull, { esc } = F;
let IDX = null, ib = null;
const TM = {}, tb = {};
const S = { show: 'all', dec: '' };
const re = () => F.route(true);
const loadIdx = () => ib ||= F.getJSON('rivalry/index.json').then(d => { IDX = d || { pairs: {} }; re(); });
const loadTeam = t => tb[t] ||= F.getJSON(`rivalry/${t}.json`).then(d => { TM[t] = d || []; re(); });
const name = id => F.D.T[id]?.name || id;
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();
// The famous ones, grouped for the index page. Pairs only; records come from the data.
const FAMOUS = [
  ['Division rivals', ['CHI-GB', 'DAL-WAS', 'DAL-PHI', 'DAL-NYG', 'NYG-PHI', 'PHI-WAS', 'CLE-PIT', 'BAL-PIT', 'CIN-CLE', 'CIN-PIT', 'KC-LV', 'DEN-LV', 'DEN-KC', 'KC-LAC', 'LAC-LV', 'NE-NYJ', 'BUF-MIA', 'MIA-NYJ', 'BUF-NE', 'GB-MIN', 'CHI-MIN', 'DET-GB', 'CHI-DET', 'SEA-SF', 'LA-SF', 'ATL-NO', 'CAR-NO', 'IND-TEN', 'HOU-TEN']],
  ['Beyond the division', ['DAL-SF', 'IND-NE', 'BUF-KC', 'DAL-GB', 'DAL-PIT', 'NE-PIT', 'GB-SF', 'NYG-NYJ', 'BAL-NE', 'NYG-SF']]
];
const RD = { SB: 'Super Bowl', CON: 'Conference title game', DIV: 'Divisional round', WC: 'Wild card round', P: 'Playoffs' };
const dt = n => { const s = String(n); return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
// game row: [date, season, home, away, hs, as, round, neutral, ot, home win chance]
const win = g => g[4] > g[5] ? g[2] : g[5] > g[4] ? g[3] : null;
const where = g => g[7] ? 'neutral site' : `at ${nick(g[2])}`;
const scoreTxt = g => { const w = win(g); if (!w) return `${nick(g[2])} ${g[4]}, ${nick(g[3])} ${g[5]} (tie)`; const ws = Math.max(g[4], g[5]), ls = Math.min(g[4], g[5]); return `${nick(w)} ${ws}-${ls}${g[8] ? ' (OT)' : ''}`; };

function sum(A, B, gs) {
  const s = { n: gs.length, w: 0, l: 0, t: 0, pw: 0, pl: 0, pt: 0, hw: [0, 0, 0], aw: [0, 0, 0], pa: 0, pb: 0, long: {}, big: {}, dec: {}, streak: null };
  let run = null;
  for (const g of gs) {
    const aH = g[2] === A, pa = aH ? g[4] : g[5], pb = aH ? g[5] : g[4], w = win(g), po = !!g[6];
    s.pa += pa; s.pb += pb;
    const d = Math.floor(g[1] / 10) * 10; s.dec[d] ||= [0, 0, 0];
    if (!w) { s.t++; s.dec[d][2]++; if (po) s.pt++; (g[7] ? [0, 0, 0] : aH ? s.hw : s.aw)[2]++; run = null; continue; }
    const aw = w === A;
    aw ? s.w++ : s.l++; s.dec[d][aw ? 0 : 1]++;
    if (po) aw ? s.pw++ : s.pl++;
    if (!g[7]) (aH ? s.hw : s.aw)[aw ? 0 : 1]++;
    const mg = Math.abs(pa - pb);
    if (!s.big[w] || mg > s.big[w][0]) s.big[w] = [mg, g];
    run = run && run.t === w ? { t: w, n: run.n + 1, from: run.from, to: g } : { t: w, n: 1, from: g, to: g };
    if (!s.long[w] || run.n >= s.long[w].n) s.long[w] = run;
  }
  s.streak = run;
  return s;
}
// Classic games: playoff stakes, a close finish, overtime, lots of points, and an upset each add to the score.
function classics(gs) {
  return gs.map(g => {
    const mg = Math.abs(g[4] - g[5]), w = win(g), wp = g[9] == null || !w ? null : w === g[2] ? g[9] : 1 - g[9];
    let sc = ({ SB: 40, CON: 30, DIV: 20, WC: 15, P: 22 })[g[6]] || 0;
    sc += mg <= 3 ? 15 : mg <= 7 ? 8 : 0;
    sc += g[8] ? 10 : 0;
    sc += g[4] + g[5] >= 60 ? 8 : g[4] + g[5] >= 50 ? 4 : 0;
    sc += wp != null && wp < 0.3 ? 10 : wp != null && wp < 0.4 ? 5 : 0;
    const why = [g[6] ? RD[g[6]] : '', mg <= 3 && w ? `decided by ${mg}` : '', g[8] ? 'overtime' : '', g[4] + g[5] >= 60 ? `${g[4] + g[5]} points` : '', wp != null && wp < 0.35 ? `${nick(w)} were the underdog` : ''].filter(Boolean);
    return { g, sc: sc + g[0] / 1e9, why };
  }).filter(x => x.sc >= 20).sort((a, b) => b.sc - a.sc).slice(0, 8);
}

function landing() {
  const P = IDX.pairs;
  const card = k => { const r = P[k]; if (!r) return ''; const [a, b] = k.split('-'); const lead = r[0] > r[1] ? a : r[1] > r[0] ? b : null;
    return `<a class="rv-card" href="#rivalry-${k}"><b>${esc(nick(a))} vs ${esc(nick(b))}</b><span>${lead ? `${esc(nick(lead))} lead ${Math.max(r[0], r[1])}-${Math.min(r[0], r[1])}${r[2] ? `-${r[2]}` : ''}` : `Even at ${r[0]}-${r[1]}${r[2] ? `-${r[2]}` : ''}`}</span><small class="mute">${r[0] + r[1] + r[2]} meetings since ${r[4]}${r[3] ? `, ${r[3]} in the playoffs` : ''}</small></a>`; };
  const ts = [...F.D.teams].sort((x, y) => x.name.localeCompare(y.name));
  const sel = (id, v) => `<label class="small">${id === 'rva' ? 'Team' : 'Against'} <select id="${id}"><option value="">Pick a team</option>${ts.map(t => `<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
  const my = F.store.get('myteam', '');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Rivalries</h1><p>The all-time series between any two NFL franchises, back to 1920: the record at home, on the road, and in the playoffs, how it went decade by decade, the longest streaks, and the classic games.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${sel('rva', my)}${sel('rvb', '')}</div>
    <div class="stack">${FAMOUS.map(([h, ks]) => `<div class="card"><h2>${h}</h2><div class="rv-grid">${ks.map(card).join('')}</div></div>`).join('')}</div>
    <p class="note">Teams go by today's names and keep their history through moves (the Titans include the Houston Oilers, the Cardinals their years in Chicago and St. Louis). Scores before 1999 from FiveThirtyEight's historical NFL games; 1999 on from nfldata. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

function pairView(A, B) {
  if (!F.D.T[A] || !F.D.T[B] || A === B) return F.notFound();
  if (!TM[A]) { loadTeam(A); return F.loadingHTML('Loading the series…'); }
  const all = TM[A].filter(g => (g[2] === A && g[3] === B) || (g[2] === B && g[3] === A));
  if (!all.length) return F.empty('No meetings yet', `${esc(name(A))} and ${esc(name(B))} haven't played each other.`);
  const s = sum(A, B, all);
  const rec = (w, l, t) => `${w}-${l}${t ? `-${t}` : ''}`;
  const lead = s.w > s.l ? A : s.l > s.w ? B : null;
  const decs = Object.keys(s.dec).map(Number).sort();
  const mx = Math.max(...decs.map(d => s.dec[d][0] + s.dec[d][1] + s.dec[d][2]));
  const decRows = decs.map(d => { const [a, b, t] = s.dec[d], n = a + b + t;
    return `<div class="rv-dec"><span>${d}s</span><span class="rv-track" title="${esc(nick(A))} ${a}, ${esc(nick(B))} ${b}${t ? `, ${t} tied` : ''}"><i class="a" data-s="width:${(a / mx * 100).toFixed(1)}%"></i><i class="t" data-s="width:${(t / mx * 100).toFixed(1)}%"></i><i class="b" data-s="width:${(b / mx * 100).toFixed(1)}%"></i></span><b>${rec(a, b, t)}</b><small class="mute">${n} game${n === 1 ? '' : 's'}</small></div>`; }).join('');
  const st = s.streak, longTxt = t => { const r = s.long[t]; return r ? `<div><span>Longest ${esc(nick(t))} streak</span><b>${r.n}</b><small>${r.from[1]}${r.to[1] !== r.from[1] ? `-${r.to[1]}` : ''}</small></div>` : ''; };
  const bigTxt = t => { const b = s.big[t]; return b ? `<div><span>Biggest ${esc(nick(t))} win</span><b>${b[0]}</b><small>${scoreTxt(b[1])}, ${b[1][1]}</small></div>` : ''; };
  const cl = classics(all);
  let list = [...all].reverse();
  if (S.show === 'po') list = list.filter(g => g[6]); else if (S.show === 'reg') list = list.filter(g => !g[6]);
  if (S.dec) list = list.filter(g => Math.floor(g[1] / 10) * 10 === +S.dec);
  const h2h = F.pages.some(p => p.id === 'h2h');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#rivalries">← Rivalries</a><h1>${esc(name(A))} vs ${esc(name(B))}</h1><p>${lead ? `The ${esc(nick(lead))} lead the all-time series ${rec(Math.max(s.w, s.l), Math.min(s.w, s.l), s.t)}` : `The series is even at ${rec(s.w, s.l, s.t)}`} over ${s.n} meetings since ${all[0][1]}. ${st ? `The ${esc(nick(st.t))} have won the last ${st.n === 1 ? 'one' : st.n}.` : 'The last meeting was a tie.'}</p>
    <div class="figs"><div class="fig"><b>${rec(s.w, s.l, s.t)}</b><span>All-time, ${esc(nick(A))} first</span></div><div class="fig"><b>${s.pw + s.pl + s.pt ? rec(s.pw, s.pl, s.pt) : '–'}</b><span>In the playoffs</span></div><div class="fig"><b>${rec(...s.hw.slice(0, 2), s.hw[2])}</b><span>${esc(nick(A))} at home</span><small>${rec(...s.aw.slice(0, 2), s.aw[2])} on the road</small></div><div class="fig"><b>${s.pa.toLocaleString()}-${s.pb.toLocaleString()}</b><span>Total points</span><small>${(s.pa / s.n).toFixed(1)} to ${(s.pb / s.n).toFixed(1)} a game</small></div></div>
    <p class="mt"><a class="btn" href="#rivalry-${esc(B)}-${esc(A)}">Flip sides</a>${h2h ? ` <a class="btn" href="#h2h-${esc(A)}-${esc(B)}"><span class="bi" aria-hidden="true">⚔️</span>Best player games since 1999</a>` : ''}</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${F.seg('rvshow', [['all', 'All games'], ['reg', 'Regular season'], ['po', 'Playoffs']], S.show, 'Games')}<label class="small">Decade <select data-rvdec><option value="">All decades</option>${decs.map(d => `<option value="${d}" ${String(d) === S.dec ? 'selected' : ''}>${d}s</option>`).join('')}</select></label></div>
    <div class="stack">
      <div class="grid2"><div class="card"><h2>Decade by decade</h2><p class="small mute"><span class="rv-key a"></span>${esc(nick(A))} wins <span class="rv-key b"></span>${esc(nick(B))} wins</p>${decRows}</div>
      <div class="card"><h2>Streaks and big wins</h2><div class="kv">${st ? `<div><span>Current streak</span><b>${esc(nick(st.t))} ${st.n}</b><small>since ${st.from[1]}</small></div>` : ''}${longTxt(A)}${longTxt(B)}${bigTxt(A)}${bigTxt(B)}<div><span>First meeting</span><b>${all[0][1]}</b><small>${scoreTxt(all[0])}</small></div><div><span>Last meeting</span><b>${all[all.length - 1][1]}</b><small>${scoreTxt(all[all.length - 1])}</small></div></div></div></div>
      ${cl.length ? `<div class="card"><h2>Classic games</h2><ol class="rv-classic">${cl.map(({ g, why }) => `<li><b>${g[1]}${g[6] ? `, ${RD[g[6]]}` : ''}: ${esc(scoreTxt(g))}</b> <span class="mute">${dt(g[0])}, ${esc(where(g))}</span>${(w => w.length ? `<small>${esc(w.join(', '))}</small>` : '')(why.filter(w => w !== RD[g[6]]))}</li>`).join('')}</ol></div>` : ''}
      <div class="card flush scroll"><h2>Every meeting${S.show !== 'all' || S.dec ? ` (${list.length})` : ''}</h2><table><thead><tr><th class="l">Date</th><th>Season</th><th class="l">Game</th><th class="l">Result</th><th class="l">Where</th></tr></thead><tbody>${list.map(g => { const w = win(g);
        return `<tr><td class="l">${dt(g[0])}</td><td>${g[1]}</td><td class="l">${g[6] ? `<b>${RD[g[6]]}</b>` : 'Regular season'}</td><td class="l ${w === A ? 'good' : ''}">${esc(scoreTxt(g))}</td><td class="l small">${esc(where(g))}</td></tr>`; }).join('') || '<tr><td colspan="5" class="mute">No games match.</td></tr>'}</tbody></table></div>
    </div>
    <p class="note">Teams go by today's names and keep their history through moves. Overtime is marked from 1999 on. Classic games score highest for playoff stakes, close finishes, overtime, lots of points, and upsets (the underdog by the betting line from 1999, by FiveThirtyEight's pregame Elo before that). <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

function view(h) {
  if (h === 'rivalries') { if (!IDX) { loadIdx(); return F.loadingHTML('Loading rivalries…'); } return landing(); }
  const m = /^rivalry-([A-Z]{2,3})-([A-Z]{2,3})$/i.exec(h);
  return m ? pairView(m[1].toUpperCase(), m[2].toUpperCase()) : F.notFound();
}
document.addEventListener('change', e => {
  if (e.target.matches('[data-rvdec]')) { S.dec = e.target.value; re(); }
  if (e.target.id === 'rva' || e.target.id === 'rvb') { const a = document.getElementById('rva')?.value, b = document.getElementById('rvb')?.value; if (a && b && a !== b) location.hash = `#rivalry-${a}-${b}`; }
});
document.addEventListener('click', e => { const b = e.target.closest('[data-rvshow]'); if (!b) return; S.show = b.dataset.rvshow; re(); });
addEventListener('hashchange', () => { if (!location.hash.startsWith('#rivalry-')) { S.show = 'all'; S.dec = ''; } });
// Team pages: their top rivalries by meetings, with the all-time record.
(F.slots.teamAll ||= []).push(t => {
  if (!IDX) { loadIdx(); return ''; }
  const rows = Object.entries(IDX.pairs).filter(([k]) => k.split('-').includes(t.id)).map(([k, r]) => { const [a, b] = k.split('-'), me = a === t.id; return { o: me ? b : a, w: me ? r[0] : r[1], l: me ? r[1] : r[0], tt: r[2], n: r[0] + r[1] + r[2] }; }).sort((x, y) => y.n - x.n).slice(0, 4);
  if (!rows.length) return '';
  return `<div class="card"><div class="head"><h2>All-time rivalries</h2><a class="more" href="#rivalries">All rivalries</a></div><div class="kv">${rows.map(r => `<div><span>vs <a href="#rivalry-${esc(t.id)}-${esc(r.o)}">${esc(name(r.o))}</a></span><b>${r.w}-${r.l}${r.tt ? `-${r.tt}` : ''}</b><small>${r.n} meetings</small></div>`).join('')}</div></div>`;
});
F.pages.push({ id: 'rivalry', match: h => h === 'rivalries' || h.startsWith('rivalry-'), nav: 'teams', view });
F.search.push(q => /rival|all.time series|series record/.test(q) ? [{ href: '#rivalries', l: 'Rivalries', s: 'All-time series between any two teams, back to 1920' }] : []);
}
