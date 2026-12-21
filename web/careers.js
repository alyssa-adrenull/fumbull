/* Career comparison over time (#careers?a=<id>&b=<id>&by=num|age&stat=<key>&run=1):
   two players' careers lined up by season number (year 1, year 2, ...) or by age, for any stat, season by
   season or as a running career total. Seasons since 1999 come from the history files (history.js:
   F.careerLoad / F.careerOf); this season comes from the daily build. Year 1 is the draft year when the
   player was drafted, so careers that started before 1999 keep their real season numbers. */
{
const F = window.Fumbull, { esc } = F;
const S = { idx: null, busy: null };
const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
const setQ = o => { const p = q(); for (const [k, v] of Object.entries(o)) v == null || v === '' ? p.delete(k) : p.set(k, v); location.hash = '#careers' + (p.toString() ? '?' + p : ''); };
const idsOf = () => [q().get('a'), q().get('b')].filter(Boolean);
const loadIdx = () => S.busy ||= F.careerIndex().then(d => { S.idx = d; F.route(true); }).catch(() => { S.idx = { players: [] }; F.route(true); });
const tds = v => (v.passing_tds || 0) + (v.rushing_tds || 0) + (v.receiving_tds || 0);
// [key, label, value(v, pos), decimals, who it suits]
const STATS = [
  ['fp', 'Fantasy points', (v, pos) => F.careerPts(v, pos), 1, 'QB RB WR TE'],
  ['fpg', 'Fantasy points per game', (v, pos) => v.games ? F.careerPts(v, pos) / v.games : null, 1, 'QB RB WR TE', true],
  ['passing_yards', 'Passing yards', v => v.passing_yards, 0, 'QB'],
  ['passing_tds', 'Passing TDs', v => v.passing_tds, 0, 'QB'],
  ['passing_interceptions', 'Interceptions thrown', v => v.passing_interceptions, 0, 'QB'],
  ['passing_epa', 'Passing EPA', v => v.passing_epa, 1, 'QB'],
  ['rushing_yards', 'Rushing yards', v => v.rushing_yards, 0, 'RB QB'],
  ['rushing_tds', 'Rushing TDs', v => v.rushing_tds, 0, 'RB'],
  ['receptions', 'Catches', v => v.receptions, 0, 'WR TE RB'],
  ['receiving_yards', 'Receiving yards', v => v.receiving_yards, 0, 'WR TE RB'],
  ['receiving_tds', 'Receiving TDs', v => v.receiving_tds, 0, 'WR TE'],
  ['scrim', 'Yards from scrimmage', v => (v.rushing_yards || 0) + (v.receiving_yards || 0), 0, 'RB WR TE'],
  ['tds', 'Total touchdowns', tds, 0, 'QB RB WR TE'],
  ['tackles', 'Tackles', v => (v.def_tackles_solo || 0) + (v.def_tackle_assists || 0), 0, 'DEF'],
  ['def_sacks', 'Sacks', v => v.def_sacks, 1, 'DEF'],
  ['def_interceptions', 'Interceptions', v => v.def_interceptions, 0, 'DEF'],
  ['fg_made', 'Field goals made', v => v.fg_made, 0, 'K'],
  ['games', 'Games played', v => v.games, 0, 'ALL'],
];
const DEFP = new Set(['DE', 'DT', 'NT', 'DL', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB', 'SAF']);
const grp = pos => DEFP.has(pos) ? 'DEF' : pos === 'FB' ? 'RB' : pos === 'P' ? 'K' : pos;
const DEFAULT = { QB: 'passing_yards', RB: 'scrim', WR: 'receiving_yards', TE: 'receiving_yards', DEF: 'tackles', K: 'fg_made' };
const suits = (st, pos) => st[4] === 'ALL' || st[4].split(' ').includes(grp(pos));
const draftYear = c => +((c.draft || '').match(/^(\d{4})/)?.[1] || 0);
const ageIn = (born, season) => { if (!born) return null; const [y, m, d] = born.split('-').map(Number); return season - y - (m * 100 + d > 901 ? 1 : 0); }; // age on September 1
const FAMOUS = [['Tom Brady', 'Peyton Manning'], ['Patrick Mahomes', 'Josh Allen'], ['LaDainian Tomlinson', 'Adrian Peterson', '00-0025394'], ['Randy Moss', 'Calvin Johnson'], ['Justin Jefferson', "Ja'Marr Chase"], ['Travis Kelce', 'Rob Gronkowski']];

// One player's seasons keyed by the x axis: { x -> {season, team, val} }, plus the running total along the axis.
function line(c, st, by) {
  const dy = draftYear(c), start = dy && dy <= c.seasons[0]?.season ? dy : c.seasons[0]?.season;
  const pts = c.seasons.map(s => ({ s, x: by === 'age' ? ageIn(c.born, s.season) : s.season - start + 1, val: st[2](s.v, c.pos) ?? 0 }));
  return { pts: pts.filter(p => p.x != null), start, early: start < c.first && !(c.seasons[0]?.season > c.first) };
}

function picker(slot, c) {
  return `<label class="small">${slot === 'a' ? 'First player' : 'Second player'} <input list="cc-names" data-ccin="${slot}" placeholder="Type a name" value="${c ? esc(c.name) : ''}" autocomplete="off"></label>`;
}

function landing() {
  const P = S.idx?.players || [], byName = (n, id) => P.find(r => id ? r[0] === id : r[1] === n);
  const pairs = FAMOUS.map(([a, b, bid]) => [byName(a), byName(b, bid)]).filter(([a, b]) => a && b);
  return `<div class="card"><h2>Try a classic</h2><div class="rv-grid">${pairs.map(([a, b]) => `<a class="rv-card" href="#careers?a=${esc(a[0])}&b=${esc(b[0])}"><b>${esc(a[1])} vs ${esc(b[1])}</b><span>${esc(a[2])}s</span></a>`).join('')}</div></div>`;
}

function view() {
  if (!S.idx) { loadIdx(); return F.loadingHTML('Loading careers…'); }
  const ids = idsOf(), cs = ids.map(id => F.careerOf(id));
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Compare careers</h1><p>Two careers lined up side by side, by season number or by age, for any stat: season by season, or as a running career total. Any player since 1999, plus older players with year-by-year stats.</p></div></section>`;
  const p = q(), by = p.get('by') === 'age' ? 'age' : 'num', run = p.get('run') === '1';
  const main = cs[0] || cs[1], pos = main?.pos || 'QB';
  const avail = STATS.filter(st => cs.some(c => c && suits(st, c.pos)));
  const st = (avail.length ? avail : STATS).find(x => x[0] === p.get('stat')) || STATS.find(x => x[0] === DEFAULT[grp(pos)]) || STATS[0];
  const canRun = !st[5];
  const controls = `<div class="controls">${picker('a', cs[0])}${picker('b', cs[1])}<datalist id="cc-names"></datalist>
    <label class="small">Stat <select data-ccstat>${(avail.length ? avail : STATS).map(x => `<option value="${x[0]}" ${x === st ? 'selected' : ''}>${esc(x[1])}</option>`).join('')}</select></label>
    ${F.seg('ccby', [['num', 'By season number'], ['age', 'By age']], by, 'Line up by')}
    ${canRun ? F.seg('ccrun', [['0', 'Each season'], ['1', 'Career total']], run ? '1' : '0', 'Show') : ''}
    ${ids.length ? '<button class="btn ghost" type="button" data-ccclear="1">Start over</button>' : ''}</div>`;
  const got = cs.filter(Boolean);
  if (got.length < 1) return hero + `<section class="sec"><div class="wrap">${controls}${F.empty('Pick two players', 'Type a name in each box. Every player since 1999 is here, retired or active.')}${landing()}</div></section>`;
  const L = got.map(c => ({ c, ...line(c, st, by) }));
  const xs = [...new Set(L.flatMap(l => l.pts.map(x => x.x)))].sort((a, b) => a - b);
  if (!xs.length) return hero + `<section class="sec"><div class="wrap">${controls}${F.empty('No ages to line up', 'Fumbull has no birth date for one of these players. Try lining up by season number.')}</div></section>`;
  const lo = xs[0], hi = xs[xs.length - 1], X = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  // running totals carry through missed seasons; per-season values leave gaps
  const vals = L.map(l => { let t = 0, seen = false; const m = new Map(l.pts.map(x => [x.x, x]));
    const last = Math.max(...l.pts.map(x => x.x));
    return X.map(x => { const r = m.get(x); if (r) { t += r.val; seen = true; } return run ? (seen && x <= last ? t : null) : r ? r.val : null; }); });
  const fmt = v => v == null ? '–' : st[3] ? (+v).toFixed(st[3]) : Math.round(v).toLocaleString('en-US');
  const xl = x => by === 'age' ? `Age ${x}` : `Year ${x}`;
  const chart = F.lineChart({ aria: `${st[1]} ${run ? 'career total' : 'by season'}, ${L.map(l => l.c.name).join(' and ')}`, xName: by === 'age' ? 'Age' : 'Season', x: X.map(String), tipX: i => xl(X[i]), zero: true, none: 'no season', fmt, series: L.map((l, i) => ({ name: l.c.name, vals: vals[i] })) });
  // head to head through the same point: the shorter career's length, by the same axis
  const tot = l => l.pts.reduce((s, x) => s + x.val, 0);
  const lastX = L.map(l => Math.max(...l.pts.map(x => x.x))), same = Math.min(...lastX);
  const thru = l => l.pts.filter(x => x.x <= same).reduce((s, x) => s + x.val, 0);
  const best = l => l.pts.reduce((b, x) => !b || x.val > b.val ? x : b, null);
  const card = (l, i) => { const b = best(l), g = l.pts.reduce((s, x) => s + (x.s.v.games || 0), 0);
    return `<div class="card who ${i ? 'b' : 'a'}"><h3><a href="#c-${esc(l.c.id)}">${esc(l.c.name)}</a></h3><p class="mute small">${esc(l.c.pos)} · ${l.c.seasons[0].season === l.c.seasons.at(-1).season ? l.c.seasons[0].season : `${l.c.seasons[0].season} to ${l.c.seasons.at(-1).season}`} · ${l.pts.length} season${l.pts.length === 1 ? '' : 's'}, ${g} games</p>
      <div class="kv"><div><span>${st[5] ? 'Career' : 'Career total'}</span><b>${st[5] ? fmt(tot(l) / l.pts.length) : fmt(tot(l))}</b>${st[5] ? '<small>average season</small>' : ''}</div><div><span>Best season</span><b>${b ? fmt(b.val) : '–'}</b><small>${b ? `${b.s.season}, ${xl(b.x).toLowerCase()}` : ''}</small></div></div></div>`; };
  const cmp = L.length === 2 && !st[5] ? (() => { const [a, b] = L.map(thru), w = a === b ? null : a > b ? 0 : 1;
    return `<p class="cc-thru">Through ${by === 'age' ? `age ${same}` : `year ${same}`}: <b>${esc(L[0].c.name)} ${fmt(a)}</b>, <b>${esc(L[1].c.name)} ${fmt(b)}</b>${w == null ? ', dead even.' : `. ${esc(L[w].c.name)} was ahead by ${fmt(Math.abs(a - b))}.`}</p>`; })() : '';
  const table = `<div class="card flush scroll"><h2>Side by side</h2><table><thead><tr><th class="l">${by === 'age' ? 'Age' : 'Season'}</th>${L.map(l => `<th class="l">${esc(l.c.name)}</th><th>${esc(st[1])}</th>${canRun ? '<th>Career</th>' : ''}`).join('')}</tr></thead><tbody>
    ${X.map(x => `<tr><td class="l"><b>${xl(x)}</b></td>${L.map((l, k) => { const r = l.pts.find(y => y.x === x); let t = 0; for (const y of l.pts) if (y.x <= x) t += y.val;
      return r ? `<td class="l"><a href="#${r.s.now ? 'p-' + esc(l.c.id) : 's-' + r.s.season}">${r.s.season}</a> <span class="mute small">${esc(r.s.team)}${r.s.now ? ', so far' : ''}</span></td><td>${fmt(r.val)}</td>${canRun ? `<td>${fmt(t)}</td>` : ''}` : `<td class="l mute">–</td><td></td>${canRun ? `<td class="mute">${x <= lastX[k] && t ? fmt(t) : ''}</td>` : ''}`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  const notes = [L.some(l => l.early) ? `Stats start in ${L[0].c.first}, so seasons before then show as missing (${L.filter(l => l.early).map(l => esc(l.c.name)).join(' and ')}).` : '',
    by === 'num' ? 'Year 1 is the draft year for drafted players, otherwise the first season with stats.' : 'Age is the player\'s age on September 1 of each season.',
    'Regular season only. This season counts as far as it has gone.', st[0].startsWith('fp') ? `Fantasy points use the scoring set in the top bar (${esc(F.FMT[F.fmt] || 'PPR')}).` : ''].filter(Boolean);
  return hero + `<section class="sec"><div class="wrap stack">${controls}
    <div class="grid2 cc-cards">${L.map(card).join('')}</div>
    <div class="card"><h2>${esc(st[1])}${run ? ', career total' : ', season by season'}</h2>${cmp}${chart}<p class="note">${notes.join(' ')}</p></div>
    ${table}
    ${got.length < 2 ? landing() : ''}
  </div></section>`;
}

const need = () => { const ids = idsOf(); const miss = ids.filter(id => !F.careerOf(id));
  return S.idx && !miss.length ? null : Promise.all([S.idx ? null : loadIdx(), ...miss.map(id => F.careerLoad(id).catch(() => null))]); };
F.pages.push({ id: 'careers', match: h => h === 'careers' || h.startsWith('careers?'), nav: 'players', need, view });

// name box: suggest matches as you type (all ~11,000 players would make a slow list), go on a pick
const label = r => `${r[1]} (${r[2]}, ${r[3] === r[4] ? r[3] : r[3] + '–' + r[4]})`;
const LAB = new Map(); // every suggestion shown so far: label -> player id
const fill = inp => {
  const v = inp.value.trim().toLowerCase(), dl = document.getElementById('cc-names'); if (!dl || v.length < 2 || LAB.has(inp.value.trim())) return;
  const season = F.D?.meta.season, out = [], seen = new Set();
  for (const r of S.idx?.players || []) if (r[1].toLowerCase().includes(v)) { seen.add(r[0]); out.push(F.D?.P[r[0]] ? [r[0], r[1], r[2], r[3], season, r[5], r[6] + 1e6] : r); }
  for (const p of F.D?.players || []) if (!seen.has(p.id) && p.name.toLowerCase().includes(v)) out.push([p.id, p.name, p.pos, season, season, p.team, 0]);
  if (!out.length) return;
  out.sort((a, b) => (b[1].toLowerCase().startsWith(v) - a[1].toLowerCase().startsWith(v)) || b[6] - a[6]);
  const top = out.slice(0, 25); top.forEach(r => LAB.set(label(r), r[0]));
  dl.innerHTML = top.map(r => `<option value="${esc(label(r))}"></option>`).join('');
};
document.addEventListener('input', e => { if (e.target.dataset?.ccin) fill(e.target); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset?.ccstat !== undefined) return setQ({ stat: t.value });
  if (!t.dataset?.ccin) return;
  const v = t.value.trim(), id = LAB.get(v) || [...LAB].find(([k]) => k.toLowerCase().startsWith(v.toLowerCase() + ' ('))?.[1];
  if (id) setQ({ [t.dataset.ccin]: id });
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ccby],[data-ccrun],[data-ccclear]'); if (!b) return;
  if (b.dataset.ccclear) return setQ({ a: null, b: null });
  if (b.dataset.ccby) setQ({ by: b.dataset.ccby === 'age' ? 'age' : null });
  if (b.dataset.ccrun) setQ({ run: b.dataset.ccrun === '1' ? '1' : null });
});
F.search.push(q => /career|compare|vs|versus|side by side/.test(q) ? [{ href: '#careers', l: 'Compare careers', s: 'Two careers lined up by season or age' }] : []);
}
