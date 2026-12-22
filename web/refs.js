/* Referee crew stats (#refs, #refs-<season>, #ref-<slug>): how many flags each crew throws, on whom, which
   penalties they call more or less than the league, and how scoring and the home team do in their games. The
   referee leads a seven-person crew that stays together all season, so crews go by their referee.
   Data: data/refs.json from scripts/build_refs.py (nflverse officials and play by play since 2015, nfldata
   lines). Also the referee button on game pages: this season's here, past ones through F.refBtn. */
{
const F = window.Fumbull, { esc } = F;
let R = null, busy = null;
const S = { sort: 'fpg', dir: -1 };
const re = () => F.route(true);
const load = () => busy ||= F.getJSON('refs.json').then(d => { R = d || { seasons: [], refs: {}, lg: {}, types: [] }; re(); });
const slug = F.slug;
const per = (t, k) => t.g ? t[k] / t.g : 0;
const f1 = v => F.f1(v);
const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
// how a crew's rate for one penalty compares with the league: 1.25 = called 25% more often per game
const ratio = (t, L, ty) => { const a = per({ ...t.ty, g: t.g }, ty), b = per({ ...L.ty, g: L.g }, ty); return b ? a / b : null; };
function leans(t, L, n = 2) {
  const xs = R.types.map(ty => [ty, ratio(t, L, ty), t.ty[ty] || 0]).filter(x => x[1] != null && (L.ty[x[0]] || 0) / L.g >= 0.15 && t.g >= 4);
  return { more: xs.filter(x => x[1] >= 1.2 && x[2] >= 4).sort((a, b) => b[1] - a[1]).slice(0, n), less: xs.filter(x => x[1] <= 0.8).sort((a, b) => a[1] - b[1]).slice(0, n) };
}
const seasonSel = s => `<label class="small">Season <select data-rfseason>${[...R.seasons].reverse().map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;

function listView(s) {
  const L = R.lg[s];
  if (!L) return F.notFound();
  const rows = Object.entries(R.refs).filter(([, r]) => r.s[s]).map(([n, r]) => { const t = r.s[s]; return { n, t, g: t.g, fpg: per(t, 'fl'), ypg: per(t, 'yd'), ha: per(t, 'hfl') - per(t, 'afl'), hw: t.hw / t.g, ppg: per(t, 'pts'), ov: t.ovn ? t.ov / t.ovn : null }; });
  const k = S.sort;
  rows.sort((a, b) => k === 'n' ? a.n.localeCompare(b.n) * -S.dir : ((a[k] ?? -9) - (b[k] ?? -9)) * S.dir);
  const th = (key, l, tip = '') => `<th${key === 'n' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === key ? ' on' + (S.dir > 0 ? ' up' : '') : ''}" data-rfsort="${key}" title="${esc(tip)}">${l}</button></th>`;
  const lfpg = per(L, 'fl');
  const most = [...rows].filter(r => r.g >= 4).sort((a, b) => b.fpg - a.fpg);
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Referee crew stats</h1><p>Every officiating crew in ${s}, led by its referee: how many flags they throw, whether the home or road team gets flagged more, and how scoring goes in their games. Click a referee for their penalty tendencies and every game.</p>
    <div class="figs"><div class="fig"><b>${f1(lfpg)}</b><span>Accepted penalties per game, league</span></div>${most.length ? `<div class="fig"><b>${f1(most[0].fpg)}</b><span>Most flags per game</span><small>${esc(most[0].n)}</small></div><div class="fig"><b>${f1(most[most.length - 1].fpg)}</b><span>Fewest flags per game</span><small>${esc(most[most.length - 1].n)}</small></div>` : ''}<div class="fig"><b>${pc(L.hw, L.g)}</b><span>Home teams' win rate</span></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${seasonSel(s)}</div>
    <div class="card flush scroll"><h2>Every crew, ${s}</h2><table><thead><tr>${th('n', 'Referee')}${th('g', 'Games')}${th('fpg', 'Flags per game', 'Accepted penalties per game, both teams')}${th('ypg', 'Penalty yards per game')}${th('ha', 'Home minus road flags', 'Flags per game on the home team minus flags on the road team. Positive: the home team gets flagged more.')}${th('hw', 'Home win %')}${th('ppg', 'Points per game', 'Both teams combined')}${th('ov', 'Over %', 'Games that went over the betting total')}<th class="l">Calls more than most</th></tr></thead>
      <tbody>${rows.map(r => { const ln = leans(r.t, L, 1).more[0]; return `<tr><td class="l stk"><a href="#ref-${slug(r.n)}">${esc(r.n)}</a></td><td>${r.g}</td><td><b>${f1(r.fpg)}</b></td><td>${f1(r.ypg)}</td><td>${sg(r.ha)}</td><td>${Math.round(r.hw * 100)}%</td><td>${f1(r.ppg)}</td><td>${r.ov == null ? '–' : Math.round(r.ov * 100) + '%'}</td><td class="l small">${ln ? `${esc(ln[0])} (${Math.round((ln[1] - 1) * 100)}% more)` : ''}</td></tr>`; }).join('')}
      <tr class="tdlg"><td class="l stk"><b>League</b></td><td>${L.g}</td><td><b>${f1(lfpg)}</b></td><td>${f1(per(L, 'yd'))}</td><td>${sg(per(L, 'hfl') - per(L, 'afl'))}</td><td>${pc(L.hw, L.g)}</td><td>${f1(per(L, 'pts'))}</td><td>${pc(L.ov, L.ovn)}</td><td></td></tr></tbody></table></div>
    <p class="note">Accepted penalties only (declined and offsetting flags don't show up in the play by play the same way, so they're left out). A crew can have a fill-in referee for a game, which counts under the fill-in. Crews are a small sample: 16 or 17 games a season, so a gap of a flag or two per game can be chance. Officials from nflverse, penalties from nflverse play by play, and betting totals from nfldata. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>
  </div></section>`;
}

function refView(sl) {
  const name = Object.keys(R.refs).find(n => slug(n) === sl);
  if (!name) return F.notFound();
  const r = R.refs[name], ss = Object.keys(r.s).map(Number).sort((a, b) => b - a);
  const s = S.rs && r.s[S.rs] ? S.rs : ss[0], t = r.s[s], L = R.lg[s];
  const ln = leans(t, L, 2);
  const list = xs => xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`;
  const typeRows = R.types.filter(ty => (L.ty[ty] || 0) / L.g >= 0.1).map(ty => { const a = (t.ty[ty] || 0) / t.g, b = (L.ty[ty] || 0) / L.g, x = b ? a / b : 1;
    return `<tr><td class="l">${esc(ty)}</td><td>${a.toFixed(2)}</td><td>${b.toFixed(2)}</td><td class="l"><span class="rf-bar"><i class="${x >= 1 ? 'up' : 'dn'}" data-s="width:${Math.min(50, Math.abs(x - 1) * 50).toFixed(1)}%"></i></span> <span class="small ${x >= 1.2 ? 'bad' : x <= 0.8 ? 'good' : 'mute'}">${x >= 1 ? '+' : '−'}${Math.abs(Math.round((x - 1) * 100))}%</span></td></tr>`; }).join('');
  const byS = ss.map(x => { const q = r.s[x], l = R.lg[x]; return `<tr><td><button class="linkbtn" data-rfs="${x}">${x}</button></td><td>${q.g}</td><td><b>${f1(per(q, 'fl'))}</b> <span class="mute small">lg ${f1(per(l, 'fl'))}</span></td><td>${f1(per(q, 'yd'))}</td><td>${sg(per(q, 'hfl') - per(q, 'afl'))}</td><td>${pc(q.hw, q.g)}</td><td>${f1(per(q, 'pts'))}</td><td>${pc(q.ov, q.ovn)}</td><td>${q.ot}</td></tr>`; }).join('');
  const games = s === R.cur && r.g ? r.g : [];
  const desc = `${ln.more.length ? `In ${s}, this crew called ${list(ln.more.map(x => `${x[0].toLowerCase()} ${Math.round((x[1] - 1) * 100)}% more often`))} than the league average` : `In ${s}, no penalty stood out as called far more often than the league average`}${ln.less.length ? `, and ${list(ln.less.map(x => `${x[0].toLowerCase()} ${Math.round((1 - x[1]) * 100)}% less often`))}` : ''}.`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#refs-${s}">← Referee crews</a><h1>${esc(name)}'s crew</h1><p>${esc(desc)}</p>
    <div class="figs"><div class="fig"><b>${f1(per(t, 'fl'))}</b><span>Flags per game in ${s}</span><small>league ${f1(per(L, 'fl'))}</small></div><div class="fig"><b>${f1(per(t, 'hfl'))} / ${f1(per(t, 'afl'))}</b><span>Flags on the home / road team per game</span></div><div class="fig"><b>${pc(t.hw, t.g)}</b><span>Home team wins</span><small>league ${pc(L.hw, L.g)}</small></div><div class="fig"><b>${pc(t.ov, t.ovn)}</b><span>Games over the total</span><small>${f1(per(t, 'pts'))} points per game</small></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls"><label class="small">Season <select data-rfrs>${ss.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <div class="stack">
      ${r.crew?.length ? `<div class="card"><h2>The crew${r.last ? `, ${r.last}` : ''}</h2><div class="kv">${r.crew.map(([p, n]) => `<div><span>${esc(p)}</span><b class="rf-nm">${esc(n)}</b></div>`).join('')}</div><p class="note">From their latest game; crews change a little through a season when officials fill in elsewhere.</p></div>` : ''}
      <div class="card flush scroll"><h2>Penalty tendencies, ${s}</h2><table><thead><tr><th class="l">Penalty</th><th>Per game</th><th>League</th><th class="l">Compared with the league</th></tr></thead><tbody>${typeRows}</tbody></table></div>
      ${games.length ? `<div class="card flush scroll"><h2>Every game, ${s}</h2><table><thead><tr><th class="l">Game</th><th>Score</th><th>Flags on road team</th><th>Flags on home team</th><th>Penalty yards</th></tr></thead><tbody>${games.map(g => `<tr><td class="l"><a href="${F.gHash(g[0])}">Wk ${g[1]}: ${esc(g[2])} at ${esc(g[3])}</a></td><td>${g[4]}-${g[5]}</td><td>${g[6]}</td><td>${g[7]}</td><td>${g[8]}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="card flush scroll"><h2>Season by season</h2><table><thead><tr><th>Season</th><th>Games</th><th>Flags per game</th><th>Penalty yards</th><th>Home minus road flags</th><th>Home win %</th><th>Points per game</th><th>Over %</th><th>Overtime games</th></tr></thead><tbody>${byS}</tbody></table></div>
    </div>
    <p class="note">Penalty types with at least one call every ten games across the league. Orange: called at least 20% more often than average; teal: 20% less. Accepted penalties only. <a href="/how-it-works/#team-and-game-charts">How it works</a>.</p>
  </div></section>`;
}

function view(h) {
  if (!R) { load(); return F.loadingHTML('Loading referee crews…'); }
  if (!R.seasons.length) return F.empty('No crew stats yet', 'Referee crew stats appear after the next data refresh.');
  if (h.startsWith('ref-')) return refView(h.slice(4));
  return listView(+(h.split('-')[1] || R.cur));
}
// Game centre: who refereed this game, with the crew's flag rate, for this season's games.
let byGame = null;
(F.slots.gameActs ||= []).push(gid => {
  if (!R) { load(); return ''; }
  if (!byGame) { byGame = {}; for (const [n, r] of Object.entries(R.refs)) for (const g of r.g || []) byGame[g[0]] = [n, g]; }
  const x = byGame[gid]; if (!x) return '';
  return btn(x[0], x[1][6] + x[1][7]);
});
const btn = (n, flags) => `<a class="btn" href="#ref-${slug(n)}"><span class="bi" aria-hidden="true">🦓</span>Referee: ${esc(n)} (${flags} flags)</a>`;
// a past game's referee, when that season has crew stats (2015 on)
F.refBtn = (y, n, flags) => { if (!R) { load(); return ''; } const at = k => R.refs[k]?.s[y], last = s => s.split(' ').pop();
  const k = at(n) ? n : Object.keys(R.refs).find(k => at(k) && last(k) === last(n) && k.slice(0, 3) === n.slice(0, 3)); // Ron Torbert is Ronald Torbert here
  return k ? btn(k, flags) : ''; };

document.addEventListener('click', e => {
  const b = e.target.closest('[data-rfsort],[data-rfs]'); if (!b) return;
  if (b.dataset.rfs) { S.rs = +b.dataset.rfs; scrollTo(0, 0); }
  else { const k = b.dataset.rfsort; if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'n' ? 1 : -1; } }
  re();
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-rfseason]')) location.hash = `#refs-${e.target.value}`;
  if (e.target.matches('[data-rfrs]')) { S.rs = +e.target.value; re(); }
});
F.pages.push({ id: 'refs', match: h => h === 'refs' || /^refs-\d{4}$/.test(h) || h.startsWith('ref-'), nav: 'teams', view });
F.search.push(q => /\bref|official|penalt|flag|crew|umpire/.test(q) ? [{ href: '#refs', l: 'Referee crew stats', s: 'Flags, home and road calls, and tendencies by crew' }] : []);
}
