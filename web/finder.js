/* Player game finder (#finder): search every player game since 1999, e.g. "300-yard passing games in the snow".
   Type a description or set the filters: position, up to three "stat at least N" rules, weather, regular season or
   playoffs, team, and a range of seasons. Data: data/finder/<season>.json (scripts/build_finder.py; past seasons
   yearly, this season daily), loaded only for the seasons in range. Filters live in the hash (#finder?q=...). */
{
const F = window.Fumbull, { esc } = F;
const S = { idx: null, data: {}, busy: {}, sort: null, dir: -1 };
const getj = n => F.getJSON('finder/' + n);
const STATS = [
  ['pyd', 'Passing yards'], ['ptd', 'Passing TDs'], ['cmp', 'Completions'], ['att', 'Pass attempts'], ['int', 'Interceptions thrown'],
  ['ryd', 'Rushing yards'], ['rtd', 'Rushing TDs'], ['car', 'Carries'],
  ['reyd', 'Receiving yards'], ['retd', 'Receiving TDs'], ['rec', 'Receptions'], ['tgt', 'Targets'],
  ['td', 'Total TDs'], ['scrim', 'Scrimmage yards'], ['ppr', 'PPR points'],
  ['sk', 'Sacks'], ['dint', 'Interceptions (defense)'], ['tkl', 'Solo tackles'], ['ff', 'Forced fumbles'],
  ['fgm', 'Field goals made'], ['fgl', 'Longest field goal'], ['fl', 'Fumbles lost'],
];
const SL = Object.fromEntries(STATS);
const WX = [['', 'Any weather'], ['snow', 'Snow'], ['rain', 'Rain'], ['cold', 'Freezing (32°F or colder)'], ['wind', 'Windy (15+ mph)'], ['hot', 'Hot (85°F or warmer)'], ['dome', 'Indoors'], ['out', 'Outdoors']];
const POSV = ['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const DEFPOS = new Set(['DE', 'DT', 'NT', 'DL', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB', 'SAF']);
const posOf = p => DEFPOS.has(p) ? 'DEF' : p === 'FB' ? 'RB' : p === 'PK' ? 'K' : p;
const blank = () => ({ q: '', pos: 'ALL', rules: [['pyd', 300]], wx: 'snow', kind: '', team: '', from: 1999, to: 0 });

// ---- state <-> hash ----
function readHash() {
  const u = new URLSearchParams(location.hash.split('?')[1] || '');
  if (![...u.keys()].length) return blank();
  const f = { ...blank(), rules: [] };
  f.q = u.get('q') || ''; f.pos = u.get('pos') || 'ALL'; f.wx = u.get('wx') || ''; f.kind = u.get('kind') || ''; f.team = (u.get('team') || '').toUpperCase();
  f.from = +u.get('from') || 1999; f.to = +u.get('to') || 0;
  (u.get('s') || '').split(',').filter(Boolean).forEach(x => { const [k, v] = x.split(':'); if (SL[k]) f.rules.push([k, +v || 0]); });
  return f;
}
function toHash(f) {
  const u = new URLSearchParams();
  if (f.q) u.set('q', f.q);
  if (f.pos !== 'ALL') u.set('pos', f.pos);
  if (f.rules.length) u.set('s', f.rules.map(r => r.join(':')).join(','));
  ['wx', 'kind', 'team'].forEach(k => f[k] && u.set(k, f[k]));
  if (f.from !== 1999) u.set('from', f.from);
  if (f.to) u.set('to', f.to);
  return '#finder?' + (u.toString() || 'all=1');
}

// ---- "describe it" parser: "300-yard passing games in the snow", "3 rushing TDs in the playoffs since 2010" ----
const TEAMS = () => F.D?.teams || [];
function parse(q) {
  const f = { ...blank(), rules: [], wx: '', q };
  let s = ' ' + q.toLowerCase().replace(/[–—]/g, '-') + ' ';
  const cat = w => /pass|throw/.test(w) ? 'p' : /rush|run|carr/.test(w) ? 'r' : /rec|catch|caught/.test(w) ? 're' : /scrim|total|all-purpose/.test(w) ? 'scrim' : '';
  s = s.replace(/(\d+)\s*\+?\s*-?\s*(?:yard|yd)s?\s+(passing|rushing|receiving|scrimmage|throwing|running|total)?/g, (m, n, w) => {
    const c = cat(w || ''); f.rules.push([c === 'p' ? 'pyd' : c === 'r' ? 'ryd' : c === 're' ? 'reyd' : c === 'scrim' ? 'scrim' : 'pyd', +n]); return ' ';
  });
  s = s.replace(/(passing|rushing|receiving|throwing|running)\s+(\d+)\s*\+?\s*(?:yards|yds)/g, (m, w, n) => { const c = cat(w); f.rules.push([c === 'p' ? 'pyd' : c === 'r' ? 'ryd' : 'reyd', +n]); return ' '; });
  s = s.replace(/(\d+)\s*\+?\s*(passing|rushing|receiving|total)?\s*(?:td|touchdown)s?(\s+(passes|passing|runs|rushing|catches|receiving))?/g, (m, n, w1, _, w2) => {
    const c = cat((w1 || '') + (w2 || '')); f.rules.push([c === 'p' ? 'ptd' : c === 'r' ? 'rtd' : c === 're' ? 'retd' : 'td', +n]); return ' ';
  });
  s = s.replace(/(\d+(?:\.\d)?)\s*\+?\s*sacks?/g, (m, n) => { f.rules.push(['sk', +n]); return ' '; });
  s = s.replace(/(\d+)\s*\+?\s*(?:interceptions|ints|picks)\s*(thrown)?/g, (m, n, t) => { f.rules.push([t || f.pos === 'QB' ? 'int' : 'dint', +n]); return ' '; });
  s = s.replace(/(\d+)\s*\+?\s*(?:catches|receptions|grabs)/g, (m, n) => { f.rules.push(['rec', +n]); return ' '; });
  s = s.replace(/(\d+)\s*\+?\s*(?:carries|rushes)/g, (m, n) => { f.rules.push(['car', +n]); return ' '; });
  s = s.replace(/(\d+)\s*\+?\s*(?:ppr|fantasy)\s*(?:points|pts)?/g, (m, n) => { f.rules.push(['ppr', +n]); return ' '; });
  s = s.replace(/(\d+)\s*\+?\s*-?\s*(?:yard|yd)\s*(?:field goal|fg)/g, (m, n) => { f.rules.push(['fgl', +n]); return ' '; });
  if (/snow|blizzard/.test(s)) f.wx = 'snow'; else if (/rain|wet/.test(s)) f.wx = 'rain'; else if (/freez|cold|frigid/.test(s)) f.wx = 'cold';
  else if (/wind/.test(s)) f.wx = 'wind'; else if (/\bhot\b|heat/.test(s)) f.wx = 'hot'; else if (/dome|indoor/.test(s)) f.wx = 'dome'; else if (/outdoor/.test(s)) f.wx = 'out';
  if (/super bowl/.test(s)) f.kind = 'SB'; else if (/playoff|postseason/.test(s)) f.kind = 'POST'; else if (/regular season/.test(s)) f.kind = 'REG';
  const pos = s.match(/\b(qb|quarterback|rb|running back|wr|receiver|wide receiver|te|tight end|kicker|defender|defensive)s?\b/);
  if (pos) f.pos = { qb: 'QB', quarterback: 'QB', rb: 'RB', 'running back': 'RB', wr: 'WR', receiver: 'WR', 'wide receiver': 'WR', te: 'TE', 'tight end': 'TE', kicker: 'K', defender: 'DEF', defensive: 'DEF' }[pos[1]];
  let m;
  if ((m = s.match(/(?:since|after|from)\s+(\d{4})/))) f.from = +m[1];
  if ((m = s.match(/(?:before|until|through)\s+(\d{4})/))) f.to = +m[1];
  if ((m = s.match(/(\d{4})\s*-\s*(\d{4})/))) { f.from = +m[1]; f.to = +m[2]; }
  else if ((m = s.match(/\bin\s+(\d{4})\b/))) { f.from = f.to = +m[1]; }
  for (const t of TEAMS()) {
    const nick = t.name.split(' ').pop().toLowerCase();
    if (new RegExp(`\\b(${t.id.toLowerCase()}|${nick})\\b`).test(s)) { f.team = t.id; break; }
  }
  return f;
}

// ---- data ----
function seasons(f) { const all = S.idx?.seasons || []; const to = f.to || all[all.length - 1]; return all.filter(y => y >= f.from && y <= to); }
function loadAll(f) {
  const need = seasons(f).filter(y => !S.data[y]);
  need.forEach(y => { S.busy[y] ||= getj(`${y}.json`).then(d => { S.data[y] = d || { p: [], g: [], c: [], r: [] }; if (location.hash.startsWith('#finder')) F.route(true); }); });
  return need.length;
}
const val = (c, row, k) => {
  if (k === 'td') return (row[c.rtd] || 0) + (row[c.retd] || 0); // touchdowns scored (passing TDs not included)
  if (k === 'scrim') return (row[c.ryd] || 0) + (row[c.reyd] || 0);
  return row[c[k]] || 0;
};
const FIX = { OAK: 'LV', SD: 'LAC', STL: 'LA' };
function wxOk(g, wx) {
  const [, , , , , , , indoor, temp, wind, pr] = g;
  if (!wx) return true;
  if (wx === 'snow' || wx === 'rain') return pr === wx;
  if (wx === 'dome') return indoor === 1;
  if (wx === 'out') return indoor === 0;
  if (wx === 'cold') return !indoor && temp != null && temp <= 32;
  if (wx === 'hot') return !indoor && temp != null && temp >= 85;
  if (wx === 'wind') return !indoor && wind != null && wind >= 15;
  return true;
}
function search(f) {
  const out = [];
  for (const y of seasons(f)) {
    const d = S.data[y]; if (!d?.r) continue;
    const c = Object.fromEntries(d.c.map((k, i) => [k, i + 3]));
    for (const row of d.r) {
      const p = d.p[row[0]], g = d.g[row[1]];
      if (f.pos !== 'ALL' && posOf(p[2]) !== f.pos) continue;
      if (f.kind === 'REG' ? g[6] : f.kind === 'POST' ? !g[6] : f.kind === 'SB' ? g[6] !== 'SB' : false) continue;
      const team = row[2] ? g[2] : g[1];
      if (f.team && (FIX[team] || team) !== f.team) continue;
      if (!f.rules.every(([k, n]) => val(c, row, k) >= n)) continue;
      if (!wxOk(g, f.wx)) continue;
      out.push({ y, p, g, row, c, team, opp: row[2] ? g[1] : g[2] });
    }
  }
  return out;
}

// ---- view ----
const GROUPS = {
  pass: [['C/Att', x => `${val(x.c, x.row, 'cmp')}/${val(x.c, x.row, 'att')}`, 'cmp'], ['Pass yds', 'pyd'], ['Pass TD', 'ptd'], ['Int', 'int']],
  rush: [['Car', 'car'], ['Rush yds', 'ryd'], ['Rush TD', 'rtd']],
  rec: [['Rec', 'rec'], ['Rec yds', 'reyd'], ['Rec TD', 'retd']],
  def: [['Solo tkl', 'tkl'], ['Sacks', 'sk'], ['Def int', 'dint'], ['FF', 'ff']],
  kick: [['FG', x => `${val(x.c, x.row, 'fgm')}/${val(x.c, x.row, 'fga')}`, 'fgm'], ['Long', 'fgl']],
};
function columns(f) {
  const want = new Set();
  const pg = { QB: ['pass', 'rush'], RB: ['rush', 'rec'], WR: ['rec'], TE: ['rec'], K: ['kick'], DEF: ['def'] }[f.pos];
  (pg || []).forEach(x => want.add(x));
  f.rules.forEach(([k]) => want.add(['pyd', 'ptd', 'cmp', 'att', 'int'].includes(k) ? 'pass' : ['ryd', 'rtd', 'car'].includes(k) ? 'rush' : ['reyd', 'retd', 'rec', 'tgt'].includes(k) ? 'rec' : ['sk', 'dint', 'tkl', 'ff'].includes(k) ? 'def' : ['fgm', 'fgl'].includes(k) ? 'kick' : ''));
  if (f.rules.some(([k]) => k === 'td' || k === 'scrim')) { want.add('rush'); want.add('rec'); }
  want.delete('');
  if (!want.size) ['pass', 'rush', 'rec'].forEach(x => want.add(x));
  return ['pass', 'rush', 'rec', 'def', 'kick'].filter(x => want.has(x)).flatMap(x => GROUPS[x]).map(c => typeof c[1] === 'string' ? [c[0], x => val(x.c, x.row, c[1]), c[1]] : c);
}
const wxTxt = g => g[7] ? 'Indoors' : [g[10] === 'snow' ? '❄️ Snow' : g[10] === 'rain' ? '🌧️ Rain' : '', g[8] != null ? `${g[8]}°F` : '', g[9] >= 15 ? `${g[9]} mph wind` : ''].filter(Boolean).join(', ') || 'Outdoors';
const RD = { WC: 'Wild Card', DIV: 'Divisional', CON: 'Conf. title', SB: 'Super Bowl' };
function view() {
  const f = readHash();
  if (!S.idx) return F.loadingHTML ? F.loadingHTML('Loading…') : '';
  const yrs = seasons(f), pending = loadAll(f);
  const all = S.idx.seasons, last = all[all.length - 1];
  const rules = [...f.rules, ...(f.rules.length < 3 ? [['', '']] : [])];
  const ruleRow = ([k, n], i) => `<div class="fd-rule"><label><span class="vh">Stat ${i + 1}</span><select data-fdstat="${i}"><option value="">${i ? 'And another stat…' : 'Pick a stat…'}</option>${STATS.map(([v, l]) => `<option value="${v}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label><span class="vh">At least</span><span class="fd-ge" aria-hidden="true">≥</span><input type="number" min="0" step="1" inputmode="numeric" data-fdn="${i}" value="${esc(n)}" ${k ? '' : 'disabled'} aria-label="At least"></label>${k ? `<button class="link" data-fdrm="${i}" aria-label="Remove ${esc(SL[k])}">×</button>` : ''}</div>`;
  const yearSel = (key, cur, any) => `<select data-fdyr="${key}" aria-label="${key === 'from' ? 'First season' : 'Last season'}">${any ? `<option value="0"${!cur ? ' selected' : ''}>${last} (now)</option>` : ''}${all.map(y => `<option value="${y}"${y === cur ? ' selected' : ''}>${y}</option>`).join('')}</select>`;
  const controls = `<div class="controls fd-controls">
    <label class="tfsearch fd-q"><span class="vh">Describe the games</span><input type="search" id="fd-q" value="${esc(f.q)}" placeholder="e.g. 300-yard passing games in the snow" autocomplete="off"></label>
    ${F.seg('fdpos', POSV.map(p => [p, p === 'ALL' ? 'Any position' : p === 'DEF' ? 'Defense' : p]), f.pos, 'Position')}
    <div class="fd-rules">${rules.map(ruleRow).join('')}</div>
    <label>Weather <select data-fdwx>${WX.map(([v, l]) => `<option value="${v}"${v === f.wx ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <label>Games <select data-fdkind>${[['', 'All games'], ['REG', 'Regular season'], ['POST', 'Playoffs'], ['SB', 'Super Bowls']].map(([v, l]) => `<option value="${v}"${v === f.kind ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Team <select data-fdteam><option value="">Any team</option>${TEAMS().slice().sort((a, b) => a.name.localeCompare(b.name)).map(t => `<option value="${t.id}"${t.id === f.team ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label class="fd-yrs"><span class="fd-yl">Seasons</span> ${yearSel('from', f.from)} <span>to</span> ${yearSel('to', f.to, true)}</label>
    <button class="btn sm" data-fdreset>Start over</button>
  </div>`;
  let body;
  if (!f.rules.length && !f.wx && !f.team && f.kind !== 'SB') body = `<div class="card">${F.empty('Add a stat or a condition', 'Pick at least one stat, the weather, a team, or Super Bowls, or describe what you want in the search box.')}</div>`;
  else if (pending) body = `<div class="card"><p class="mute" role="status">Searching ${yrs.length} seasons… ${yrs.length - pending} of ${yrs.length} loaded.</p></div>`;
  else {
    const hits = search(f), cols = columns(f);
    const sk = S.sort || f.rules[0]?.[0] || 'ppr';
    const sv = x => sk === 'date' ? x.g[0] : val(x.c, x.row, sk);
    const cmp = (a, b) => sk === 'date' ? (sv(a) < sv(b) ? -1 : sv(a) > sv(b) ? 1 : 0) : sv(a) - sv(b);
    hits.sort((a, b) => cmp(a, b) * S.dir || (a.g[0] < b.g[0] ? 1 : -1)); // S.dir -1 = biggest (or newest) first
    const th = (l, k) => k ? `<th><button class="tdsort${sk === k ? ' on' + (S.dir > 0 ? ' up' : '') : ''}" data-fdsort="${k}">${esc(l)}</button></th>` : `<th>${esc(l)}</th>`;
    const pl = p => F.D.P[p[0]] ? `<a href="#p-${esc(p[0])}">${F.nm(p[1])}</a>` : `<a href="#c-${esc(p[0])}">${F.nm(p[1])}</a>`;
    const game = x => { const g = x.g, home = x.row[2], ts = home ? g[4] : g[3], os = home ? g[3] : g[4], res = ts > os ? 'W' : ts < os ? 'L' : 'T';
      const href = x.y === last && F.gHash ? F.gHash(g[11]) : `#s-${x.y}`;
      return `<a href="${href}">${esc(x.team)} ${home ? 'vs' : '@'} ${esc(x.opp)}</a> <span class="${res === 'W' ? 'good' : res === 'L' ? 'bad' : 'mute'}">${res} ${ts}-${os}</span>`; };
    body = `<div class="card flush scroll"><h2>${hits.length.toLocaleString()} game${hits.length === 1 ? '' : 's'}${hits.length > 200 ? ', top 200' : ''}</h2>
      ${hits.length ? `<table class="fd-t"><thead><tr><th>#</th><th class="l stk">Player</th>${th('Date', 'date')}<th class="l">Game</th><th class="l">Conditions</th>${cols.map(c => th(c[0], c[2])).join('')}${th('PPR', 'ppr')}</tr></thead>
      <tbody>${hits.slice(0, 200).map((x, i) => `<tr><td>${i + 1}</td><td class="l stk">${pl(x.p)} <span class="mute small">${esc(x.p[2])}</span></td><td class="l">${esc(x.g[0])}<br><span class="mute small">${x.g[6] ? RD[x.g[6]] : 'Wk ' + x.g[5]}</span></td><td class="l">${game(x)}</td><td class="l small">${esc(wxTxt(x.g))}</td>${cols.map(c => `<td>${c[1](x)}</td>`).join('')}<td><b>${F.f1(val(x.c, x.row, 'ppr'))}</b></td></tr>`).join('')}</tbody></table>`
      : `<div class="pad">${F.empty('No games match', 'Try a lower number, another weather condition, or a wider range of seasons.')}</div>`}
      <p class="note">Regular season and playoffs since 1999, from nflverse. Weather comes from the game-day report: rain and snow are recorded from 2001, temperature and wind for outdoor games. Freezing is 32°F or colder; windy is 15 mph or more.</p></div>`;
  }
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#stats">← Stats</a><h1>Game finder</h1><p>Search every player game since 1999. Describe it in plain words, like “200-yard rushing games in the playoffs” or “3 TD passes in the snow since 2010”, or set the filters.</p></div></section>
  <section class="sec"><div class="wrap">${controls}${body}</div></section>`;
}

// ---- events ----
const go = f => { const h = toHash(f); if (h !== location.hash) location.hash = h; else F.route(true); };
document.addEventListener('change', e => {
  if (!location.hash.startsWith('#finder')) return;
  const t = e.target, f = readHash(); f.q = '';
  if (t.matches('[data-fdstat]')) { const i = +t.dataset.fdstat; if (!t.value) f.rules.splice(i, 1); else if (f.rules[i]) f.rules[i] = [t.value, f.rules[i][1]]; else f.rules.push([t.value, { pyd: 300, ryd: 100, reyd: 100, ppr: 30, fgl: 50 }[t.value] || 1]); }
  else if (t.matches('[data-fdn]')) { const i = +t.dataset.fdn; if (f.rules[i]) f.rules[i][1] = Math.max(0, +t.value || 0); }
  else if (t.matches('[data-fdwx]')) f.wx = t.value;
  else if (t.matches('[data-fdkind]')) f.kind = t.value;
  else if (t.matches('[data-fdteam]')) f.team = t.value;
  else if (t.matches('[data-fdyr]')) f[t.dataset.fdyr] = +t.value;
  else return;
  S.sort = null; go(f);
});
document.addEventListener('click', e => {
  if (!location.hash.startsWith('#finder')) return;
  const b = e.target.closest('[data-fdpos],[data-fdrm],[data-fdreset],[data-fdsort]'); if (!b) return;
  if (b.dataset.fdsort) { const k = b.dataset.fdsort; S.dir = (S.sort || '') === k ? -S.dir : -1; S.sort = k; F.route(true); return; }
  const f = b.dataset.fdreset != null ? { ...blank(), rules: [], wx: '' } : readHash(); f.q = '';
  if (b.dataset.fdpos) f.pos = b.dataset.fdpos;
  if (b.dataset.fdrm) f.rules.splice(+b.dataset.fdrm, 1);
  S.sort = null; go(f);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.id !== 'fd-q') return;
  const q = e.target.value.trim(); S.sort = null; go(q ? parse(q) : readHash());
});
F.pages.push({ id: 'finder', match: h => h === 'finder', nav: 'stats', need: () => S.idx ? null : getj('index.json').then(d => { S.idx = d || { seasons: [] }; }), view });
// Smart search: "300 yard passing games in the snow" opens the finder with that search.
F.search.push(q => {
  if (/game finder|find games/.test(q)) return [{ href: '#finder', l: 'Game finder', s: 'Search every player game since 1999' }];
  if (!/\d/.test(q) || !/(yard|yd|td|touchdown|sack|catch|reception|carr|interception|pick|ppr|point)/.test(q)) return [];
  const f = parse(q); if (!f.rules.length) return [];
  return [{ href: toHash(f), l: 'Find games: ' + q, s: f.rules.map(([k, n]) => `${SL[k]} ≥ ${n}`).join(', ') + (f.wx ? `, ${WX.find(w => w[0] === f.wx)[1].toLowerCase()}` : '') }];
});
F.finderParse = parse;
F.finderKit = { wxOk, val, posOf, FIX, toHash, SL, WX };
}
