/* Public profiles (#u-<display name>) and the profile settings card on #account (account.js).
   Off until the owner makes it public. The owner picks what shows: daily trivia streak, pick'em record and rank,
   mini games, a trophy case with every season's results, NFL and college My team, a short bio, and their Sleeper fantasy team. For Sleeper only the league and user ids
   are saved; the visitor's browser reads the team name, record, and roster from Sleeper's public API.
   Share: a brag card image (canvas, like the other share cards) and the profile link. */
{
const F = window.Fumbull, { esc } = F;
const SL_API = 'https://api.sleeper.app/v1';
const P = { name: '', data: null, err: '', busy: null, fan: {}, msg: '' }; // fan: Sleeper data by "lid|uid"
let cfbT = null; // college teams by id, for names and colours
const link = name => `https://fumbull.com/#u-${encodeURIComponent(name)}`;
F.profileHref = name => `#u-${encodeURIComponent(name)}`;
const nameOf = h => { try { return decodeURIComponent(h.slice(2)); } catch { return ''; } };

async function cfbLoad() { if (!cfbT) { const t = await F.getJSON('cfb/teams.json'); cfbT = Object.fromEntries((t || []).map(x => [x.id, x])); } }
async function fanLoad(sl) {
  const k = `${sl.lid}|${sl.uid}`; if (P.fan[k]) return;
  const get = p => fetch(SL_API + p).then(r => { if (!r.ok) throw new Error(); return r.json(); });
  try {
    const [lg, rosters, users] = await Promise.all([get(`/league/${sl.lid}`), get(`/league/${sl.lid}/rosters`), get(`/league/${sl.lid}/users`)]);
    const mine = rosters.find(r => r.owner_id === sl.uid || (r.co_owners || []).includes(sl.uid));
    if (!mine) throw new Error();
    const u = users.find(x => x.user_id === sl.uid), st = r => r.settings || {};
    const pts = r => (st(r).fpts || 0) + (st(r).fpts_decimal || 0) / 100;
    const order = [...rosters].sort((a, b) => (st(b).wins || 0) - (st(a).wins || 0) || pts(b) - pts(a));
    P.fan[k] = { league: lg?.name || 'League', season: lg?.season, team: u?.metadata?.team_name || u?.display_name || 'My team',
      w: st(mine).wins || 0, l: st(mine).losses || 0, t: st(mine).ties || 0, pf: pts(mine), place: order.indexOf(mine) + 1, size: rosters.length,
      starters: (mine.starters || []).filter(x => x && x !== '0'), players: mine.players || [] };
  } catch { P.fan[k] = { err: true }; }
}
function load(name) {
  if (P.name === name && (P.data || P.err)) return null;
  if (P.busy) return P.busy.then(() => load(name)); // another profile, or an earlier visit, is still loading
  return P.busy = (async () => {
    P.name = name; P.data = null; P.err = '';
    try {
      const r = await fetch(`/api/profile?name=${encodeURIComponent(name)}`, { credentials: 'same-origin', cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 404 && j.error ? j.error : 'Profiles aren\'t available right now.');
      P.data = j;
      await Promise.all([j.cfb ? cfbLoad() : null, j.sleeper ? fanLoad(j.sleeper) : null]);
    } catch (e) { P.err = e.message; }
    P.busy = null;
  })();
}

/* ---------- the profile page ---------- */
const sl2p = () => (F._slp ||= Object.fromEntries(F.D.players.filter(p => p.sl).map(p => [p.sl, p])));
const POS_ORDER = { QB: 0, RB: 1, WR: 2, TE: 3, K: 4, DEF: 5 };
function fanCard(d) {
  const f = d.sleeper && P.fan[`${d.sleeper.lid}|${d.sleeper.uid}`];
  if (!f) return '';
  if (f.err) return `<div class="card"><h2>Fantasy team</h2><p class="mute">Couldn't load this Sleeper team just now.</p></div>`;
  const M = sl2p(), row = id => { const p = M[id]; return p ? `<li><a href="#p-${esc(p.id)}">${esc(p.name)}</a> <span class="mute small">${esc(p.pos)}, ${esc(p.team || 'FA')}</span></li>` : ''; };
  const bench = f.players.filter(x => !f.starters.includes(x)).sort((a, b) => (POS_ORDER[M[a]?.pos] ?? 9) - (POS_ORDER[M[b]?.pos] ?? 9));
  return `<div class="card"><h2>Fantasy team</h2><p><b>${esc(f.team)}</b> in ${esc(f.league)}${f.season ? ` (${esc(f.season)})` : ''}</p>
    <div class="kv"><div><span>Record</span><b>${f.w}-${f.l}${f.t ? `-${f.t}` : ''}</b></div><div><span>Place</span><b>${F.ord(f.place)} of ${f.size}</b></div><div><span>Points for</span><b>${F.f1(f.pf)}</b></div></div>
    <div class="grid2 pf-roster"><div><h3>Starters</h3><ul class="pf-list">${f.starters.map(row).join('') || '<li class="mute">No lineup set</li>'}</ul></div><div><h3>Bench</h3><ul class="pf-list">${bench.map(row).join('') || '<li class="mute">Empty</li>'}</ul></div></div>
    <p class="note">From Sleeper, read live by your browser.</p></div>`;
}

/* ---------- trophy case: trophies and results by season (trophy_case() on the server) ---------- */
const TC = { // each season-long game: icon, name, page, and its result in words
  pickem: ['🏈', 'Pick\'em', 'pickem', x => F.wlt(x.w, x.l, x.t)],
  survivor: ['🛟', 'Survivor pool', 'survivor', x => `${many(x.n, 'week')} survived${x.out ? `, out in week ${x.out}` : ''}`],
  standings: ['🔮', 'Predict the standings', 'predict-standings', x => `${many(x.off, 'game')} off${x.over ? `, ${many(x.exact, 'exact record')}` : ''}`],
  bracket: ['🗂️', 'Playoff bracket', 'bracket', x => `${many(x.pts, 'point')}${x.champ ? `, picked the ${F.nick(x.champ)}` : ''}`],
  pofantasy: ['🏟️', 'Playoff fantasy', 'playoff-fantasy', x => `${F.f1(x.pts)} points`],
  props: ['📋', 'Super Bowl prop sheet', 'props', x => `${x.pts} of ${x.done} right`],
  squares: ['🔢', 'Super Bowl squares', 'squares', x => `${many(x.squares, 'square')}, ${many(x.won, 'quarter')} won`],
  bingo: ['🎱', 'Football bingo', 'bingo', x => `${many(x.won, 'bingo')} in ${many(x.games, 'game')}`],
  leagues: ['👑', 'Fantasy leagues', 'leagues', x => `${many(x.n, 'league')}, ${many(x.weeks, 'week')} with the best lineup`],
};
const many = (n, w, ws) => `${n} ${n === 1 ? w : ws || `${w}s`}`;
const andList = a => a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')}, and ${a.at(-1)}`;
const CUPS = { 1: ['gold', '1st place'], 2: ['silver', '2nd place'], 3: ['bronze', '3rd place'] };
const dailyGame = id => id === 'trivia' ? { i: '🧠', t: 'Daily trivia' } : (F.mgGames || []).find(g => g.id === id) || { i: '🎮', t: id };
/* [color, icon, title, what it was for, how many times] for every trophy in one season */
function trophies(s) {
  const G = s.games, out = [];
  for (const k in TC) if (G[k]?.cup) out.push([CUPS[G[k].cup][0], TC[k][0], CUPS[G[k].cup][1], TC[k][1], 1]);
  out.sort((a, b) => a[2].localeCompare(b[2]));
  G.leagues?.places.forEach((n, i) => n && out.push([CUPS[i + 1][0], '👑', i ? CUPS[i + 1][1] : 'League champion', 'Fantasy leagues', n]));
  if (G.leagues?.weeks) out.push(['teal', '👑', 'Best lineup of the week', many(G.leagues.weeks, 'week'), G.leagues.weeks]);
  if (G.leagues?.riv) out.push(['teal', '⚔️', 'Rivalry week winner', 'Fantasy leagues', G.leagues.riv]);
  if (G.bracket?.hit) out.push(['teal', '🏆', 'Called the champion', `Picked the ${F.nick(G.bracket.champ)}`, 1]);
  if (G.pickem?.weeks.length) out.push(['teal', '🏈', 'Pick\'em week winner', `Week${G.pickem.weeks.length > 1 ? 's' : ''} ${andList(G.pickem.weeks)}`, G.pickem.weeks.length]);
  if (G.bingo?.first) out.push(['teal', '🎱', 'First to bingo', many(G.bingo.first, 'game'), G.bingo.first]);
  if (G.squares?.won) out.push(['teal', '🔢', 'Winning square', `${many(G.squares.won, 'quarter')} of the Super Bowl`, G.squares.won]);
  for (const [id, x] of Object.entries(s.daily)) if (x.top) out.push(['teal', dailyGame(id).i, 'Best of the day', dailyGame(id).t, x.top]);
  return out;
}
const trophyCount = d => (d.trophies || []).reduce((n, s) => n + trophies(s).reduce((a, t) => a + t[4], 0), 0);
const cupSVG = `<svg viewBox="0 0 64 64" aria-hidden="true"><path class="h" d="M17 12H6c0 13 5 20 14 21M47 12h11c0 13-5 20-14 21"/><path d="M15 6h34v14c0 12-7 20-17 20S15 32 15 20z"/><path d="M28 39h8v9h-8z"/><path d="M19 48h26v8H19z"/></svg>`;
F.cupSVG = cupSVG; // the league page's champion
function trophyCase(d) {
  const all = d.trophies; // not sent when it's switched off
  if (!all || (!all.length && !d.own)) return '';
  const n = trophyCount(d);
  const season = (s, i) => {
    const T = trophies(s), k = T.reduce((a, t) => a + t[4], 0);
    const shelf = T.length ? `<ul class="tc-shelf">${T.map(([c, icon, t, sub, x]) => `<li class="tc-${c}"><span class="tc-cup">${cupSVG}<i aria-hidden="true">${icon}</i>${x > 1 ? `<em>×${x}</em>` : ''}</span><b>${esc(t)}</b><small>${esc(sub)}</small></li>`).join('')}</ul>`
      : `<p class="mute">No trophies ${s.season === all[0].season ? 'yet' : 'this season'}.</p>`;
    const rows = Object.keys(TC).filter(g => s.games[g]).map(g => { const x = s.games[g], [icon, t, page, say] = TC[g];
      return `<tr><td class="l"><a href="#${page}">${icon} ${esc(t)}</a></td><td class="l">${esc(say(x))}</td><td class="l">${x.rank ? `${F.ord(x.rank)} of ${x.of}${x.over ? '' : ' so far'}` : '–'}</td></tr>`; });
    for (const [id, x] of Object.entries(s.daily)) { const g = dailyGame(id);
      rows.push(`<tr><td class="l"><a href="#${id === 'trivia' ? 'trivia' : `minigames-${esc(id)}`}">${g.i} ${esc(g.t)}</a></td><td class="l">${many(x.days, 'day')}, best streak ${x.best}</td><td class="l">${x.top ? `Best on ${many(x.top, 'day')}` : '–'}</td></tr>`); }
    return `<details class="tc-season"${i ? '' : ' open'}><summary><b>${s.season} season</b><span class="mute">${k ? many(k, 'trophy', 'trophies') : 'No trophies'}</span></summary>${shelf}
      <div class="scroll"><table><thead><tr><th class="l">Game</th><th class="l">Result</th><th class="l">Place</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></details>`;
  };
  return `<div class="card tc" id="trophy-case"><div class="head"><h2>Trophy case</h2>${n ? `<b class="tc-n">🏆 ${n}</b>` : ''}</div>
    ${all.map(season).join('') || '<p>Your results for the whole season go here once you play: <a href="#pickem">pick\'em</a>, the <a href="#bracket">playoff bracket</a>, <a href="#bingo">bingo</a>, the <a href="#minigames">mini games</a>, and more.</p>'}
    <p class="note">Gold, silver, and bronze cups are for a top three finish once a season-long game is over. Teal cups are for winning a pick'em week, having the best result of the day in a daily game, the week's best lineup or rivalry week in a fantasy league, being first to a bingo, winning a quarter in Super Bowl squares, or calling the champion in the bracket. Finishing first only counts with someone behind you. A season runs from March through February.</p></div>`;
}

function view(h) {
  const name = nameOf(h);
  if (P.busy || P.name !== name) return F.loadingHTML();
  const d = P.data;
  if (!d) return `<section class="hero ink"><div class="wrap"><h1>Profile not found</h1><p>${esc(P.err)}</p><p><a class="btn on" href="#account">Make your own profile</a></p></div></section>`;
  const T = d.nfl && F.D.T[d.nfl], C = d.cfb && cfbT?.[d.cfb];
  const tv = d.trivia, pk = d.pickem;
  const hero = `<section class="hero ink pf-hero"><div class="wrap"><h1>${esc(d.name)}</h1><p>${d.bio ? esc(d.bio) : 'Fumbull fan'}</p>
    <p class="mute small">On Fumbull since ${new Date(d.since * 1000).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}${T ? ` · ${esc(T.name)} fan` : ''}${C ? ` · ${esc(C.school)} fan` : ''}</p>
    <div class="controls"><button class="btn on" data-pfcard="1"><span class="bi" aria-hidden="true">📣</span>Share brag card</button><button class="btn" data-pflink="1">Copy profile link</button>${d.own ? '<a class="btn" href="#account">Profile and account settings</a>' : ''}</div>
    <p class="small" id="pf-msg" aria-live="polite">${esc(P.msg)}</p></div></section>`;
  const own = d.own && !d.public ? '<div class="card ac-ok"><b>Only you can see this.</b> Your profile is private. Turn on "Make my profile public" on <a href="#account">your account</a> to share it.</div>' : '';
  const sq = tv ? tv.recent.map(r => r.won ? '🟩' : '⬛').join('') : '';
  const trivia = tv ? `<div class="card"><h2>Daily trivia</h2><div class="kv"><div><span>Streak</span><b>${tv.cur} 🔥</b></div><div><span>Best streak</span><b>${tv.best}</b></div><div><span>Solved</span><b>${tv.wins} of ${tv.played}</b></div><div><span>Average guesses</span><b>${tv.avg ?? '–'}</b></div></div>${sq ? `<p class="tv-sq" aria-label="Last 7 days">${sq}</p>` : ''}<p><a href="#trivia">Play today's puzzle</a></p></div>` : '';
  const pick = pk ? `<div class="card"><h2>Pick'em</h2><div class="kv"><div><span>Season record</span><b>${pk.w}-${pk.l}${pk.t ? `-${pk.t}` : ''}</b></div><div><span>Win rate</span><b>${pk.w + pk.l ? Math.round(pk.w / (pk.w + pk.l) * 100) + '%' : '–'}</b></div><div><span>Rank</span><b>${pk.rank ? `${pk.rank} of ${pk.players}` : '–'}</b></div></div><p><a href="#pickem">Play pick'em</a></p></div>` : '';
  const teams = T || C ? `<div class="card"><h2>My teams</h2><div class="pf-teams">${T ? `<a class="pf-team" href="#t-${esc(T.id)}" data-s="--tc:${F.teamColor(T.id)};--tf:${F.teamInk(T.id)}"><small>NFL</small><b>${esc(T.name)}</b><span>${T.w}-${T.l}${T.t ? `-${T.t}` : ''}</span></a>` : ''}${C ? `<a class="pf-team" href="#college-t-${C.id}" data-s="--tc:${esc(C.color || '#1E6C7B')};--tf:#fff"><small>College</small><b>${esc(C.school)} ${esc(C.mascot || '')}</b><span>${C.w}-${C.l}</span></a>` : ''}</div></div>` : '';
  // mini games: streak and place on this week's and the all-time board, for each game they've played
  const GN = Object.fromEntries((F.mgGames || []).map(x => [x.id, x])), place = r => r ? `${F.ord ? F.ord(r.rank) : r.rank} of ${r.of}` : '–';
  const mg = d.games?.length ? `<div class="card flush scroll"><h2>Mini games</h2><table><thead><tr><th class="l">Game</th><th>Streak</th><th>Best streak</th><th>Days</th><th>This week</th><th>All time</th></tr></thead><tbody>${d.games.map(x => `<tr><td class="l"><a href="#minigames-${esc(x.game)}">${GN[x.game] ? `${GN[x.game].i} ${esc(GN[x.game].t)}` : esc(x.game)}</a></td><td>${x.cur ? `${x.cur} 🔥` : 0}</td><td>${x.best}</td><td>${x.days}</td><td>${place(x.week)}</td><td>${place(x.all)}</td></tr>`).join('')}</tbody></table><p class="note">Places are on each game's leaderboard. <a href="#minigames">Play the mini games</a></p></div>` : '';
  const bx = d.games && F.mgBadges ? F.mgBadges({ games: Object.fromEntries(d.games.map(x => [x.game, x])), slate: d.slate }) : [];
  const badges = bx.length ? `<div class="card"><h2>Badges</h2>${F.mgBadgeList(bx)}<p class="note">Earned in the <a href="#minigames">mini games</a>.</p></div>` : '';
  const body = [own, trophyCase(d), `<div class="grid2">${trivia}${pick}</div>`, badges, mg, teams, fanCard(d)].filter(x => x && x !== '<div class="grid2"></div>').join('');
  return `${hero}<section class="sec"><div class="wrap stack">${body || '<p class="mute">Nothing shared yet.</p>'}</div></section>`;
}

/* ---------- brag card ---------- */
function bragCard(d) {
  const K = F.cardKit, f = d.sleeper && P.fan[`${d.sleeper.lid}|${d.sleeper.uid}`], T = d.nfl && F.D.T[d.nfl], C = d.cfb && cfbT?.[d.cfb];
  const lines = [];
  if (d.trivia) lines.push([`${d.trivia.cur}-day trivia streak`, `Best ${d.trivia.best} · ${d.trivia.wins} solved`]);
  const nt = trophyCount(d);
  if (nt) lines.push([many(nt, 'trophy', 'trophies'), 'In the trophy case']);
  const nb = d.games && F.mgBadges ? F.mgBadges({ games: Object.fromEntries(d.games.map(x => [x.game, x])), slate: d.slate }).length : 0;
  if (nb) lines.push([`${nb} mini game badge${nb === 1 ? '' : 's'}`, 'Earned on Fumbull']);
  const topMg = (d.games || []).filter(x => x.cur).sort((a, b) => b.cur - a.cur)[0];
  if (topMg) { const G = (F.mgGames || []).find(x => x.id === topMg.game); lines.push([`${topMg.cur}-day ${G ? G.t : 'mini game'} streak`, topMg.all ? `${F.ord ? F.ord(topMg.all.rank) : topMg.all.rank} of ${topMg.all.of} all time` : '']); }
  if (d.pickem && (d.pickem.w || d.pickem.l)) lines.push([`Pick'em ${d.pickem.w}-${d.pickem.l}${d.pickem.t ? `-${d.pickem.t}` : ''}`, d.pickem.rank ? `Ranked ${d.pickem.rank} of ${d.pickem.players}` : '']);
  if (f && !f.err) lines.push([`${f.team}: ${f.w}-${f.l}${f.t ? `-${f.t}` : ''}`, `${F.ord(f.place)} of ${f.size} in ${f.league}`]);
  if (T || C) lines.push([[T?.name, C?.school].filter(Boolean).join(' · '), 'My teams']);
  return { title: `${d.name} on Fumbull`, file: `fumbull-${F.slug(d.name)}.png`, draw(ctx, logo) {
    K.frame(ctx, logo, 'Fan profile');
    ctx.textAlign = 'left';
    let bx = 1140; for (const t of [C, T?.id]) { const w = K.badge(ctx, t, bx, 146, 60, true); if (w) bx -= w + 16; }
    K.fit(ctx, d.name, 800, 64, K.RUB, bx - 60 - (bx < 1140 ? 12 : 0)); ctx.fillStyle = K.SC.cream; ctx.fillText(d.name, 60, 200);
    lines.slice(0, 4).forEach(([a, b], i) => {
      const y = 270 + i * 72;
      ctx.fillStyle = K.SC.amber; ctx.fillRect(60, y - 30, 6, 40);
      ctx.font = `800 34px ${K.RUB}`; ctx.fillStyle = K.SC.cream; ctx.fillText(a.slice(0, 40), 84, y);
      const w = ctx.measureText(a.slice(0, 40)).width;
      if (b) { ctx.font = `600 22px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText(b.slice(0, 50), Math.min(84 + w + 20, 820), y); }
    });
    if (!lines.length) { ctx.font = `600 30px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText('Never fumbles the stats.', 60, 280); }
    ctx.font = `700 24px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText(`fumbull.com/#u-${d.name.replace(/ /g, '%20')}`.slice(0, 60), 60, 560);
  } };
}

/* ---------- settings card on #account ---------- */
(F.slots.account ||= []).push(me => {
  const p = me.profile, sl = F.SL, myN = F.myTeam?.() || '', myC = F.store.get('cfmyteam', 0) || 0;
  const nflOpts = [...(F.D?.teams || [])].sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${t.id}"${(p.nfl || '') === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  const slOn = !!p.sleeper, slSame = sl && p.sleeper && p.sleeper.lid === sl.lid;
  const cfbName = id => cfbT?.[id]?.school || (id ? `College team ${id}` : '');
  if (!cfbT) cfbLoad().then(() => location.hash.startsWith('#account') && F.route(true)); // every college team for the dropdown
  return `<div class="card" id="pf-edit"><div class="head"><h2>Your profile</h2>${p.public ? `<a class="btn sm" href="${F.profileHref(me.user.name)}">View profile</a>` : `<a class="btn sm ghost" href="${F.profileHref(me.user.name)}">Preview</a>`}</div>
    <p>Share your streaks and records with a link and a brag card. Choose what shows, and nothing is public until you switch it on.</p>
    <form id="pf-form" class="pf-form">
      <label class="ac-check"><input type="checkbox" id="pf-public"${p.public ? ' checked' : ''}> <b>Make my profile public</b> <span class="mute small">(anyone with the link can see it, and your name links to it on leaderboards)</span></label>
      <label class="ac-check"><input type="checkbox" id="pf-trivia"${p.trivia ? ' checked' : ''}> Show my daily trivia streak</label>
      <label class="ac-check"><input type="checkbox" id="pf-pickem"${p.pickem ? ' checked' : ''}> Show my pick'em record and rank</label>
      <label class="ac-check"><input type="checkbox" id="pf-games"${p.games !== false ? ' checked' : ''}> Show my mini game streaks and leaderboard places</label>
      <label class="ac-check"><input type="checkbox" id="pf-trophies"${p.trophies !== false ? ' checked' : ''}> Show my trophy case <span class="mute small">(season results and trophies from every game, minus the ones you hide above)</span></label>
      <div class="grid2"><label class="small">NFL team <select id="pf-nfl"><option value="">None</option>${nflOpts}</select>${myN && myN !== p.nfl ? `<button class="link" type="button" data-pfuse="nfl" data-v="${myN}">Use My team (${esc(myN)})</button>` : ''}</label>
      <label class="small">College team <select id="pf-cfb"><option value="0">None</option>${cfbT ? Object.values(cfbT).sort((a, b) => a.school.localeCompare(b.school)).map(t => `<option value="${t.id}"${t.id === p.cfb ? ' selected' : ''}>${esc(t.school)}${t.mascot ? ` ${esc(t.mascot)}` : ''}</option>`).join('') : p.cfb ? `<option value="${p.cfb}" selected>${esc(cfbName(p.cfb))}</option>` : ''}</select>${myC && myC !== p.cfb && cfbT?.[myC] ? `<button class="link" type="button" data-pfuse="cfb" data-v="${myC}">Use my college team (${esc(cfbName(myC))})</button>` : ''}</label></div>
      <label class="ac-check"><input type="checkbox" id="pf-sl"${slOn ? ' checked' : ''}${!sl && !slOn ? ' disabled' : ''}> Show my Sleeper fantasy team, record, and roster
        <span class="mute small">${sl ? `(${esc(sl.lname)}${slOn && !slSame ? '; saving switches to this league' : ''})` : slOn ? '(the league you linked before)' : '(link a Sleeper league on <a href="#fantasy">Fantasy</a> first)'}</span></label>
      <label class="small">Bio <input id="pf-bio" maxlength="160" value="${esc(p.bio || '')}" placeholder="Optional, up to 160 characters"></label>
      <div class="controls"><button class="btn on" type="submit">Save profile</button>${p.public ? `<button class="btn" type="button" data-pfcopy="1">Copy profile link</button>` : ''}</div>
      <p class="mute small" id="pf-emsg" aria-live="polite"></p>
    </form>
    </div>`;
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'pf-form') return;
  e.preventDefault();
  const g = id => document.getElementById(id), me = F.account.me, sl = F.SL;
  const keepSl = g('pf-sl').checked ? (sl ? { lid: String(sl.lid), uid: String(sl.uid) } : me.profile.sleeper) : null;
  const body = { public: g('pf-public').checked, trivia: g('pf-trivia').checked, pickem: g('pf-pickem').checked, games: g('pf-games').checked, trophies: g('pf-trophies').checked, nfl: g('pf-nfl').value, cfb: +g('pf-cfb').value || 0, sleeper: keepSl, bio: g('pf-bio').value };
  const m = g('pf-emsg');
  try { F.account.set(await F.account.api('me/profile', body)); P.name = ''; F.route(true); setTimeout(() => { const n = document.getElementById('pf-emsg'); if (n) n.textContent = 'Saved.'; }); }
  catch (err) { if (m) m.textContent = err.message; }
});
const copy = async (txt, el) => { const m = document.getElementById(el); try { await navigator.clipboard.writeText(txt); if (m) m.textContent = 'Link copied.'; } catch { if (m) m.textContent = txt; } };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pfcard],[data-pflink],[data-pfcopy],[data-pfuse]'); if (!b) return;
  if (b.dataset.pfuse) { const s = document.getElementById(b.dataset.pfuse === 'cfb' ? 'pf-cfb' : 'pf-nfl'); if (s) s.value = b.dataset.v; b.remove(); return; }
  if (b.dataset.pfcopy) { copy(link(F.account.me.user.name), 'pf-emsg'); return; }
  const d = P.data; if (!d) return;
  if (b.dataset.pflink) { if (navigator.share) navigator.share({ title: `${d.name} on Fumbull`, url: link(d.name) }).catch(() => {}); else copy(link(d.name), 'pf-msg'); }
  else if (b.dataset.pfcard) F.share(bragCard(d));
});
// leaving a profile forgets it, so the next visit has fresh numbers and a private one is gone after signing out
addEventListener('hashchange', () => { P.msg = ''; if (!location.hash.startsWith('#u-')) P.name = ''; });

F.pages.push({ id: 'profile', match: h => h.startsWith('u-'), nav: '', need: h => load(nameOf(h)), view });
}
