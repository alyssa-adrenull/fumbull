/* Ask Fumbull (#ask?q=...): plain questions about player stats, answered with a table. "Most rushing yards in
   December", "most passing TDs in a game in the snow", "most receptions per game against the Bills since 2015",
   "Josh Allen's most rushing yards in a game". Reads the question for a stat, most or fewest, total or in a game or
   per game or in a season, a time span (season, years, decade, month, weekday), playoffs or regular season, home or
   road, wins or losses, weather, a team, an opponent, a position, and a player. Everything runs in the browser over
   the game finder's data (data/finder/<season>.json, every player game since 1999); nothing is sent anywhere.
   Chips under the answer change the span or the kind of total without retyping. Also offered from the header search. */
{
const F = window.Fumbull, { esc } = F;
let IDX = null;
const DATA = {}, busy = {};
const K = () => F.finderKit;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// Stat phrases, most specific first. The key is a game finder column (td = rushing + receiving TDs, scrim = rushing + receiving yards).
const STATS = [
  [/(?:passing|pass|throwing) (?:yards|yds)|yards passing|passing yardage/, 'pyd', 'passing yards'],
  [/(?:passing|pass) (?:td|tds|touchdowns)|(?:td|touchdown) passes|passing scores/, 'ptd', 'passing touchdowns'],
  [/(?:rushing|rush|running|ground) (?:yards|yds)|yards rushing/, 'ryd', 'rushing yards'],
  [/(?:rushing|rush|running) (?:td|tds|touchdowns)|(?:td|touchdown) runs/, 'rtd', 'rushing touchdowns'],
  [/(?:receiving|rec) (?:yards|yds)|yards receiving/, 'reyd', 'receiving yards'],
  [/(?:receiving|rec) (?:td|tds|touchdowns)|(?:td|touchdown) catches/, 'retd', 'receiving touchdowns'],
  [/scrimmage|total yards|all-purpose/, 'scrim', 'scrimmage yards'],
  [/receptions|catches/, 'rec', 'receptions'], [/targets/, 'tgt', 'targets'], [/carries|rushes|rushing attempts/, 'car', 'carries'],
  [/completions/, 'cmp', 'completions'], [/(?:pass|passing) attempts/, 'att', 'pass attempts'],
  [/(?:interceptions|ints|picks) thrown|thrown (?:interceptions|picks)/, 'int', 'interceptions thrown'],
  [/sacks/, 'sk', 'sacks'], [/interceptions|\bints\b|\bpicks\b/, 'dint', 'interceptions'], [/tackles/, 'tkl', 'solo tackles'],
  [/forced fumbles/, 'ff', 'forced fumbles'], [/fumbles/, 'fl', 'fumbles lost'],
  [/longest field goal|longest fg/, 'fgl', 'longest field goal'], [/field goals|\bfgs?\b/, 'fgm', 'field goals made'],
  [/fantasy|ppr/, 'ppr', 'PPR fantasy points'], [/touchdowns|\btds?\b/, 'td', 'touchdowns'], [/yards/, 'scrim', 'scrimmage yards'],
];
const POSW = { qb: 'QB', quarterback: 'QB', rb: 'RB', 'running back': 'RB', wr: 'WR', receiver: 'WR', 'wide receiver': 'WR', te: 'TE', 'tight end': 'TE', kicker: 'K', defender: 'DEF', defensive: 'DEF' };
const MODES = [['total', 'Total'], ['game', 'In a game'], ['avg', 'Per game'], ['season', 'In a season']];
const EXAMPLES = ['Most rushing yards in December', 'Most passing TDs in a game in the snow', 'Most receptions per game since 2020', 'Most sacks in the playoffs', 'Most receiving yards against the Cowboys', 'Most PPR points in a season by a tight end', 'Most rushing TDs on Thursday', 'Fewest interceptions thrown per game this season'];

// "Fewest" only counts games where the player had the volume the stat needs (a receiver's zero interceptions don't count).
const VOL = { pyd: ['att', 10], ptd: ['att', 10], int: ['att', 10], cmp: ['att', 10], att: ['att', 10], ryd: ['car', 5], rtd: ['car', 5], car: ['car', 5], reyd: ['tgt', 3], retd: ['tgt', 3], rec: ['tgt', 3], tgt: ['tgt', 3], fgm: ['fga', 1], fgl: ['fga', 1] };
const cur = () => IDX?.seasons?.[IDX.seasons.length - 1] || F.D.meta?.season || new Date().getFullYear();

// ---- forgiving reading: abbreviations, singular or plural, and small typos ----
// Words are mapped to the forms the rules below expect; anything else close to a known word (one letter off, two for
// long words) is corrected, unless it's part of a team or player name.
const WORDS = { yard: 'yards', yd: 'yards', yds: 'yards', yrd: 'yards', yrds: 'yards', yardage: 'yards', td: 'touchdowns', tds: 'touchdowns', touchdown: 'touchdowns', tdowns: 'touchdowns',
  rush: 'rushing', rushin: 'rushing', run: 'rushing', pass: 'passing', passin: 'passing', recv: 'receiving', recieving: 'receiving', receiv: 'receiving',
  recs: 'receptions', reception: 'receptions', receptions: 'receptions', recep: 'receptions', catch: 'catches', carry: 'carries', att: 'attempts', attempt: 'attempts',
  int: 'interceptions', ints: 'interceptions', interception: 'interceptions', pick: 'picks', sack: 'sacks', tackle: 'tackles', tkl: 'tackles', tkls: 'tackles',
  target: 'targets', tgt: 'targets', tgts: 'targets', completion: 'completions', comp: 'completions', comps: 'completions', cmp: 'completions',
  fumble: 'fumbles', point: 'points', pts: 'points', fpts: 'fantasy points', ff: 'forced fumbles', fg: 'field goals', fgs: 'field goals', goal: 'goals',
  game: 'game', gm: 'game', gms: 'games', szn: 'season', yr: 'year', yrs: 'years', qbs: 'qb', rbs: 'rb', wrs: 'wr', tes: 'te',
  jan: 'january', feb: 'february', sep: 'september', sept: 'september', oct: 'october', nov: 'november', dec: 'december',
  sun: 'sunday', mon: 'monday', thu: 'thursday', thur: 'thursday', thurs: 'thursday', sat: 'saturday', playoff: 'playoffs', postseason: 'playoffs' };
const VOCAB = [...new Set(['yards', 'touchdowns', 'rushing', 'passing', 'receiving', 'receptions', 'catches', 'carries', 'rushes', 'attempts', 'completions', 'interceptions', 'thrown',
  'sacks', 'tackles', 'targets', 'fumbles', 'forced', 'field', 'goals', 'longest', 'fantasy', 'points', 'scrimmage', 'most', 'fewest', 'least', 'single', 'season', 'game', 'games',
  'average', 'against', 'versus', 'playoffs', 'regular', 'super', 'bowl', 'home', 'road', 'wins', 'losses', 'snow', 'rain', 'cold', 'freezing', 'wind', 'windy', 'dome', 'indoors', 'outdoors',
  'quarterback', 'running', 'back', 'receiver', 'tight', 'kicker', 'defender', 'since', 'before', 'after', 'through', 'during', 'career', 'ever', 'history', 'decade', 'this', 'last', 'year', 'years',
  ...MONTHS, ...DAYS])];
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}
// Everyday words that sit one letter from a stat word ("over" and "ever") are left alone.
const KEEP = new Set(['over', 'under', 'from', 'with', 'team', 'teams', 'have', 'what', 'which', 'when', 'while', 'best', 'worst', 'high', 'highs', 'time', 'times', 'line', 'them', 'they', 'their', 'each',
  'week', 'weeks', 'month', 'night', 'players', 'player', 'scored', 'score', 'gained', 'averaged', 'many', 'much', 'does', 'more', 'less', 'than', 'total', 'totals', 'both', 'combined', 'stat', 'stats',
  'record', 'records', 'leader', 'leaders', 'lead', 'leads', 'rank', 'ranked', 'passes', 'runs', 'show', 'list', 'give', 'find', 'were', 'went', 'into', 'about', 'other', 'only', 'same', 'like', 'that', 'there']);
let NAMEW = null;
function tidy(q) {
  NAMEW ||= new Set([...F.D.teams.flatMap(t => t.name.toLowerCase().split(' ')), ...F.D.players.flatMap(p => p.name.toLowerCase().split(/\s+/))]);
  let s = String(q).toLowerCase().replace(/[’']s\b/g, '').replace(/[–—]/g, '-').replace(/[?!.,]/g, ' ');
  s = s.replace(/\brec(?=\s+(?:yards?|yds?|td|tds|touchdowns?)\b)/g, 'receiving').replace(/\brec\b/g, 'receptions');
  const fixed = [];
  s = s.split(/\s+/).map(w => {
    if (!w || /\d/.test(w)) return w;
    if (WORDS[w]) return WORDS[w];
    if (w.length < 4 || VOCAB.includes(w) || KEEP.has(w) || NAMEW.has(w)) return w;
    const max = w.length >= 7 ? 2 : 1;
    let best = null, bd = max + 1;
    for (const v of VOCAB) { const d = lev(w, v, max); if (d < bd) { bd = d; best = v; } }
    if (best) { fixed.push([w, best]); return best; }
    return w;
  }).join(' ');
  return { s: ' ' + s + ' ', fixed };
}

// ---- the question -> a query ----
function parse(q, over = {}) {
  const { s, fixed } = tidy(q);
  const x = { q, fixed, stat: null, label: '', mode: 'total', dir: -1, n: 25, from: 0, to: 0, month: 0, day: -1, kind: '', home: -1, res: '', wx: '', team: '', opp: '', pos: 'ALL', player: null, span: '' };
  for (const [rx, k, l] of STATS) if (rx.test(s)) { x.stat = k; x.label = l; break; }
  const pm = s.match(/\b(qb|quarterback|rb|running back|wr|wide receiver|receiver|te|tight end|kicker|defender|defensive)s?\b/);
  if (pm) x.pos = POSW[pm[1]];
  if (x.stat === 'dint' && x.pos === 'QB') { x.stat = 'int'; x.label = 'interceptions thrown'; }
  if (/fewest|least|lowest/.test(s)) x.dir = 1;
  if (/in (?:a|one) (?:single )?game|single[- ]game|game high|in one game|best game|biggest game/.test(s)) x.mode = 'game';
  else if (/in (?:a|one) (?:single )?season|single[- ]season|season high|best season/.test(s)) x.mode = 'season';
  else if (/per game|a game\b|per-game|average/.test(s)) x.mode = 'avg';
  let m;
  if ((m = s.match(/\btop (\d+)/))) x.n = Math.min(100, Math.max(5, +m[1]));
  const mo = MONTHS.findIndex(n => new RegExp(`\\b(in|during) ${n}\\b|\\b${n} games`).test(s)); if (mo >= 0) x.month = mo + 1;
  const dy = DAYS.findIndex(n => new RegExp(`\\bon ${n}s?\\b|\\b${n} (night )?games`).test(s)); if (dy >= 0) x.day = dy;
  if (/super bowl/.test(s)) x.kind = 'SB'; else if (/playoff|postseason/.test(s)) x.kind = 'POST'; else if (/regular season/.test(s)) x.kind = 'REG';
  if (/at home|home games/.test(s)) x.home = 1; else if (/on the road|road games|away games/.test(s)) x.home = 0;
  if (/in (?:a )?wins?\b|in victories/.test(s)) x.res = 'W'; else if (/in (?:a )?loss(?:es)?\b|in defeats/.test(s)) x.res = 'L';
  if (/snow|blizzard/.test(s)) x.wx = 'snow'; else if (/\brain|\bwet\b/.test(s)) x.wx = 'rain'; else if (/freez|cold|frigid/.test(s)) x.wx = 'cold';
  else if (/wind/.test(s)) x.wx = 'wind'; else if (/\bhot\b|heat/.test(s)) x.wx = 'hot'; else if (/dome|indoor/.test(s)) x.wx = 'dome'; else if (/outdoor/.test(s)) x.wx = 'out';
  for (const t of F.D.teams) {
    const nick = t.name.split(' ').pop().toLowerCase(), full = t.name.toLowerCase();
    const word = new RegExp(`(\\b(?:against|vs|versus|facing|playing) (?:the )?)?\\b(?:${full}|${nick})\\b`).exec(s)
      || new RegExp(`(\\b(?:against|vs|versus|facing|playing) (?:the )?)?\\b${t.id}\\b`, 'i').exec(new RegExp(`\\b${t.id}\\b`).test(q) ? s : ''); // abbreviations only when typed in capitals
    if (!word) continue;
    if (word[1]) x.opp ||= t.id; else x.team ||= t.id;
  }
  // span: years named, a decade, this or last season, the last N seasons, or all of them
  const c = cur();
  if ((m = s.match(/(\d{4})\s*(?:-|to|through)\s*(\d{4})/))) { x.from = +m[1]; x.to = +m[2]; }
  else if ((m = s.match(/(?:since|after|from)\s+(\d{4})/))) { x.from = +m[1] + (/after/.test(m[0]) ? 1 : 0); x.to = c; }
  else if ((m = s.match(/(?:before|until)\s+(\d{4})/))) { x.from = 1999; x.to = +m[1] - 1; }
  else if ((m = s.match(/\b(?:in|during)? ?(?:the )?(\d{3})0s\b/))) { x.from = Math.max(1999, +m[1] * 10); x.to = Math.min(c, +m[1] * 10 + 9); }
  else if ((m = s.match(/\b(?:in )?(\d{4})\b/)) && +m[1] >= 1999 && +m[1] <= c) { x.from = x.to = +m[1]; }
  else if ((m = s.match(/last (\d+) (?:seasons|years)/))) { x.from = c - +m[1] + 1; x.to = c; }
  else if (/last (?:season|year)/.test(s)) { x.from = x.to = c - 1; }
  else if (/this (?:season|year)/.test(s)) { x.from = x.to = c; }
  else if (/ever|all[- ]time|history|career|of all|since 1999/.test(s)) { x.from = 1999; x.to = c; }
  else if (x.month || x.day >= 0 || x.wx || x.kind || x.opp || x.mode === 'game' || x.mode === 'season' || F.D.players.some(p => s.includes(' ' + p.name.toLowerCase() + ' '))) { x.from = 1999; x.to = c; } // splits, records, and one player's career read best across seasons
  else { x.from = x.to = c; }
  Object.assign(x, over);
  if (x.dir > 0 && (x.mode === 'total' || x.mode === 'season')) x.mode = 'avg'; // "fewest" only makes sense as a rate
  return x;
}

// A player named in the question, once the data is loaded: the longest full name found.
function findPlayer(x) {
  const s = ' ' + x.q.toLowerCase().replace(/[’']s\b/g, '') + ' ';
  let best = null;
  for (const p of F.D.players) { const n = p.name.toLowerCase(); if (n.length > (best?.[1].length || 5) && s.includes(' ' + n + ' ')) best = [p.id, p.name, p.pos]; }
  if (best) return best; // today's fantasy players first, so "Josh Allen" is the Bills quarterback
  for (const y of seasons(x)) for (const p of DATA[y]?.p || []) { const n = p[1].toLowerCase(); if (n.length > (best?.[1].length || 5) && s.includes(' ' + n + ' ')) best = p; }
  return best;
}

const seasons = x => (IDX?.seasons || []).filter(y => y >= x.from && y <= x.to);
function need(x) {
  const ys = seasons(x).filter(y => !DATA[y]);
  ys.forEach(y => { busy[y] ||= F.getJSON(`finder/${y}.json`).then(d => { DATA[y] = d || { p: [], g: [], c: [], r: [] }; if (location.hash.startsWith('#ask')) F.route(true); }); });
  return ys.length;
}

// ---- answering ----
function answer(x) {
  const { wxOk, val, posOf, FIX } = K();
  const fix = t => FIX[t] || t;
  const out = new Map(), games = [];
  const pl = x.player;
  for (const y of seasons(x)) {
    const d = DATA[y]; if (!d?.r) continue;
    const c = Object.fromEntries(d.c.map((k, i) => [k, i + 3]));
    for (const row of d.r) {
      const p = d.p[row[0]], g = d.g[row[1]];
      if (pl && p[0] !== pl[0]) continue;
      if (x.pos !== 'ALL' && posOf(p[2]) !== x.pos) continue;
      if (x.kind === 'REG' ? g[6] : x.kind === 'POST' ? !g[6] : x.kind === 'SB' ? g[6] !== 'SB' : false) continue;
      const home = row[2], team = fix(home ? g[2] : g[1]), opp = fix(home ? g[1] : g[2]);
      if (x.team && team !== x.team) continue;
      if (x.opp && opp !== x.opp) continue;
      if (x.home >= 0 && home !== x.home) continue;
      const ts = home ? g[4] : g[3], os = home ? g[3] : g[4];
      if (x.res && (x.res === 'W' ? ts <= os : ts >= os)) continue;
      if (x.month && +g[0].slice(5, 7) !== x.month) continue;
      if (x.day >= 0 && new Date(g[0] + 'T12:00:00Z').getUTCDay() !== x.day) continue;
      if (!wxOk(g, x.wx)) continue;
      if (x.dir > 0 && VOL[x.stat] && val(c, row, VOL[x.stat][0]) < VOL[x.stat][1]) continue;
      const v = val(c, row, x.stat);
      if (x.mode === 'game') { if (v || x.dir > 0) games.push({ p, y, g, v, team, opp, ts, os, home }); continue; }
      const key = x.mode === 'season' ? p[0] + '|' + y : p[0];
      const a = out.get(key) || { p, y, v: 0, gp: 0, teams: new Set(), first: y, last: y };
      a.v += v; a.gp++; a.teams.add(team); a.last = y; out.set(key, a);
    }
  }
  if (x.mode === 'game') return games.sort((a, b) => (a.v - b.v) * x.dir || (b.y - a.y)).slice(0, x.n);
  let rows = [...out.values()];
  if (x.mode === 'avg') { const min = seasons(x).length > 1 ? 8 : 4; rows = rows.filter(r => r.gp >= min); rows.forEach(r => { r.a = r.v / r.gp; }); }
  const k = x.mode === 'avg' ? 'a' : 'v';
  return rows.filter(r => x.dir > 0 || r[k] > 0).sort((a, b) => (a[k] - b[k]) * x.dir || b.gp - a.gp).slice(0, x.n);
}

// "Most rushing yards in December, 1999 to 2026" — the question as Fumbull read it.
function reading(x) {
  const parts = [];
  parts.push(`${x.dir > 0 ? 'Fewest' : 'Most'} ${x.label}`);
  parts.push({ total: 'in total', game: 'in a single game', avg: 'per game', season: 'in a single season' }[x.mode]);
  if (x.player) parts.push(`by ${x.player[1]}`);
  else if (x.pos !== 'ALL') parts.push(`by ${{ QB: 'quarterbacks', RB: 'running backs', WR: 'wide receivers', TE: 'tight ends', K: 'kickers', DEF: 'defenders' }[x.pos]}`);
  if (x.team) parts.push(`for the ${F.D.T[x.team]?.name || x.team}`);
  if (x.opp) parts.push(`against the ${F.D.T[x.opp]?.name || x.opp}`);
  if (x.month) parts.push(`in ${MONTHS[x.month - 1][0].toUpperCase() + MONTHS[x.month - 1].slice(1)} games`);
  if (x.day >= 0) parts.push(`on ${DAYS[x.day][0].toUpperCase() + DAYS[x.day].slice(1)}s`);
  if (x.home >= 0) parts.push(x.home ? 'at home' : 'on the road');
  if (x.res) parts.push(x.res === 'W' ? 'in wins' : 'in losses');
  if (x.wx) parts.push(K().WX.find(w => w[0] === x.wx)[1].toLowerCase().replace(/^windy/, 'in the wind').replace(/^snow$/, 'in the snow').replace(/^rain$/, 'in the rain').replace(/^indoors$/, 'indoors').replace(/^outdoors$/, 'outdoors').replace(/^freezing/, 'in freezing weather').replace(/^hot/, 'in the heat'));
  parts.push(x.kind === 'SB' ? 'in the Super Bowl' : x.kind === 'POST' ? 'in the playoffs' : x.kind === 'REG' ? 'in the regular season' : 'regular season and playoffs');
  parts.push(x.from === x.to ? `in ${x.from}` : `from ${x.from} to ${x.to}`);
  return parts.filter(Boolean).join(', ').replace(/, (in total|per game|in a single game|in a single season)/, ' $1');
}

const hashOf = (q, over = {}) => { const u = new URLSearchParams({ q }); for (const [k, v] of Object.entries(over)) u.set(k, v); return '#ask?' + u.toString(); };
function readHash() {
  const u = new URLSearchParams(location.hash.split('?')[1] || ''), over = {};
  for (const k of ['from', 'to']) if (u.get(k)) over[k] = +u.get(k);
  if (MODES.some(m => m[0] === u.get('mode'))) over.mode = u.get('mode');
  return { q: (u.get('q') || '').slice(0, 160), over };
}

function form(q) {
  return `<form class="ask-f" data-askform role="search"><label class="vh" for="askq">Ask a question about player stats</label><input id="askq" name="q" type="search" value="${esc(q)}" placeholder="Most rushing yards in December" autocomplete="off" maxlength="160"><button class="btn on" type="submit">Ask</button></form>`;
}
const examples = () => `<div class="ask-ex"><p class="small mute">Try one of these:</p>${EXAMPLES.map(e => `<a class="chip" href="${hashOf(e)}">${esc(e)}</a>`).join('')}</div>`;

function view() {
  const { q, over } = readHash();
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>Ask Fumbull</h1><p>Ask about any player stat since 1999 in plain words and get a table back. Name a stat, then add whatever narrows it: a month, a day, a season or a span of years, the playoffs, home or road, wins or losses, the weather, a team, an opponent, a position, or a player.</p>${form(q)}</div></section>`;
  if (!q) return `${hero}<section class="sec"><div class="wrap">${examples()}<p class="note">Answers come from every player game since 1999 in nflverse's weekly stats, the same data as the <a href="#finder">game finder</a>, and are worked out in your browser.</p></div></section>`;
  if (!K()) return hero + F.loadingHTML('Getting ready…');
  if (!IDX) return hero + F.loadingHTML('Getting ready…');
  const x = parse(q, over);
  if (!x.stat) {
    const f = F.finderParse ? F.finderParse(q) : null;
    return `${hero}<section class="sec"><div class="wrap">${F.empty('Which stat do you mean?', `Fumbull couldn't find a stat in “${esc(q)}”. Name one, like rushing yards, passing touchdowns, receptions, sacks, or fantasy points.${/team|points scored|wins\b|record/.test(q.toLowerCase()) ? ' Ask Fumbull answers questions about players; for team records, try the <a href="#history">history pages</a> or <a href="#h2h">head-to-head</a>.' : ''}`, f?.rules?.length ? `<a class="btn" href="${K().toHash(f)}">Search it in the game finder</a>` : '')}${examples()}</div></section>`;
  }
  if (need(x)) return hero + F.loadingHTML(`Reading ${seasons(x).length} season${seasons(x).length === 1 ? '' : 's'} of games…`);
  x.player = findPlayer(x);
  if (x.player && !over.mode && x.mode === 'total') x.mode = 'game';
  const rows = answer(x), c = cur();
  const chips = (key, opts) => opts.map(([v, l, o]) => `<a class="chip${v ? ' on' : ''}" href="${hashOf(q, { ...over, ...o })}">${esc(l)}</a>`).join('');
  const spanChips = chips('span', [[x.from === c && x.to === c, 'This season', { from: c, to: c }], [x.from === c - 4 && x.to === c, 'Last 5 seasons', { from: c - 4, to: c }], [x.from === 2010 && x.to === c, 'Since 2010', { from: 2010, to: c }], [x.from === 1999 && x.to === c, 'Since 1999', { from: 1999, to: c }]]);
  const modeChips = chips('mode', MODES.filter(([m]) => !(x.dir > 0 && (m === 'total' || m === 'season'))).map(([m, l]) => [x.mode === m, l, { mode: m }]));
  const nf = v => x.stat === 'ppr' || x.mode === 'avg' ? (Math.round(v * 10) / 10).toFixed(1) : String(Math.round(v * 10) / 10);
  const plink = p => F.D.P[p[0]] ? `<a href="#p-${esc(p[0])}">${F.nm(p[1])}</a>` : `<a href="#c-${esc(p[0])}">${F.nm(p[1])}</a>`;
  let table;
  if (x.mode === 'game') {
    table = `<table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="r">${esc(x.label)}</th><th class="l">Game</th><th>Date</th></tr></thead><tbody>${rows.map((r, i) => { const res = r.ts > r.os ? 'W' : r.ts < r.os ? 'L' : 'T', href = r.y === c && F.gHash ? F.gHash(r.g[11]) : `#s-${r.y}`;
      return `<tr><td>${i + 1}</td><td class="l stk">${plink(r.p)}</td><td>${esc(K().posOf(r.p[2]))}</td><td><b>${nf(r.v)}</b></td><td class="l"><a href="${href}">${esc(r.team)} ${r.home ? 'vs' : '@'} ${esc(r.opp)}</a> <span class="${res === 'W' ? 'good' : res === 'L' ? 'bad' : 'mute'}">${res} ${r.ts}-${r.os}</span>${r.g[6] ? ` <span class="pill">${esc(r.g[6])}</span>` : ''}</td><td>${esc(r.g[0])}</td></tr>`; }).join('')}</tbody></table>`;
  } else {
    const avg = x.mode === 'avg';
    table = `<table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="l">Team</th>${x.mode === 'season' ? '<th>Season</th>' : '<th>Seasons</th>'}<th>Games</th><th>${avg ? 'Per game' : esc(x.label[0].toUpperCase() + x.label.slice(1))}</th>${avg ? `<th>Total</th>` : '<th>Per game</th>'}</tr></thead><tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td class="l stk">${plink(r.p)}</td><td>${esc(K().posOf(r.p[2]))}</td><td class="l">${[...r.teams].map(t => F.D.T[t] ? F.tLink(t) : esc(t)).join(', ')}</td><td>${x.mode === 'season' ? r.y : r.first === r.last ? r.first : `${r.first}-${String(r.last).slice(2)}`}</td><td>${r.gp}</td><td><b>${avg ? nf(r.a) : nf(r.v)}</b></td><td>${avg ? nf(r.v) : (r.v / r.gp).toFixed(1)}</td></tr>`).join('')}</tbody></table>`;
  }
  return `${hero}<section class="sec"><div class="wrap">
    <div class="card ask-a"><p class="ask-r"><span class="mute small">Fumbull read this as</span><br><b>${esc(reading(x))}</b>${x.fixed.length ? `<br><span class="small mute">Read ${x.fixed.map(([a, b]) => `“${esc(a)}” as “${esc(b)}”`).join(', ')}</span>` : ''}</p><div class="ask-chips"><span class="small mute">Span</span> ${spanChips}</div><div class="ask-chips"><span class="small mute">Count it</span> ${modeChips}</div></div>
    <div class="card flush scroll"><h2>${esc(q)}</h2>${rows.length ? table : `<p class="pad">No games match. Try a longer span or fewer conditions.</p>`}</div>
    <p class="note">Every player game since 1999 from nflverse's weekly stats. Touchdowns means rushing and receiving touchdowns (passing touchdowns are their own stat); scrimmage yards are rushing plus receiving. Per game needs ${seasons(x).length > 1 ? 8 : 4}+ games. Game dates are US dates, so “December” is the calendar month. Want every game over a line instead? Try the <a href="${K().toHash(F.finderParse(q))}">game finder</a>. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}

document.addEventListener('submit', e => {
  if (!e.target.matches('[data-askform]')) return;
  e.preventDefault();
  const q = e.target.q.value.trim(); if (q) location.hash = hashOf(q);
});
F.pages.push({ id: 'ask', match: h => h === 'ask' || h.startsWith('ask?'), nav: 'stats', need: () => IDX ? null : F.getJSON('finder/index.json').then(d => { IDX = d || { seasons: [] }; }), view });
// Header search: a question ("most ...", "who has the most ...", "fewest ...") offers itself to Ask Fumbull, first.
F.search.push(q => {
  if (/^ask\b|ask fumbull/.test(q)) return [{ href: '#ask', l: 'Ask Fumbull', s: 'Ask a stats question in plain words' }];
  if (!/\b(most|fewest|least|top \d+|who (has|had|leads)|leaders?)\b/.test(q) || q.length < 8) return [];
  return [{ href: hashOf(q), l: 'Ask Fumbull: ' + q, s: 'Answer as a table', score: 95 }];
});
}
