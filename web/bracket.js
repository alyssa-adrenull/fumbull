/* NFL playoff bracket and "what each team needs", on the Playoff picture page (#playoffs), and the bracket of every
   season since 1999 (#playoffs-2007, and on each season's page).
   Before the playoffs the bracket uses today's seeds from the simulator (poRun). Once the field is set it shows the real
   seeds and games (F.poSched in app.js), with live scores, and advances the winners. The NFL reseeds after the wild card
   round: the 1 seed hosts the lowest seed left. Past seeds come from data/history/seeds.json (scripts/build_seeds.py).
   Six teams a conference made it through 2019, with byes for the top two; since 2020 it's seven, with one bye. */
{
const F = window.Fumbull;
let BF = null, busy = null, SEEDS = null;
const load = () => busy ||= Promise.all([F.brField(), F.poLoad()]).then(([b]) => { BF = b; if (location.hash.slice(1).split('?')[0] === 'playoffs') F.route(true); });
const nick = n => /Football Team$/.test(n) ? 'Football Team' : n.split(' ').pop(); // Bills, 49ers, Commanders: fits the narrow bracket
const RD = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference', SB: 'Super Bowl' };
const years = () => { const last = F.D.meta.season - 1; return Array.from({ length: last - 1998 }, (_, i) => last - i); };
const picker = y => `<div class="controls"><label class="small">Season <select data-poyr>${[F.D.meta.season, ...years()].map(x => `<option value="${x}"${x === y ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>`;

// Where a bracket's teams and games come from: this season, or a past one.
const NOW = {
  name: id => F.D.T[id]?.name || id, href: id => '#t-' + id,
  // a played, live, or scheduled playoff game between two teams, if there is one yet
  find(a, b) {
    const g = F.poSched().find(x => (x.a === a && x.h === b) || (x.a === b && x.h === a)); if (!g) return null;
    const L = g.nfl ? null : F.LIVE[g.gid], on = L && L.st !== 'scheduled' && L.hs != null, st = g.st === 'final' ? 'final' : on ? { in_progress: 'live' }[L.st] || L.st : g.st;
    const as = on ? L.as : g.as, hs = on ? L.hs : g.hs, done = st === 'final' && hs != null;
    return { gid: g.gid, ko: g.ko, day: g.day, sc: hs != null ? { [g.a]: as, [g.h]: hs } : null, done, win: done ? g.win || (hs > as ? g.h : g.a) : null, live: st === 'live' };
  }
};
const past = (y, S, W) => {
  const T = Object.fromEntries(S.teams.map(t => [t.id, t])), gid = {};
  for (const w of W?.weeks || []) if (w.kind !== 'REG') for (const g of w.games) gid[g.a + g.h] = g.gid;
  return { name: id => T[id]?.name || id, href: id => `#ts-${id}-${y}`,
    find(a, b) { const g = S.playoffs.find(x => (x.a === a && x.h === b) || (x.a === b && x.h === a));
      return g ? { gid: gid[g.a + g.h], sc: { [g.a]: g.as, [g.h]: g.hs }, done: true, ot: g.ot, win: g.hs > g.as ? g.h : g.a } : null; } };
};

const team = (X, id) => `<a href="${X.href(id)}" title="${F.esc(X.name(id))}">${F.tmb(id)}<span class="bk-nm">${F.esc(nick(X.name(id)))}</span></a>`;
// one matchup: [higher seed, lower seed] as [seed, id] pairs (either can be null = to be decided)
function box(X, top, bot) {
  const g = top?.[1] && bot?.[1] ? X.find(top[1], bot[1]) : null;
  const row = s => { if (!s?.[1]) return `<div class="bk-r tbd"><b></b><span>TBD</span><i></i></div>`;
    const [seed, id] = s, lost = g?.done && g.win !== id;
    return `<div class="bk-r${lost ? ' lost' : ''}${g?.win === id ? ' won' : ''}"><b>${seed}</b><span>${team(X, id)}</span><i>${g?.sc ? g.sc[id] : ''}</i></div>`; };
  const link = g?.gid && (g.live || g.done) ? ` · <a class="nw" href="${F.gHash(g.gid)}">Game page</a>` : '';
  const meta = g ? (g.live ? '<span class="live">● Live</span>' : g.done ? `Final${g.ot ? ', OT' : ''}` : g.ko ? F.koTxt({ ko: g.ko }) : g.day ? F.dateTxt(g.day) : 'Time to be announced') + link : '';
  return `<div class="bk-m">${row(top)}${row(bot)}${meta ? `<div class="bk-meta">${meta}</div>` : ''}</div>`;
}

function conf(X, c, seeds, n) {
  const s = seeds.slice(0, n).map((id, i) => [i + 1, id]), byes = n === 7 ? 1 : 2;
  const winner = (a, b) => { if (!a?.[1] || !b?.[1]) return null; const g = X.find(a[1], b[1]); return g?.done ? (g.win === a[1] ? a : b) : null; };
  const wc = []; for (let i = byes; i < n - 1 - (i - byes); i++) wc.push([s[i], s[n - 1 - (i - byes)]]); // 2 v 7, 3 v 6, 4 v 5
  const wcW = wc.map(([a, b]) => winner(a, b));
  let div = byes === 1 ? [[s[0], null], [null, null]] : [[s[0], null], [s[1], null]];
  if (wcW.every(Boolean)) { const left = [...s.slice(0, byes), ...wcW].sort((a, b) => a[0] - b[0]); div = [[left[0], left[3]], [left[1], left[2]]]; }
  const dW = div.map(([a, b]) => winner(a, b));
  const con = dW[0] && dW[1] && dW[0][0] > dW[1][0] ? [dW[1], dW[0]] : dW;
  const champ = winner(con[0], con[1]);
  return { c, champ, html: `<div class="bk-conf"><h3>${c}</h3><div class="bk-cols">
    <div class="bk-col"><h4>${RD.WC}</h4><div class="bk-body">${s.slice(0, byes).map(([k, id]) => `<div class="bk-m bye"><div class="bk-r"><b>${k}</b><span>${team(X, id)}</span><i></i></div><div class="bk-meta">First-round bye</div></div>`).join('')}${wc.map(([a, b]) => box(X, a, b)).join('')}</div></div>
    <div class="bk-col"><h4>${RD.DIV}</h4><div class="bk-body">${div.map(([a, b]) => box(X, a, b)).join('')}</div></div>
    <div class="bk-col"><h4>${c} title</h4><div class="bk-body">${box(X, con[0], con[1])}</div></div></div></div>` };
}
function draw(X, seeds, n) {
  const A = conf(X, 'AFC', seeds.AFC, n), N = conf(X, 'NFC', seeds.NFC, n), sb = A.champ && N.champ ? X.find(A.champ[1], N.champ[1]) : null;
  return `<div class="bk-wrap">${A.html}<div class="bk-sb"><h4>Super Bowl</h4>${box(X, A.champ, N.champ)}${sb?.done ? `<p class="bk-champ">🏆 ${F.esc(X.name(sb.win))}</p>` : ''}</div>${N.html}</div>`;
}

// ---------- past seasons ----------
const seedsLoad = async () => { SEEDS ||= await F.getJSON('history/seeds.json') || {}; };
F.pastBracket = (y, S, W) => { // on a season's page (history.js) and #playoffs-<year>
  if (!SEEDS) { seedsLoad().then(() => F.reroute()); return ''; }
  const sd = SEEDS[y]; if (!sd || !S?.playoffs.length) return '';
  const n = sd.AFC.length;
  return `<div class="card bk"><h2>${y} playoff bracket</h2>${draw(past(y, S, W), sd, n)}
    <p class="note">${n === 6 ? 'Six teams a conference made the playoffs through 2019, and the top two seeds skipped the wild card round.' : 'Seven teams a conference have made the playoffs since 2020, and only the 1 seed skips the wild card round.'} After it, the 1 seed hosts the lowest seed left. Scores are from nflverse, and Fumbull works out the seeds from records and matchups.</p></div>`;
};
const pastView = h => { const y = +h.slice(9), r = F.histSeason?.(y), html = r && F.pastBracket(y, ...r); if (!html) return F.notFound();
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>${y} playoffs</h1><p>Every seed, matchup, and score, with a full game page for each game. <a href="#s-${y}">The whole ${y} season</a></p></div></section>
  <section class="sec"><div class="wrap">${picker(y)}${html}</div></section>`; };
F.pages.push({ id: 'pastplayoffs', nav: 'teams', match: h => /^playoffs-\d{4}$/.test(h), view: pastView,
  need: h => { const y = +h.slice(9); if (!years().includes(y)) return null; const w = []; if (!SEEDS) w.push(seedsLoad()); if (!F.histSeason(y)) w.push(F.histSeasonLoad(y)); return w.length ? Promise.all(w) : null; } });
document.addEventListener('change', e => { if (e.target.matches?.('[data-poyr]')) location.hash = +e.target.value === F.D.meta.season ? '#playoffs' : '#playoffs-' + e.target.value; });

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
  if (!busy) load();
  const R = F.poRun(), sd = BF?.set ? BF.seeds : R.now, started = !!BF?.set || F.poSched().length > 0;
  return `<section class="sec"><div class="wrap stack">${picker(F.D.meta.season)}<div class="card bk"><div class="head"><h2>${started ? `${F.D.meta.season} playoff bracket` : 'Playoff bracket if the season ended today'}</h2></div>
    ${draw(NOW, sd, 7)}
    <p class="note">${started ? 'Scores update live during games. ' : 'Seeds are today\'s standings with simplified tiebreakers; the bracket switches to the real matchups once the playoff schedule is out. '}After the wild card round the 1 seed hosts the lowest seed left.</p></div>
    ${needs(R)}</div></section>`;
}];
}
