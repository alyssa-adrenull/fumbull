/* Matchup previews: a head-to-head page for every game still to play (#preview-<game id with hyphens>).
   The Fumbull pick and the betting line, offense against defense (EPA per play and ranks), recent form,
   key players with projections and fantasy angles, injuries, and the last meetings since 1999
   (data/h2h.json from scripts/build_h2h.py, run by the daily build). Game cards for upcoming games link here. */
{
const F = window.Fumbull;
let H2H = null, h2hBusy = null;
const h2hLoad = () => h2hBusy ||= F.getJSON('h2h.json').then(d => d || ({})).then(d => (H2H = d));
const gidOf = h => h.slice(8).replace(/-/g, '_');
const RD = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conf. title', SB: 'Super Bowl' };

// rank of team id among all teams by a value (1 = best); hi = higher is better
const rankBy = (id, f, hi = true) => { const v = F.D.teams.map(t => [t.id, f(t)]).sort((a, b) => hi ? b[1] - a[1] : a[1] - b[1]); return v.findIndex(x => x[0] === id) + 1; };
const per = (t, k) => t[k] / Math.max(1, t.gp);
const succ = t => t.tot?.pbp_plays ? t.tot.pbp_succ / t.tot.pbp_plays : 0;

function tape(A, H) {
  const D = F.D, ta = D.T[A], th = D.T[H], esc = F.esc;
  // [label, away value, home value, away rank, home rank]
  const row = (l, f, show, hi = true) => [l, show(f(ta)), show(f(th)), rankBy(A, f, hi), rankBy(H, f, hi)];
  const rows = [
    row('Points per game', t => per(t, 'pf'), F.f1),
    row('Points allowed per game', t => per(t, 'pa'), F.f1, false),
    row('Offense EPA per play', t => t.offEpa, v => F.sgn(v)),
    row('Defense EPA per play allowed', t => t.defEpa, v => F.sgn(v), false),
    row('Success rate', succ, v => F.pct(v)),
    row('Yards per game', t => t.ypg, v => Math.round(v)),
    row('Pass rate', t => t.passRate, v => F.pct(v))
  ];
  const cell = (v, r, label) => `<td><b>${esc(v)}</b> <span class="pv-rk${r <= 8 ? ' good' : r >= 25 ? ' bad' : ''}" title="${F.ord(r)} of 32">${label === 'Pass rate' ? '' : F.ord(r)}</span></td>`;
  return `<div class="card flush scroll"><h2>Tale of the tape</h2><table><thead><tr><th class="l">Season so far</th><th>${F.tLink(A)}</th><th>${F.tLink(H)}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td class="l">${esc(r[0])}</td>${cell(r[1], r[3], r[0])}${cell(r[2], r[4], r[0])}</tr>`).join('')}</tbody></table>
    <p class="note">Ranks are out of 32: green is top 8, red is bottom 8. Pass rate is shown without a rank because more passing isn't better or worse on its own.</p></div>`;
}

// When each offense has the ball: its offense rank against the other defense's rank, in plain words.
function clash(A, H) {
  const D = F.D, esc = F.esc, side = (o, d) => { const to = D.T[o], td = D.T[d];
    const edge = to.offEpaRank + 6 < td.defEpaRank ? `${esc(o)} has the edge` : td.defEpaRank + 6 < to.offEpaRank ? `${esc(d)}'s defense has the edge` : 'Close to even';
    return `<div class="pv-clash"><h3>${esc(to.name)} offense vs ${esc(td.name)} defense</h3>
      <div class="pv-vs"><div><b>${F.ord(to.offEpaRank)}</b><span>${esc(o)} offense</span><small>${F.sgn(to.offEpa)} EPA per play</small></div><i>vs</i><div><b>${F.ord(td.defEpaRank)}</b><span>${esc(d)} defense</span><small>${F.sgn(td.defEpa)} EPA allowed</small></div></div>
      <p>${edge}.</p>${F.matchupBtn?.(o, d) || ''}</div>`; };
  return `<div class="card"><h2>When each team has the ball</h2><div class="grid2">${side(A, H)}${side(H, A)}</div><p class="note">EPA (expected points added) per play, ranked 1 to 32 with 1 the best offense or the stingiest defense. An edge means a gap of more than six places.</p></div>`;
}

function form(id) {
  const t = F.D.T[id], last = t.games.filter(g => g.res).slice(-5);
  return `<div><h3>${F.tmb(id)}${F.esc(t.name)}</h3><div class="pv-form">${last.map(g => `<span class="pv-r ${g.res === 'W' ? 'w' : g.res === 'L' ? 'l' : 't'}" title="Week ${g.wk}: ${g.res} ${g.pf}-${g.pa} ${g.home ? 'vs' : 'at'} ${F.esc(g.opp)}">${g.res}</span>`).join('')}</div>
    <ul class="mt-list">${last.slice().reverse().map(g => `<li><span class="mute small">Wk ${g.wk}</span> ${g.res === 'W' ? 'Beat' : g.res === 'L' ? 'Lost to' : 'Tied'} ${g.home ? '' : '@ '}${F.tLink(g.opp)} ${g.pf}-${g.pa}</li>`).join('')}</ul></div>`;
}

// Key fantasy players for one side, with projection and the matchup against that position.
function players(id, opp, wk) {
  const D = F.D, esc = F.esc, to = D.T[opp];
  const roster = D.players.filter(p => p.team === id && F.here(p));
  const pick = (pos, n) => roster.filter(p => p.pos === pos).sort((a, b) => F.ppg(b) - F.ppg(a)).slice(0, n);
  const list = [...pick('QB', 1), ...pick('RB', 2), ...pick('WR', 3), ...pick('TE', 1)].filter(p => p.wk.length);
  const rows = list.map(p => { const pr = F.project(p, wk), r = to.allowedRank[p.pos];
    const tag = r >= 25 ? `<span class="pill good" title="${esc(opp)} allow the ${F.ord(33 - r)} most points to ${p.pos}s">Good matchup</span>` : r <= 8 ? `<span class="pill out" title="${esc(opp)} are the ${F.ord(r)} toughest on ${p.pos}s">Tough matchup</span>` : '';
    return `<tr><td class="l">${F.pLink(p)}${F.injPill(p)}</td><td>${esc(p.pos)}</td><td>${F.f1(F.ppg(p))}</td><td><b>${pr && !pr.bye && !pr.stale ? F.f1(pr.pts) : '–'}</b></td><td class="l">${tag}</td></tr>`; }).join('');
  return `<div class="card flush scroll"><h2>${F.tmb(id)}${esc(D.T[id].name)}</h2><table><thead><tr><th class="l">Player</th><th>Pos</th><th>Per game</th><th>${wk > 18 ? 'Projection' : `Week ${wk} proj`}</th><th class="l">Matchup</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">No fantasy players.</td></tr>'}</tbody></table></div>`;
}

function angles(A, H, wk) {
  const D = F.D, esc = F.esc, out = [];
  for (const [id, opp] of [[A, H], [H, A]]) {
    const to = D.T[opp], roster = D.players.filter(p => p.team === id && F.here(p) && p.wk.length >= 3 && !F.injState(p)?.cls?.includes('out'));
    for (const pos of ['QB', 'RB', 'WR', 'TE']) {
      const r = to.allowedRank[pos], best = roster.filter(p => p.pos === pos).sort((a, b) => F.ppg(b) - F.ppg(a))[0];
      if (!best) continue;
      if (r >= 27) out.push([33 - r, `${F.pLink(best)}: ${esc(opp)} give up the ${33 - r === 1 ? 'most' : F.ord(33 - r) + ' most'} ${F.FMT.ppr} points to ${pos}s (${F.f1(to.allowed[pos])} a game). Start with confidence.`]);
      else if (r <= 5) out.push([r, `${F.pLink(best)}: ${esc(opp)} are the ${r === 1 ? '' : F.ord(r) + ' '}toughest defense on ${pos}s (${F.f1(to.allowed[pos])} a game). Temper expectations.`]);
    }
  }
  const p = F.pickOf(F.D.T[H].games.find(g => g.wk === wk)?.gid || '');
  const g = F.allGames().find(x => x.homeT === H && x.awayT === A && x.wk === wk);
  if (g?.total != null) out.push([0, g.total >= 48 ? `The total is ${g.total}, one of the higher ones on the slate: good news for both passing games.` : g.total <= 40 ? `The total is only ${g.total}, so expect a low-scoring game. Lean on defenses and kickers.` : `The total is ${g.total}, about average.`]);
  if (p && Math.abs(p.pred) >= 7) out.push([0, `Fumbull has ${esc(p.pick)} by ${F.f1(Math.abs(p.pred))}. A blowout script means more rushing for the leader and garbage-time passing for the other side.`]);
  if (!out.length) return '';
  return `<div class="card"><h2>Fantasy angles</h2><ul class="pv-angles">${out.sort((a, b) => a[0] - b[0]).slice(0, 6).map(x => `<li>${x[1]}</li>`).join('')}</ul><p class="note">From season-long points allowed by position (always PPR here); your scoring setting is used for projections.</p></div>`;
}

function injuries(id) {
  const D = F.D, esc = F.esc, hurt = D.players.filter(p => p.team === id && F.injState(p)).sort((a, b) => F.ppg(b) - F.ppg(a));
  return `<div><h3>${F.tmb(id)}${esc(D.T[id].name)}</h3>${hurt.length ? `<ul class="mt-list">${hurt.map(p => { const s = F.injState(p); return `<li>${F.pLink(p)} <span class="pill ${s.cls}">${esc(s.label)}</span> <span class="mute small">${esc(p.pos)}${p.inj?.injury ? ', ' + esc(p.inj.injury) : ''}${p.inj?.practice ? `. ${esc(p.inj.practice)}` : ''}</span></li>`; }).join('')}</ul>` : '<p class="mute">Nobody on the fantasy injury watch.</p>'}</div>`;
}

function meetings(gid, A, H) {
  const m = H2H?.[gid], esc = F.esc;
  if (H2H && !m) return ''; // a matchup set since the last data update
  if (!m || !m.n) return `<div class="card"><h2>Last meetings</h2><p class="mute">These teams haven't met since ${H2H ? 1999 : '…'}.</p></div>`;
  const lead = m.rec[A] === m.rec[H] ? `The series is level at ${m.rec[A]}-${m.rec[H]}` : m.rec[A] > m.rec[H] ? `${esc(A)} lead the series ${m.rec[A]}-${m.rec[H]}` : `${esc(H)} lead the series ${m.rec[H]}-${m.rec[A]}`;
  return `<div class="card flush scroll"><h2>Last meetings</h2><p class="sub mute small">${lead}${m.rec.tie ? ` with ${m.rec.tie} tie${m.rec.tie > 1 ? 's' : ''}` : ''} since ${m.first}, playoffs included (${m.n} games).</p>
    <table><thead><tr><th class="l">Season</th><th class="l">Game</th><th class="l">Result</th></tr></thead><tbody>${m.last.map(([s, type, wk, a, h, as, hs]) => {
      const win = as > hs ? a : hs > as ? h : null;
      return `<tr><td class="l"><a href="#s-${s}">${s}</a></td><td class="l">${type === 'REG' ? `Week ${wk}` : RD[type] || type}</td><td class="l">${esc(a)} ${as}, <span class="mute">@</span> ${esc(h)} ${hs}${win ? ` <span class="mute small">(${esc(win)} won)</span>` : ' <span class="tie small">(tie)</span>'}</td></tr>`; }).join('')}</tbody></table><p class="note"><a href="#h2h-${esc(A)}-${esc(H)}">Full series history, records, and best games</a></p></div>`;
}

function previewView(h) {
  const D = F.D, esc = F.esc, gid = gidOf(h), g = F.allGames().find(x => x.gid === gid);
  if (!g) return F.notFound();
  const A = g.awayT, H = g.homeT, ta = D.T[A], th = D.T[H], p = F.pickOf(gid), L = F.liveOf(g), wk = g.wk;
  const imp = g.total != null && g.spread != null ? [(g.total - g.spread) / 2, (g.total + g.spread) / 2] : null;
  const done = g.res != null;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#games">← Games</a>
    <p class="pv-k">Matchup preview · ${wk > 18 ? F.wkName(wk, 1) : `week ${wk}`} · ${F.dateTxt(g.date)}</p>
    <h1>${F.tmb(A)}${esc(ta.name)} ${wk === 22 ? 'vs.' : 'at'} ${F.tmb(H)}${esc(th.name)}</h1>
    <p class="pv-recs">${esc(A)} ${F.rec(ta)} · ${esc(H)} ${F.rec(th)}</p>
    <p>${g.spread != null ? `${esc(F.lineTxt(g))}, total ${g.total}. ` : ''}${p ? `Fumbull picks ${esc(p.pick)} by ${F.f1(Math.abs(p.pred))}.` : ''}${L || done ? ` <a href="${F.gHash(gid)}">${done ? 'Final score and game centre' : 'Live now: open the game centre'}</a>` : ''}</p>
    <div class="figs">
      ${p ? `<div class="fig"><b>${Math.round((1 - p.wp) * 100)}%</b><span>${esc(A)} win chance</span><small>Fumbull model</small></div><div class="fig"><b>${Math.round(p.wp * 100)}%</b><span>${esc(H)} win chance</span><small>Fumbull model</small></div>` : ''}
      ${imp ? `<div class="fig"><b>${F.f1(imp[0])}–${F.f1(imp[1])}</b><span>Implied score, ${esc(A)}–${esc(H)}</span><small>From the line and total</small></div>` : ''}
      ${p && g.spread != null ? `<div class="fig"><b>${esc(p.ats || p.pick)}</b><span>Fumbull against the spread</span><small>${esc(F.lineTxt(g))}</small></div>` : ''}
    </div></div></section>
  <section class="sec"><div class="wrap stack">
    ${clash(A, H)}
    ${tape(A, H)}
    ${angles(A, H, wk)}
    <div class="grid2">${players(A, H, wk)}${players(H, A, wk)}</div>
    <div class="card"><h2>Recent form</h2><div class="grid2">${form(A)}${form(H)}</div></div>
    <div class="card"><h2>Injury report</h2><div class="grid2">${injuries(A)}${injuries(H)}</div><p class="note">Latest official reports and practice participation from nflverse.</p></div>
    ${meetings(gid, A, H)}
    <p class="note">For entertainment and information only, not betting advice. See <a href="/terms/">terms</a>. If gambling is a problem, call 1-800-MY-RESET.</p>
  </div></section>`;
}

F.pages.push({ id: 'preview', match: h => h.startsWith('preview-'), nav: 'games', need: () => { const w = []; if (!F.PR) w.push(F.prLoad()); if (!H2H) w.push(h2hLoad()); return w.length ? Promise.all(w) : null; }, view: previewView });
}
