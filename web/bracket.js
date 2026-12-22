/* NFL playoff bracket and "what each team needs", on the Playoff picture page (#playoffs).
   Before the playoffs the bracket uses today's seeds from the simulator (poRun); once nflverse lists playoff
   games (data/po.json from scripts/build_h2h.py) it fills in the real matchups, scores, and live scores,
   and advances the winners. The NFL reseeds after the wild card round: the 1 seed hosts the lowest seed left. */
{
const F = window.Fumbull;
let PG = null, busy = null, BF = null;
// The bracket challenge's field and results (scripts/build_bracket.py): the real seeds once they're set, and scores
// sooner than po.json. The server's copy only exists in January and February, so it's only asked for then.
const brSeason = () => { const y = (F.D?.meta.season || new Date().getFullYear() - 1) + 1, t = Date.now(); return t > Date.UTC(y, 0, 2) && t < Date.UTC(y, 1, 20); };
const grab = n => fetch('data/' + n, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
let bfWait = null;
F.brSeason = brSeason;
F.brField = fresh => (!fresh && bfWait) || (bfWait = Promise.all([grab('bracket.json'), brSeason() ? grab('bracket-live.json') : null]).then(L => BF = L.filter(b => b && (!F.D || b.season === F.D.meta.season)).sort((a, b) => b.built.localeCompare(a.built))[0] || null));
const load = () => busy ||= Promise.all([F.getJSON('po.json'), F.brField()]).then(([d]) => { PG = d || []; if (location.hash.slice(1).split('?')[0] === 'playoffs') F.route(true); });
const nick = id => (F.D.T[id]?.name || id).split(' ').pop(); // Bills, 49ers, Commanders: fits the narrow bracket
const RD = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference', SB: 'Super Bowl' };

// a played, live, or scheduled playoff game between two teams, if nflverse lists it
function find(a, b) {
  const b0 = BF?.set && BF.games.find(x => (x.a === a && x.h === b) || (x.a === b && x.h === a));
  if (b0) { const sc = b0.hs != null ? { [b0.a]: b0.as, [b0.h]: b0.hs } : null, L = b0.st === 'live';
    return { type: b0.rd, ko: b0.ko, day: null, home: b0.h, sc, done: b0.st === 'final', win: b0.win, live: L }; }
  const g = (PG || []).find(x => (x[4] === a && x[5] === b) || (x[4] === b && x[5] === a)); if (!g) return null;
  const [type, gid, day, time, away, home, as, hs] = g, L = F.LIVE?.[gid];
  const live = hs == null && L && L.st !== 'scheduled' && L.hs != null ? L : null;
  const sc = hs != null ? { [away]: as, [home]: hs } : live ? { [away]: live.as, [home]: live.hs } : null;
  const done = hs != null, win = done ? (hs > as ? home : away) : null;
  return { type, gid, day, time, home, sc, done, win, live };
}

// one matchup: [higher seed, lower seed] as [seed, id] pairs (either can be null = to be decided)
function box(top, bot) {
  const g = top?.[1] && bot?.[1] ? find(top[1], bot[1]) : null, esc = F.esc;
  const row = s => { if (!s?.[1]) return `<div class="bk-r tbd"><b></b><span>TBD</span><i></i></div>`;
    const [seed, id] = s, lost = g?.done && g.win !== id;
    return `<div class="bk-r${lost ? ' lost' : ''}${g?.win === id ? ' won' : ''}"><b>${seed}</b><span><a href="#t-${id}" title="${esc(F.D.T[id]?.name || id)}">${F.tmb(id)}<span class="bk-nm">${esc(nick(id))}</span></a></span><i>${g?.sc ? g.sc[id] : ''}</i></div>`; };
  const meta = g ? (g.live ? '<span class="live">● Live</span>' : g.done ? 'Final' : g.ko ? F.koTxt({ ko: g.ko }) : !g.day ? 'Time to be announced' : (g.time ? F.koTxt({ ko: F.etKo(g.day, g.time) }) : F.dateTxt(g.day))) : '';
  return `<div class="bk-m">${row(top)}${row(bot)}${meta ? `<div class="bk-meta">${meta}</div>` : ''}</div>`;
}

function conf(c, seeds) {
  const s = seeds.slice(0, 7).map((id, i) => [i + 1, id]);
  const winner = (a, b) => { if (!a?.[1] || !b?.[1]) return null; const g = find(a[1], b[1]); return g?.done ? (g.win === a[1] ? a : b) : null; };
  const wc = [[s[1], s[6]], [s[2], s[5]], [s[3], s[4]]];
  const wcW = wc.map(([a, b]) => winner(a, b));
  let div = [[s[0], null], [null, null]];
  if (wcW.every(Boolean)) { const left = [...wcW].sort((a, b) => a[0] - b[0]); div = [[s[0], left[2]], [left[0], left[1]]]; }
  const dW = div.map(([a, b]) => winner(a, b));
  const con = [dW[0] && dW[1] ? (dW[0][0] < dW[1][0] ? dW[0] : dW[1]) : dW[0], dW[0] && dW[1] ? (dW[0][0] < dW[1][0] ? dW[1] : dW[0]) : dW[1]];
  const champ = winner(con[0], con[1]);
  return { c, champ, html: `<div class="bk-conf"><h3>${c}</h3><div class="bk-cols">
    <div class="bk-col"><h4>${RD.WC}</h4><div class="bk-body"><div class="bk-m bye"><div class="bk-r"><b>1</b><span><a href="#t-${s[0][1]}" title="${F.esc(F.D.T[s[0][1]].name)}">${F.tmb(s[0][1])}<span class="bk-nm">${F.esc(nick(s[0][1]))}</span></a></span><i></i></div><div class="bk-meta">First-round bye</div></div>${wc.map(([a, b]) => box(a, b)).join('')}</div></div>
    <div class="bk-col"><h4>${RD.DIV}</h4><div class="bk-body">${div.map(([a, b]) => box(a, b)).join('')}</div></div>
    <div class="bk-col"><h4>${c} title</h4><div class="bk-body">${box(con[0], con[1])}</div></div></div></div>` };
}

function needs(R) {
  const { C, n, nextK, left } = R, esc = F.esc;
  const pct = (x, m) => m ? Math.round(x / m * 100) : null;
  const rows = F.D.teams.map(t => ({ t, c: C[t.id], po: C[t.id].po / n })).filter(r => r.po > 0.005 && r.po < 0.995 && nextK[r.t.id] != null)
    .sort((a, b) => b.po - a.po);
  if (!rows.length) return '';
  const tag = r => { const w = r.c.nw ? r.c.pw / r.c.nw : null, l = r.c.nl ? r.c.pl / r.c.nl : null;
    if (w != null && w >= 0.995) return '<span class="pill good">Win and in</span>';
    if (l != null && l <= 0.005) return '<span class="pill out">Must win</span>';
    if (w != null && l != null && w - l >= 0.3) return '<span class="pill q">Big game</span>';
    return ''; };
  const locked = F.D.teams.filter(t => C[t.id].po === n).map(t => F.tLink(t.id)), gone = F.D.teams.filter(t => C[t.id].po === 0).map(t => F.tLink(t.id));
  return `<div class="card flush scroll"><h2>What each team needs</h2>
    <p class="sub mute small">Playoff odds if each team wins or loses its next game, from the same simulations. Teams already in or out in every simulation are listed below the table.</p>
    <table><thead><tr><th class="l stk">Team</th><th>Now</th><th class="l">Next game</th><th>If they win</th><th>If they lose</th><th class="l"><span class="vh">Stakes</span></th></tr></thead><tbody>${rows.map(r => {
      const g = left[nextK[r.t.id]], opp = g.h === r.t.id ? g.a : g.h;
      return `<tr><td class="l stk"><a href="#t-${r.t.id}">${F.tmb(r.t.id)}${esc(r.t.name)}</a> <span class="mute small">${F.rec(r.t)}</span></td><td><b>${F.poPct(r.c.po, n)}</b></td><td class="l">Wk ${g.wk} ${g.h === r.t.id ? 'vs' : '@'} ${F.tLink(opp)}</td><td class="good">${r.c.nw ? pct(r.c.pw, r.c.nw) + '%' : '–'}</td><td class="bad">${r.c.nl ? pct(r.c.pl, r.c.nl) + '%' : '–'}</td><td class="l">${tag(r)}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">${locked.length ? `In the playoffs in every simulation: ${locked.join(', ')}. ` : ''}${gone.length ? `Out in every simulation: ${gone.join(', ')}. ` : ''}Simulations aren't proofs: "every simulation" means ${n.toLocaleString()} out of ${n.toLocaleString()}, not a mathematical clinch, and ties count as losses here.</p></div>`;
}

F.slots.playoffsTop = [...(F.slots.playoffsTop || []), () => {
  if (!PG) { load(); }
  const R = F.poRun(), sd = BF?.set ? BF.seeds : R.now, A = conf('AFC', sd.AFC), N = conf('NFC', sd.NFC);
  const sbG = A.champ && N.champ ? find(A.champ[1], N.champ[1]) : null;
  const started = !!BF?.set || (PG || []).length > 0;
  return `<section class="sec"><div class="wrap stack"><div class="card bk"><div class="head"><h2>${started ? `${F.D.meta.season} playoff bracket` : 'Playoff bracket if the season ended today'}</h2></div>
    <div class="bk-wrap">${A.html}<div class="bk-sb"><h4>Super Bowl</h4>${box(A.champ, N.champ)}${sbG?.done ? `<p class="bk-champ">🏆 ${F.esc(F.D.T[sbG.win].name)}</p>` : ''}</div>${N.html}</div>
    <p class="note">${started ? 'Scores update live during games. ' : 'Seeds are today\'s standings with simplified tiebreakers; the bracket switches to the real matchups once the playoff schedule is out. '}After the wild card round the 1 seed hosts the lowest seed left.</p></div>
    ${needs(R)}</div></section>`;
}];
}
