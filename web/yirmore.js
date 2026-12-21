/* Year in review, more cards (yir.js draws the page; these fill its 'yirTeam' and 'yirPlayer' slots), for this season
   and every season back to 1999:
   Teams: season drive chart (drive analytics for the offense and the defense with league ranks, how drives ended,
   every game's drives in one bar), biggest moments (largest win probability swings, game-winning drives, comebacks),
   season in a chart (point differential week by week), best and worst games with links, fourth down and
   play-calling recap, milestones, and compare to last year.
   Players: fantasy recap (best and worst weeks, boom and bust weeks), milestones reached (season and career marks),
   best and worst games, and compare to last year.
   Data: history/drives-<season>.json (scripts/build_drives_season.py, nflverse play by play: every drive, each team's
   biggest swings, comebacks, and game-winning drives), fourth/<season>.json (fourth down grades), tendencies.json
   (this season's play calling), milestones.json (single-season records), and the career files yir.js loads. */
{
const F = window.Fumbull, { esc } = F;
const DR = {}, FD = {}, busy = {};
const re = () => F.reroute ? F.reroute() : F.route(true);
const want = (key, fn) => { if (!(key in busy)) busy[key] = fn().catch(() => null).then(re); };
const drives = y => { if (!(y in DR)) want('d' + y, () => F.histGet(`drives-${y}.json`).then(d => { DR[y] = prep(d); }, () => { DR[y] = null; })); return DR[y]; };
const fourth = y => { if (!(y in FD)) want('f' + y, () => F.getJSON(`fourth/${y}.json`).then(d => { FD[y] = d; })); return FD[y]; };
let TEND, MIL;
const tend = () => { if (TEND === undefined) want('tend', () => F.getJSON('tendencies.json').then(d => { TEND = d; })); return TEND; };
const mil = () => { if (MIL === undefined) want('mil', () => F.getJSON('milestones.json').then(d => { MIL = d; })); return MIL; };
const fr = a => F.FR?.[a] || a; // old team ids (OAK, SD, STL) -> today's team
const f1 = F.f1, pct = v => v == null ? '–' : Math.round(v * 100) + '%';
const OUT = [['td', 'Touchdown'], ['fg', 'Field goal'], ['punt', 'Punt'], ['to', 'Turnover'], ['downs', 'Downs'], ['miss', 'Missed FG'], ['end', 'End of half'], ['oth', 'Other']];
// play text: drop replay-review boilerplate and tackler brackets (older data files still carry them)
const play = t => { const d = (t || '').replace(/\s*(The )?Replay Official reviewed.*$|\s*\[[^\]]*\]/i, '').replace(/\s*\[[^\]]*\]/g, '').trim(); return d.length >= 195 && !/[.…]$/.test(d) ? d.replace(/\s+\S*$/, '') + '…' : d; };
const mmss = n => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`;

// ---------- season drive stats ----------
// rows [side, quarter, start, end, plays, seconds, result]; one team's drives (offense) or its opponents' (defense)
function dstats(list, pts, games) {
  const n = list.length, by = {}; for (const x of list) by[x[6]] = (by[x[6]] || 0) + 1;
  const st = list.map(x => x[2]).filter(v => v != null), yd = list.filter(x => x[2] != null && x[3] != null).map(x => x[3] - x[2]), tm = list.map(x => x[5]).filter(v => v != null);
  const rz = list.filter(x => x[6] === 'td' || (x[3] ?? 0) >= 80);
  const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  return { n, by, games, ppd: n ? pts / n : null, pts, sc: n ? ((by.td || 0) + (by.fg || 0)) / n : null, td: n ? (by.td || 0) / n : null,
    rz: rz.length, rztd: rz.length ? rz.filter(x => x[6] === 'td').length / rz.length : null, start: avg(st), yds: avg(yd), plays: avg(list.map(x => x[4] || 0)),
    time: avg(tm), tao: n ? list.filter(x => (x[4] || 0) <= 3 && x[6] === 'punt').length / n : null, give: games ? ((by.to || 0) + (by.downs || 0)) / games : null };
}
// per season: each team's regular-season games, offense and defense drive stats, and league ranks
function prep(d) {
  if (!d) return null;
  const T = {};
  for (const g of d.games) {
    for (const s of ['a', 'h']) {
      const me = g[s], o = s === 'a' ? 'h' : 'a', t = T[me] ||= { id: me, games: [], off: [], def: [], pf: 0, pa: 0, w: 0, l: 0, t: 0 };
      const pf = g[s + 's'], pa = g[o + 's'], mine = g.d.filter(x => x[0] === s), theirs = g.d.filter(x => x[0] === o);
      t.games.push({ g, home: s === 'h', opp: g[o], pf, pa, res: pf > pa ? 'W' : pf < pa ? 'L' : 'T', wk: g.wk, post: g.post, mine, theirs });
      if (!g.post) { t.off.push(...mine); t.def.push(...theirs); t.pf += pf; t.pa += pa; t[pf > pa ? 'w' : pf < pa ? 'l' : 't']++; }
    }
  }
  for (const t of Object.values(T)) { const gp = t.w + t.l + t.t; t.O = dstats(t.off, t.pf, gp); t.D = dstats(t.def, t.pa, gp); }
  return { season: d.season, T, m: d.m || {} };
}
const rankOf = (S, side, k, hi, me) => { const v = S.T[me]?.[side][k]; if (v == null) return null; return 1 + Object.values(S.T).filter(t => t[side][k] != null && (hi ? t[side][k] > v : t[side][k] < v)).length; };
const abOf = (S, team) => S && (S.T[team] ? team : Object.keys(S.T).find(a => fr(a) === fr(team)));
// game links: this season's game pages, or the past game pages (#hg-<game id>) from History
const hgHash = id => '#hg-' + id.replace(/_/g, '-');
const gameHref = (c, x) => c.cur ? F.gHash(x.g.id) : hgHash(x.g.id);
// a game from yir.js's list (week, opponent) -> its link, through the season's drive file for past seasons
const linkOf = (c, x) => { if (c.cur) return x.gid ? F.gHash(x.gid) : null; const S = DR[c.y], ab = abOf(S, c.ab), m = ab && S.T[ab].games.find(z => z.wk === x.wk && !z.post && fr(z.opp) === fr(x.opp)); return m ? hgHash(m.g.id) : `#ts-${esc(c.fr)}-${c.y}`; };
const vsTxt = x => `${x.home ? 'vs' : 'at'} ${x.opp}`;
const bar = (by, n, label) => n ? `<span class="drv-stack" role="img" aria-label="${esc(label)}: ${OUT.filter(([k]) => by[k]).map(([k, l]) => `${by[k]} ${l.toLowerCase()}`).join(', ')}">${OUT.filter(([k]) => by[k]).map(([k, l]) => `<i class="o-${k}" data-s="width:${by[k] / n * 100}%" data-tip="${esc(l)}: ${by[k]} of ${n}">${by[k] / n >= 0.1 ? by[k] : ''}</i>`).join('')}</span>` : '';
const legend = bys => `<div class="drv-leg">${OUT.filter(([k]) => bys.some(b => b[k])).map(([k, l]) => `<span><i class="o-${k}"></i>${esc(l)}</span>`).join('')}</div>`;
const countBy = list => { const by = {}; for (const x of list) by[x[6]] = (by[x[6]] || 0) + 1; return by; };

function driveCard(c, S, ab) {
  const t = S.T[ab], R = (side, k, hi) => rankOf(S, side, k, hi, ab), N = Object.keys(S.T).length;
  const cell = (side, k, fmt, hi) => { const v = t[side][k], r = R(side, k, hi); return `<td>${v == null ? '–' : fmt(v)}${r ? ` <span class="mute small">${F.ord(r)}</span>` : ''}</td>`; };
  // offense: higher is better unless noted; defense: the opposite
  const rows = [['Points per drive', 'ppd', f1, true], ['Scoring drives', 'sc', pct, true], ['Touchdown drives', 'td', pct, true], ['Red zone TD rate', 'rztd', pct, true],
    ['Average start', 'start', v => v < 50 ? `own ${Math.round(v)}` : `opp ${Math.round(100 - v)}`, true], ['Yards per drive', 'yds', f1, true], ['Plays per drive', 'plays', f1, null],
    ['Time per drive', 'time', mmss, null], ['Three and outs', 'tao', pct, false], ['Giveaways a game', 'give', f1, false]];
  const table = `<div class="scroll"><table class="drv-sum"><thead><tr><th class="l">Regular season</th><th>Offense</th><th>Defense</th></tr></thead><tbody>
    ${rows.map(([l, k, fmt, hi]) => `<tr><td class="l">${l}</td>${cell('O', k, fmt, hi === null ? true : hi)}${cell('D', k, fmt, hi === null ? false : !hi)}</tr>`).join('')}
    <tr><td class="l">Drives</td><td>${t.O.n}</td><td>${t.D.n}</td></tr></tbody></table></div>`;
  const per = t.games.map(x => { const ppd = x.mine.length ? x.pf / x.mine.length : 0;
    return `<a class="drv-out drv-g" href="${gameHref(c, x)}" data-tip="${esc(`Week ${x.wk}${x.post ? ' (playoffs)' : ''} ${vsTxt(x)}: ${x.res} ${x.pf}-${x.pa}, ${x.mine.length} drives, ${f1(ppd)} points per drive`)}"><span class="dl">${x.post ? 'PO' : 'Wk ' + x.wk} <span class="mute">${esc(vsTxt(x))}</span></span>${bar(countBy(x.mine), x.mine.length, `Week ${x.wk} drives`)}<span class="dr ${x.res === 'W' ? 'sc' : ''}">${x.res} ${x.pf}-${x.pa}</span></a>`; }).join('');
  return `<div class="card yx-drv"><h2>Season drive chart</h2>${table}
    <h3 class="drv-h">How drives ended</h3><div class="drv-out"><span class="dl">Offense</span>${bar(t.O.by, t.O.n, 'Offense')}</div><div class="drv-out"><span class="dl">Defense</span>${bar(t.D.by, t.D.n, 'Defense')}</div>${legend([t.O.by, t.D.by])}
    <h3 class="drv-h">Every game’s drives</h3><div class="drives">${per}</div>
    <p class="note">From nflverse play by play. Defense numbers are what opponents did against them. Small numbers are league ranks out of ${N} (1st is best: fewest allowed on defense). Points per drive counts all points, return and defensive scores too. A red zone trip is a drive that reached the opponent’s 20. A three and out is a punt after three plays or fewer. Giveaways count fumbles, interceptions, safeties, and turnovers on downs. Tap a game for its game page.</p></div>`;
}

function momentsCard(c, S, ab) {
  const t = S.T[ab], sw = (S.m[ab] || []).slice(0, 5);
  const gw = t.games.filter(x => x.g.gw && x.g.gw[0] === ab), cb = t.games.filter(x => x.g.cb && x.res === 'W');
  if (!sw.length && !gw.length && !cb.length) return '';
  const gOf = id => t.games.find(x => x.g.id === id);
  const q = n => n > 4 ? 'OT' : 'Q' + n;
  const swing = s => { const x = gOf(s[0]); return `<li><b>+${Math.round(s[4] * 100)}% win chance</b> <span class="mute small">${x ? `<a href="${gameHref(c, x)}">Week ${s[1]} ${esc(vsTxt(x))}</a>, ` : `Week ${s[1]}, `}${q(s[2])} ${esc(s[3])}</span><br>${esc(play(s[5]))}</li>`; };
  return `<div class="card"><h2>Biggest moments</h2>
    ${sw.length ? `<h3 class="drv-h">Biggest swings</h3><ol class="yx-mom">${sw.map(swing).join('')}</ol>` : ''}
    ${gw.length ? `<h3 class="drv-h">Game-winning drives</h3><ul class="yir-l">${gw.map(x => `<li><a href="${gameHref(c, x)}">Week ${x.wk} ${esc(vsTxt(x))}</a>, ${x.pf}-${x.pa}: took the lead for good in the ${q(x.g.gw[1])} (${esc(x.g.gw[2])}). <span class="mute small">${esc(play(x.g.gw[3]))}</span></li>`).join('')}</ul>` : ''}
    ${cb.length ? `<h3 class="drv-h">Comebacks</h3><ul class="yir-l">${cb.map(x => `<li><a href="${gameHref(c, x)}">Week ${x.wk} ${esc(vsTxt(x))}</a>: came back from ${x.g.cb} down to win ${x.pf}-${x.pa}</li>`).join('')}</ul>` : ''}
    <p class="note">Swings are the plays that added the most to their win chance (nflverse’s win probability model). A game-winning drive here is the score that put them ahead for good in the 4th quarter or overtime. Comebacks count wins after trailing by 10 or more.</p></div>`;
}

function chartCard(c) {
  const g = c.games.filter(x => !x.post); if (g.length < 2) return '';
  let run = 0; const cum = g.map(x => run += x.pf - x.pa);
  const strip = g.map(x => `<a class="yx-r ${x.res}" href="${linkOf(c, x) || '#'}" data-tip="${esc(`Week ${x.wk} ${vsTxt(x)}: ${x.res} ${x.pf}-${x.pa}`)}">${x.res}</a>`).join('');
  return `<div class="card"><h2>Season in a chart</h2><div class="yx-strip" aria-label="Results by week">${strip}</div>
    ${F.lineChart({ aria: `${c.name} point differential through the season`, x: g.map(x => String(x.wk)), tipX: i => `Week ${g[i].wk}: ${g[i].res} ${g[i].pf}-${g[i].pa} ${vsTxt(g[i])}`, zero: true, fmt: v => (v > 0 ? '+' : '') + Math.round(v), series: [{ name: 'Point differential', vals: cum }, { name: 'Game margin', vals: g.map(x => x.pf - x.pa) }] })}
    <p class="note">The running point differential after each week, and each game’s margin.</p></div>`;
}

function bestWorst(c) {
  const g = c.games.filter(x => !x.post && x.res); if (g.length < 2) return '';
  const by = [...g].sort((a, b) => (b.pf - b.pa) - (a.pf - a.pa)), href = x => linkOf(c, x) || '#';
  const li = x => `<li><a href="${href(x)}">Week ${x.wk} ${esc(vsTxt(x))}</a>: ${x.res} ${x.pf}-${x.pa} <span class="mute small">(${x.pf - x.pa > 0 ? '+' : ''}${x.pf - x.pa})</span></li>`;
  const best = by.slice(0, 3).filter(x => x.pf >= x.pa), worst = by.slice(-3).reverse().filter(x => x.pf <= x.pa);
  const most = [...g].sort((a, b) => b.pf - a.pf)[0];
  return `<div class="card"><h2>Best and worst games</h2><div class="grid2 yx-bw"><div><h3 class="drv-h">Best</h3><ul class="yir-l">${best.map(li).join('') || '<li>No wins</li>'}</ul></div><div><h3 class="drv-h">Worst</h3><ul class="yir-l">${worst.map(li).join('') || '<li>No losses</li>'}</ul></div></div>
    ${most ? `<p class="note">Most points: ${most.pf} in week ${most.wk} ${esc(vsTxt(most))}. Each game links to its game page.</p>` : ''}</div>`;
}

function fourthCard(c, ab) {
  const d = fourth(c.y), r = d?.teams?.[ab] || d?.teams?.[c.fr], T = c.cur ? tend() : null, tt = T?.teams?.[c.fr], L = T?.lg;
  if (!r && !tt) return '';
  let grade = '', rank = '';
  if (r) { const lpg = x => x.games ? x.lost / x.games : 0, list = Object.values(d.teams).filter(x => x.games >= 4).sort((a, b) => lpg(a) - lpg(b)), i = list.indexOf(r);
    if (i >= 0) { grade = 'ABCDF'[Math.min(4, Math.floor(i / list.length * 5))]; rank = `${F.ord(i + 1)} of ${list.length}`; } }
  const v = (o, k) => o?.[k]?.[0];
  return `<div class="card"><h2>Fourth down and play calling</h2>
    ${r ? `<div class="kv"><div><span>Fourth down grade</span><b>${grade || '–'}</b><small>${rank} in points given away</small></div><div><span>Right calls or toss-ups</span><b>${pct((r.r + r.t) / Math.max(1, r.n))}</b><small>${r.n} fourth downs</small></div><div><span>Went for it when they should have</span><b>${r.goShould ? pct(r.goDid / r.goShould) : '–'}</b><small>${r.goDid} of ${r.goShould}</small></div><div><span>Points given away</span><b>${f1(r.lost / Math.max(1, r.games))}</b><small>a game, by expected points</small></div></div>` : ''}
    ${tt ? `<div class="kv"><div><span>Neutral pass rate</span><b>${pct(v(tt, 'neu'))}</b><small>league ${pct(v(L, 'neu'))}</small></div><div><span>Pass rate over expected</span><b>${v(tt, 'proe') == null ? '–' : (v(tt, 'proe') > 0 ? '+' : '') + Math.round(v(tt, 'proe') * 100) + '%'}</b><small>vs. an average team</small></div><div><span>Early-down pass rate</span><b>${pct(v(tt, 'neu12'))}</b><small>league ${pct(v(L, 'neu12'))}</small></div><div><span>Deep throws</span><b>${pct(v(tt, 'deep'))}</b><small>league ${pct(v(L, 'deep'))}</small></div></div>` : ''}
    <p class="note">${r ? `<a href="#fourth-${c.y}">Fourth down grades</a> judge each call, not how it turned out.` : ''}${tt ? ` <a href="#tendencies-${esc(c.fr)}">Play-calling tendencies</a> for this season.` : ''}</p></div>`;
}

function teamMilestones(c, S, ab) {
  const t = S?.T[ab], g = c.games.filter(x => !x.post), w = g.filter(x => x.res === 'W').length, pf = g.reduce((s, x) => s + x.pf, 0);
  const out = [];
  if (w >= 13) out.push(`${w} wins, one of the best regular seasons there is`); else if (w >= 10) out.push(`${w} wins`);
  const homeG = g.filter(x => x.home); if (homeG.length >= 6 && homeG.every(x => x.res === 'W')) out.push('Unbeaten at home');
  if (pf >= 500) out.push(`${pf} points scored`); else if (pf >= 450) out.push(`${pf} points scored`);
  const big = g.filter(x => x.pf >= 40).length; if (big) out.push(`${big} game${big > 1 ? 's' : ''} with 40 or more points`);
  const so = g.filter(x => x.pa === 0).length; if (so) out.push(`${so} shutout${so > 1 ? 's' : ''}`);
  if (S) { const r = rankOf(S, 'O', 'ppd', true, ab), rd = rankOf(S, 'D', 'ppd', false, ab);
    if (r === 1) out.push('Best offense in the league by points per drive'); if (rd === 1) out.push('Best defense in the league by points per drive allowed');
    const cb = t?.games.filter(x => x.g.cb && x.res === 'W').sort((a, b) => b.g.cb - a.g.cb)[0]; if (cb && cb.g.cb >= 17) out.push(`A ${cb.g.cb}-point comeback in week ${cb.wk}`); }
  if (!out.length) return '';
  return `<div class="card"><h2>Milestones reached</h2><ul class="yir-l">${out.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
}

function compareTeam(c, S, ab) {
  const P = drives(c.y - 1); if (c.y <= 1999) return '';
  if (P === undefined) return `<div class="card"><h2>Compare to last year</h2><p class="mute">Loading ${c.y - 1}…</p></div>`;
  const pab = abOf(P, ab); if (!P || !pab || !S?.T[ab]) return '';
  const a = S.T[ab], b = P.T[pab], ga = a.w + a.l + a.t, gb = b.w + b.l + b.t;
  const row = (l, va, vb, fmt, hi) => { const d = va != null && vb != null ? va - vb : null, good = d == null || !d ? '' : (d > 0) === hi ? 'good' : 'bad';
    return `<tr><td class="l">${l}</td><td>${vb == null ? '–' : fmt(vb)}</td><td><b>${va == null ? '–' : fmt(va)}</b></td><td class="${good}">${d == null || !d ? '–' : (d > 0 ? '▲' : '▼')}</td></tr>`; };
  return `<div class="card flush scroll"><h2>Compare to last year</h2><table><thead><tr><th class="l"></th><th>${c.y - 1}</th><th>${c.y}${c.cur && ga < 17 ? ' so far' : ''}</th><th></th></tr></thead><tbody>
    <tr><td class="l">Record</td><td>${b.w}-${b.l}${b.t ? '-' + b.t : ''}</td><td><b>${a.w}-${a.l}${a.t ? '-' + a.t : ''}</b></td><td class="${a.w / Math.max(1, ga) > b.w / Math.max(1, gb) ? 'good' : a.w / Math.max(1, ga) < b.w / Math.max(1, gb) ? 'bad' : ''}">${a.w / Math.max(1, ga) > b.w / Math.max(1, gb) ? '▲' : a.w / Math.max(1, ga) < b.w / Math.max(1, gb) ? '▼' : '–'}</td></tr>
    ${row('Points a game', a.pf / Math.max(1, ga), b.pf / Math.max(1, gb), f1, true)}${row('Allowed a game', a.pa / Math.max(1, ga), b.pa / Math.max(1, gb), f1, false)}
    ${row('Points per drive', a.O.ppd, b.O.ppd, f1, true)}${row('Allowed per drive', a.D.ppd, b.D.ppd, f1, false)}
    ${row('Yards per drive', a.O.yds, b.O.yds, f1, true)}${row('Red zone TD rate', a.O.rztd, b.O.rztd, pct, true)}
    ${row('Three and outs', a.O.tao, b.O.tao, pct, false)}${row('Giveaways a game', a.O.give, b.O.give, f1, false)}${row('Takeaways a game', a.D.give, b.D.give, f1, true)}
  </tbody></table><p class="note">Regular season. Green arrows got better.</p></div>`;
}

(F.slots.yirTeam ||= []).push(c => {
  const S = drives(c.y);
  if (S === undefined) return `<div class="card"><h2>Season drive chart</h2><p class="mute">Loading the season’s drives…</p></div>`;
  const ab = abOf(S, c.ab);
  return [chartCard(c), S && ab ? driveCard(c, S, ab) : '', S && ab ? momentsCard(c, S, ab) : '', bestWorst(c), fourthCard(c, ab || c.ab), teamMilestones(c, S, ab), S && ab ? compareTeam(c, S, ab) : ''].join('');
});
// for the team share card: points per drive and its rank, when the drives are loaded
F.yirTeamLine = (y, team) => { const S = DR[y], ab = abOf(S, team); if (!S || !ab) return ''; const r = rankOf(S, 'O', 'ppd', true, ab); return `${f1(S.T[ab].O.ppd)} points per drive (${F.ord(r)})`; };

// ---------- players ----------
const KEYS = { passing_yards: 'pyd', passing_tds: 'ptd', passing_interceptions: 'int', rushing_yards: 'ryd', rushing_tds: 'rtd', receptions: 'rec', receiving_yards: 'yd', receiving_tds: 'td', targets: 'tgt', carries: 'car' };
const LAB = { passing_yards: 'passing yards', passing_tds: 'passing touchdowns', passing_interceptions: 'interceptions thrown', rushing_yards: 'rushing yards', rushing_tds: 'rushing touchdowns', receptions: 'catches', receiving_yards: 'receiving yards', receiving_tds: 'receiving touchdowns', targets: 'targets', carries: 'carries', def_sacks: 'sacks', def_interceptions: 'interceptions' };
const SEASON_MARKS = { passing_yards: [3000, 4000, 4500, 5000], passing_tds: [25, 30, 35, 40, 50], rushing_yards: [1000, 1500, 2000], rushing_tds: [10, 15, 20], receptions: [80, 100, 120], receiving_yards: [1000, 1250, 1500], receiving_tds: [10, 15], def_sacks: [10, 15, 20], def_interceptions: [5, 8] };
const CAREER_STEP = { passing_yards: 5000, passing_tds: 50, rushing_yards: 2500, rushing_tds: 25, receptions: 250, receiving_yards: 2500, receiving_tds: 25, def_sacks: 25 };
const COMPARE = { QB: ['passing_yards', 'passing_tds', 'passing_interceptions', 'rushing_yards'], RB: ['rushing_yards', 'rushing_tds', 'carries', 'receptions', 'receiving_yards'], WR: ['receptions', 'targets', 'receiving_yards', 'receiving_tds'], TE: ['receptions', 'targets', 'receiving_yards', 'receiving_tds'] };
const BOOM = { QB: [25, 12], RB: [20, 8], WR: [20, 8], TE: [15, 6] }; // [boom at or above, bust below]

function fantasyCard(c) {
  const w = c.weeks.filter(x => x.pts != null); if (w.length < 2 || !BOOM[c.pos]) return '';
  const [hi, lo] = BOOM[c.pos], s = [...w].sort((a, b) => b.pts - a.pts), avg = w.reduce((a, x) => a + x.pts, 0) / w.length;
  const boom = w.filter(x => x.pts >= hi).length, bust = w.filter(x => x.pts < lo).length;
  const sd = Math.sqrt(w.reduce((a, x) => a + (x.pts - avg) ** 2, 0) / w.length);
  const href = x => c.cur && x.gid ? F.gHash(x.gid) : null, wk = x => `Week ${x.wk}${x.opp ? ` ${x.home === false ? 'at' : 'vs'} ${esc(x.opp)}` : ''}`;
  const lnk = x => href(x) ? `<a href="${href(x)}">${wk(x)}</a>` : wk(x);
  return `<div class="card"><h2>Fantasy recap</h2><div class="kv"><div><span>Best week</span><b>${f1(s[0].pts)}</b><small>${lnk(s[0])}</small></div><div><span>Worst week</span><b>${f1(s[s.length - 1].pts)}</b><small>${lnk(s[s.length - 1])}</small></div>
    <div><span>Boom weeks</span><b>${boom}</b><small>${hi}+ points (${pct(boom / w.length)})</small></div><div><span>Bust weeks</span><b>${bust}</b><small>under ${lo} points</small></div>
    <div><span>Consistency</span><b>${avg ? Math.max(0, Math.round(100 - sd / avg * 100)) : '–'}</b><small>out of 100 (steadier is higher)</small></div><div><span>Points a game</span><b>${f1(avg)}</b><small>${w.length} games</small></div></div>
    <p class="note">${F.FMT[F.fmt]} scoring. Boom and bust lines for a ${esc(c.pos)}: ${hi} and ${lo} points. Consistency is 100 minus how much the weekly score swings, as a share of the average.</p></div>`;
}
function playerMilestones(c) {
  const out = [], tot = c.tot;
  for (const [k, marks] of Object.entries(SEASON_MARKS)) { const v = tot[k] || 0, m = marks.filter(x => v >= x).pop(); if (m) out.push(`${m.toLocaleString()}+ ${LAB[k]} in a season (${Math.round(v).toLocaleString()})`); }
  const R = c.cur ? mil()?.records : null;
  if (R) for (const [k, r] of Object.entries(R)) if ((tot[k] || 0) > r[3]) out.push(`New single-season record for ${LAB[k] || k}: ${Math.round(tot[k]).toLocaleString()}, past ${r[1]}’s ${r[3].toLocaleString()} (${r[0]})`);
  if (c.career) {
    const ci = Object.fromEntries(c.career.cols.map((x, i) => [x, i + 2])), before = k => c.career.s.filter(r => r[0] < c.y).reduce((a, r) => a + (r[ci[k]] || 0), 0);
    for (const [k, step] of Object.entries(CAREER_STEP)) { const b = before(k), a = b + (tot[k] || 0), m = Math.floor(a / step) * step;
      if (m > b && m >= step * 2) out.push(`Passed ${m.toLocaleString()} career ${LAB[k]} (${Math.round(a).toLocaleString()} now)`); }
  }
  if (!out.length) return '';
  return `<div class="card"><h2>Milestones reached</h2><ul class="yir-l">${out.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="note">Season marks are regular season. Career marks count every season since 1999 in Fumbull’s history.</p></div>`;
}
function comparePlayer(c) {
  const keys = COMPARE[c.pos]; if (!keys || !c.career) return '';
  const ci = Object.fromEntries(c.career.cols.map((x, i) => [x, i + 2])), prev = c.career.s.filter(r => r[0] === c.y - 1);
  if (!prev.length) return '';
  const pv = k => prev.reduce((a, r) => a + (r[ci[k]] || 0), 0), pg = prev.reduce((a, r) => a + (r[ci.games] || 0), 0);
  const fp = prev.reduce((a, r) => a + (r[ci[F.fmt === 'std' ? 'fantasy_points' : 'fantasy_points_ppr']] || 0), 0);
  const row = (l, va, vb, fmt, hi = true) => { const d = va - vb, good = !d ? '' : (d > 0) === hi ? 'good' : 'bad'; return `<tr><td class="l">${l}</td><td>${fmt(vb)}</td><td><b>${fmt(va)}</b></td><td class="${good}">${d ? (d > 0 ? '▲' : '▼') : '–'}</td></tr>`; };
  const n0 = v => Math.round(v).toLocaleString();
  return `<div class="card flush scroll"><h2>Compare to last year</h2><table><thead><tr><th class="l"></th><th>${c.y - 1}</th><th>${c.y}${c.cur ? ' so far' : ''}</th><th></th></tr></thead><tbody>
    ${row('Games', c.games, pg, n0)}${F.fmt !== 'half' && F.fmt !== 'custom' ? row(`${F.FMT[F.fmt]} points a game`, c.fpts / Math.max(1, c.games), fp / Math.max(1, pg), f1) : ''}
    ${keys.map(k => row(LAB[k][0].toUpperCase() + LAB[k].slice(1), c.tot[k] || 0, pv(k), n0, k !== 'passing_interceptions')).join('')}</tbody></table>
    <p class="note">Season totals, regular season.${c.cur ? ' This season is still going.' : ''}</p></div>`;
}
(F.slots.yirPlayer ||= []).push(c => [fantasyCard(c), playerMilestones(c), comparePlayer(c)].join(''));
F.yirKeys = KEYS;
}
