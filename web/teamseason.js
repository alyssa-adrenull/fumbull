/* Past team season pages (#ts-<team>-<year>): any team's finished season since 1999, with everything this season's page
   (teamView in app.js) has: results, efficiency, fantasy points allowed, usage, every team stat, and the add-on cards
   (F.slots.teamPast, one for each card in F.slots.team), plus the full schedule, leaders, and standings.
   Data: data/history/season-<year>.json and weeks-<year>.json (build_history.py), shared with history.js through
   F.histGet, and data/teamseasons/<year>.json (build_teamseasons.py); a season without that last file just has fewer cards. Linked from the main team page
   (#t-<team>, teamhist.js) and from each season page's standings. This season's page has the same address but is drawn
   by app.js (teamView). A Season dropdown above On this page (jumpnav.js moves .jn-pick there) on all three switches years. */
{
const F = window.Fumbull, { esc } = F;
const S = { s: {}, w: {}, x: {}, cats: null, years: [] };
const parse = h => { const m = h.match(/^ts-([a-z]{2,3})-(\d{4})$/i); return m && { id: m[1].toUpperCase(), y: +m[2] }; };
const need = h => {
  const q = parse(h); if (!q || (S.s[q.y] && S.w[q.y] !== undefined)) return null;
  return Promise.all([F.histGet(`season-${q.y}.json`), F.histGet(`weeks-${q.y}.json`).catch(() => null), F.histGet('seasons.json').catch(() => null), F.getJSON(`teamseasons/${q.y}.json`), F.getJSON('catalog.json')])
    .then(([s, w, seasons, x, cat]) => { S.x[q.y] = x; S.cats = cat?.cats; S.s[q.y] = s; S.w[q.y] = w; all = seasons || all; S.years = (all?.seasons || []).map(x => x.season); }).catch(() => { S.s[q.y] = null; S.w[q.y] = null; });
};
const RD = { WC: 'Wild Card', DIV: 'Divisional', CON: 'Conf. title', SB: 'Super Bowl' };
// Season dropdown: every season together first, then each one, newest first. fr = current franchise id, y = '' for all seasons
let all = null;
const rec = (w, l, t) => `${w}-${l}${t ? '-' + t : ''}`;
function seasonPick(fr, y) {
  const now = F.D?.T?.[fr], opts = now ? [['t-' + fr, '', 'All seasons'], [`ts-${fr}-${F.D.meta.season}`, F.D.meta.season, rec(now.w, now.l, now.t)]] : [];
  for (const s of all?.seasons || []) { const r = Object.values(s.teams).find(r => r[0] === fr); if (r && s.season !== F.D?.meta.season) opts.push([`ts-${fr}-${s.season}`, s.season, rec(r[1], r[2], r[3])]); }
  return `<section class="jn-pick" data-jnall><div class="wrap"><label><span>Season</span><select data-tsgo aria-label="Season">${opts.map(([h, s, r]) => `<option value="${esc(h)}"${s === y ? ' selected' : ''}>${s ? `${s} (${r})` : r}</option>`).join('')}</select></label></div></section>`;
}
F.slots.teamTop = [(t, y = F.D.meta.season) => {
  if (!all) F.histGet('seasons.json').then(x => { all = x; if (F.onTeam(t.id)) F.route(true); }).catch(() => {});
  return seasonPick(t.id, y);
}];
// keep the dropdown focused on the page it opens, so the keyboard can step through years
let refocus = false;
document.addEventListener('change', e => { const s = e.target.closest('[data-tsgo]'); if (s) { refocus = true; location.hash = s.value; } });
new MutationObserver(() => { const s = refocus && document.querySelector('[data-tsgo]'); if (s?.offsetParent && '#' + s.value === location.hash) { refocus = false; s.focus({ preventScroll: true }); } }).observe(document.getElementById('view'), { childList: true });
const DAY = F.dtf('en-US', { month: 'short', day: 'numeric' });
const n0 = x => Math.round(x || 0).toLocaleString();
const gLink = gid => `#hg-${gid.replace(/_/g, '-')}`;
const plink = p => p.id ? `<a href="#c-${esc(p.id)}">${F.nm(p.name)}</a>` : esc(p.name);
// Fantasy points in the reader's format. Custom scoring needs every raw stat, so it falls back to PPR here.
const fpName = () => F.fmt === 'custom' ? 'PPR' : F.FMT[F.fmt];
const fp = (std, rec) => std + rec * ({ std: 0, half: 0.5 }[F.fmt] ?? 1);

// One team's row of data/teamseasons as a team like the ones in teams.json, so app.js can draw it with the same code
const POSN = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const named = (keys, vals) => Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
function teamsOf(y) {
  const X = S.x[y];
  return X._teams ||= Object.fromEntries(Object.entries(X.t).map(([id, t]) => [id, { id, gp: t.gp, tot: named(X.keys, t.own), opp: named(X.keys, t.opp), allowed: named(POSN, t.fp), allowedRank: named(POSN, t.fpr) }]));
}
function skillCard(t) {
  const rows = t.sk.map(r => ({ p: { id: r[0], name: r[1] }, pos: r[2], g: r[3], pts: fp(r[4], r[5]), snap: r[6], ts: r[7] })).sort((a, b) => b.pts - a.pts);
  const snap = rows.some(r => r.snap != null), ts = rows.some(r => r.ts != null);
  return `<div class="card"><h2>Skill players</h2>
    <div class="scroll"><table><thead><tr><th class="l">Player</th><th>Pos</th><th>G</th><th>${fpName()}</th><th>Per game</th>${snap ? '<th>Snap %</th>' : ''}${ts ? '<th>Tgt share</th>' : ''}</tr></thead><tbody>
    ${rows.map(r => `<tr><td class="l">${plink(r.p)}</td><td>${esc(r.pos)}</td><td>${r.g}</td><td>${F.f1(r.pts)}</td><td>${F.f1(r.pts / Math.max(1, r.g))}</td>${snap ? `<td>${r.snap ? Math.round(r.snap) + '%' : '–'}</td>` : ''}${ts ? `<td>${r.ts ? F.pct(r.ts) : '–'}</td>` : ''}</tr>`).join('')}
    </tbody></table></div>${snap && ts ? '' : `<p class="note">${[snap ? '' : 'Snap counts start in 2013', ts ? '' : 'the play by play for 2003 to 2008 left out who incomplete passes were meant for, so there are no targets'].filter(Boolean).join(', and ').replace(/^t/, 'T')}.</p>`}</div>`;
}

function view(h) {
  const q = parse(h), s = q && S.s[q.y];
  if (!s) return F.notFound();
  // accept the current franchise id too (e.g. LV for the 2010 Raiders)
  const t = s.teams.find(x => x.id === q.id) || s.teams.find(x => x.fr === q.id);
  if (!t) return F.notFound();
  const id = t.id, y = q.y, wk = S.w[y]?.weeks || [];
  const col = Object.fromEntries(s.cols.map((c, i) => [c, i + 4]));
  const v = (r, k) => r[col[k]] || 0;
  const roster = s.players.filter(r => r[3] === id);
  const div = s.teams.filter(x => x.div === t.div).sort((a, b) => (b.w + b.t / 2) - (a.w + a.t / 2) || (b.pf - b.pa) - (a.pf - a.pa));
  const place = div.indexOf(t) + 1;
  const games = wk.flatMap(w => w.games.filter(g => g.a === id || g.h === id).map(g => ({ w, g })));
  const row = ({ w, g }) => { const home = g.h === id, us = home ? g.hs : g.as, them = home ? g.as : g.hs, opp = home ? g.a : g.h, res = us > them ? 'W' : us < them ? 'L' : 'T';
    const sp = (home ? 1 : -1) * g.sp, line = g.sp == null || g.sp === '' ? '–' : sp > 0 ? `-${sp}` : sp < 0 ? `+${-sp}` : 'Pick';
    return `<tr><td class="l">${w.kind === 'REG' ? w.wk : RD[w.kind] || w.kind}</td><td class="l nw">${g.day ? DAY.format(new Date(g.day + 'T12:00:00')) : ''}</td><td class="l">${home ? 'vs' : '@'} <a href="#ts-${esc(opp)}-${y}">${F.tmb(opp, 1)}</a></td><td class="l"><b class="${res === 'W' ? 'good' : res === 'L' ? 'bad' : 'tie'}">${res}</b> <a href="${gLink(g.gid)}">${us}-${them}</a>${g.ot ? ' (OT)' : ''}</td><td>${line}</td></tr>`; };
  const pl = r => `<a href="#c-${esc(r[0])}">${F.nm(r[1])}</a>`;
  const lead = (label, k, fmt = n0, min = 1) => { const top = roster.filter(r => v(r, k) >= min).sort((a, b) => v(b, k) - v(a, k)).slice(0, 3);
    return top.length ? `<div class="ts-lead"><h3>${esc(label)}</h3><ol>${top.map(r => `<li>${pl(r)} <span class="mute small">${esc(r[2])}</span><b>${fmt(v(r, k))}</b></li>`).join('')}</ol></div>` : ''; };
  const skill = roster.filter(r => v(r, 'attempts') || v(r, 'carries') || v(r, 'targets')).sort((a, b) => v(b, 'fantasy_points_ppr') - v(a, 'fantasy_points_ppr'));
  const years = S.years;
  const prev = years.includes(y - 1) ? y - 1 : null, next = years.includes(y + 1) ? y + 1 : null;
  const curTeam = F.D?.T?.[t.fr];
  const X = S.x[y], T = X && teamsOf(y), x = X?.t[t.fr], me = x && { ...T[t.fr], id, name: t.name }, n = s.teams.length, gp = Math.max(1, t.w + t.l + t.t);
  const slot = (k, ...a) => (F.slots[k] || []).map(f => { try { return f(...a) || ''; } catch (e) { console.error(e); return ''; } }).join('');
  if (me) {
    const eff = Object.fromEntries(x.g.map(r => [r[0], r]));
    me.games = games.map(({ w, g }) => { const home = g.h === id, pf = home ? g.hs : g.as, pa = home ? g.as : g.hs, e = w.kind === 'REG' && eff[w.wk];
      return { wk: w.wk, rd: RD[w.kind], home, opp: home ? g.a : g.h, pf, pa, res: pf > pa ? 'W' : pf < pa ? 'L' : 'T', href: gLink(g.gid), ...(e && { oe: e[1], de: e[2], sr: e[3], proe: e[4] }) }; });
  }
  const coaches = [...new Set(games.filter(({ w }) => w.kind === 'REG').map(({ g }) => g.h === id ? g.hc : g.ac).filter(Boolean))];
  const acts = `<div class="acts">${curTeam ? `<a class="btn on" href="#t-${esc(t.fr)}">All seasons</a>${slot('teamActs', curTeam, 'past')}` : ''}<a class="btn" href="#yir-${y}-t-${esc(t.fr)}"><span class="bi" aria-hidden="true">🗓️</span>Year in review</a>${coaches.map(c => `<a class="btn" href="#coach-${F.coachSlug(c)}">Coach: ${esc(c)}</a>`).join('')}</div>`;
  const P = me && F.teamParts, diff = t.pf - t.pa;
  const schedule = `<div class="card flush scroll"><h2>Schedule and results</h2>${games.length ? `<table><thead><tr><th class="l">Week</th><th class="l">Date</th><th class="l">Opponent</th><th class="l">Result</th><th>Line</th></tr></thead><tbody>${games.map(row).join('')}</tbody></table><p class="note">Line is the closing point spread for the ${esc(t.name)}: minus means they were favored.</p>` : '<p class="pad mute">No game-by-game results for this season.</p>'}</div>`;
  return `<section class="hero"><div class="wrap"><a class="crumb" href="#s-${y}">← ${y} season</a><p class="pv-k">${y} season</p>
    <div class="ph"><div class="tmb-big">${F.tmb(id)}</div><div class="who-t"><h1>${esc(t.name)}</h1></div>${acts}</div>
    <p>${rec(t.w, t.l, t.t)}, ${F.ord(place)} in the ${esc(t.div)}. ${t.po ? esc(t.po) + '.' : 'Missed the playoffs.'} They scored ${F.f1(t.pf / gp)} and allowed ${F.f1(t.pa / gp)} points a game (${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff)} for the season).</p>
    <div class="figs">${me ? `
      <div class="fig"><b>${F.sgn(x.oe)}</b><span>Offense EPA per play</span><small>${F.ord(x.or)} in the NFL</small></div>
      <div class="fig"><b>${F.sgn(x.de)}</b><span>Defense EPA per play allowed</span><small>${F.ord(x.dr)} in the NFL (lower is better)</small></div>
      <div class="fig"><b>${F.pct(me.tot.pbp_succ / me.tot.pbp_plays)}</b><span>Success rate</span><small>Pass rate ${F.pct(x.pr)}</small></div>
      <div class="fig"><b>${F.f1(x.ypg)}</b><span>Yards per game</span><small>Passing plus rushing</small></div>` : `<div class="fig"><b>${t.pf}</b><span>Points scored</span></div><div class="fig"><b>${t.pa}</b><span>Points allowed</span></div>`}
    </div>
    <p class="mt pl-links">${prev ? `<a class="btn" href="#ts-${esc(t.fr)}-${prev}">← ${prev}</a>` : ''}${next ? `<a class="btn" href="#ts-${esc(t.fr)}-${next}">${next}</a>` : ''}</p></div></section>${seasonPick(t.fr, y)}
  <section class="sec"><div class="wrap stack">
    <div class="grid2">
      <div class="stack">${me ? P.results(me.games) : ''}${schedule}</div>
      <div class="stack">
        <div class="card"><h2>Leaders</h2><div class="ts-leads">${lead('Passing yards', 'passing_yards')}${lead('Rushing yards', 'rushing_yards')}${lead('Receiving yards', 'receiving_yards')}${lead('Total TDs', 'td', n0)}${lead('Sacks', 'def_sacks', x => x.toFixed(1).replace(/\.0$/, ''), 0.5)}${lead('Interceptions', 'def_interceptions')}${lead('Tackles', 'tk')}</div></div>
        <div class="card flush scroll"><h2>${esc(t.div)} standings</h2><table><thead><tr><th class="l">Team</th><th>W-L</th><th>PF</th><th>PA</th></tr></thead><tbody>${div.map(x => `<tr${x === t ? ' class="me"' : ''}><td class="l"><a href="#ts-${esc(x.id)}-${y}">${F.tmb(x.id)}${esc(x.name)}</a></td><td>${rec(x.w, x.l, x.t)}</td><td>${x.pf}</td><td>${x.pa}</td></tr>`).join('')}</tbody></table></div>
        ${me ? `<div class="card"><h2>Fantasy points allowed per game</h2>${P.allowed(me)}</div>` : ''}
      </div>
    </div>
    ${me ? P.trends(me) + skillCard(x) : ''}
    <div class="card flush scroll"><h2>Offense</h2><table><thead><tr><th class="l stk">Player</th><th>Pos</th><th>G</th><th>Pass yds</th><th>Pass TD</th><th>Int</th><th>Rush yds</th><th>Rush TD</th><th>Rec</th><th>Rec yds</th><th>Rec TD</th><th>PPR</th></tr></thead><tbody>
      ${skill.map(r => `<tr><td class="l stk">${pl(r)}</td><td>${esc(r[2])}</td><td>${v(r, 'games')}</td><td>${n0(v(r, 'passing_yards'))}</td><td>${v(r, 'passing_tds')}</td><td>${v(r, 'passing_interceptions')}</td><td>${n0(v(r, 'rushing_yards'))}</td><td>${v(r, 'rushing_tds')}</td><td>${v(r, 'receptions')}</td><td>${n0(v(r, 'receiving_yards'))}</td><td>${v(r, 'receiving_tds')}</td><td><b>${F.f1(v(r, 'fantasy_points_ppr'))}</b></td></tr>`).join('')}</tbody></table>
      <p class="note">Regular season. A player is listed with his last team that season.</p></div>
    ${me ? P.stats(me, Object.values(T), S.cats) + slot('teamPast', { id: t.fr, name: t.name, y, X, t: x, n, link: plink, fp, fpName: fpName() }) : ''}
  </div></section>`;
}
// derived columns for the leaders
const _v = view;
F.pages.push({ id: 'teamseason', match: h => /^ts-[a-z]{2,3}-\d{4}$/i.test(h) && parse(h).y !== F.D.meta.season, nav: 'teams', need, view: h => {
  const q = parse(h), s = q && S.s[q.y];
  if (s && !s._td) { // add total TDs and tackles once per season file
    s._td = 1; const i = k => s.cols.indexOf(k) + 4, len = 4 + s.cols.length;
    s.cols = [...s.cols, 'td', 'tk'];
    s.players.forEach(r => { r.length = len; r.push((r[i('rushing_tds')] || 0) + (r[i('receiving_tds')] || 0), (r[i('def_tackles_solo')] || 0) + (r[i('def_tackle_assists')] || 0)); });
  }
  return _v(h);
} });
F.search.push(q => { const m = q.match(/\b(19|20)(\d{2})\b/); if (!m) return [];
  const y = +(m[1] + m[2]), t = (F.D?.teams || []).find(t => q.includes(t.name.split(' ').pop().toLowerCase()) || new RegExp(`\\b${t.id.toLowerCase()}\\b`).test(q));
  return t && y >= 1999 && y <= F.D.meta.season ? [{ href: `#ts-${t.id}-${y}`, l: `${y} ${t.name}`, s: 'Season page: results, stats, and leaders' }] : []; });
}
