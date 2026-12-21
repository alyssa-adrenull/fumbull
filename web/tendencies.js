/* Coach and play-calling tendencies (#tendencies, #tendencies-<team>): how often each offense passes by
   down and distance, by score and in neutral situations, pass rate over expected, shotgun and no-huddle use,
   how deep and where the ball goes, run direction and fourth-down aggressiveness, each read against the
   league average. Data: data/tendencies.json from scripts/build_tendencies.py (daily refresh, nflverse
   play-by-play). Also a short card on team pages. */
{
const F = window.Fumbull, { esc } = F;
let T = null, busy = null;
const load = () => busy ||= F.getJSON('tendencies.json').then(d => { T = d || { teams: {}, lg: {} }; });
const S = { sort: 'neu', dir: -1 };
const v = (o, k) => o?.[k]?.[0];
const n = (o, k) => o?.[k]?.[1] || 0;
const P = x => x == null ? '–' : Math.round(x * 100) + '%';
const PP = x => x == null ? '–' : (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(Math.round(x * 100)) + '%';
const DOWN = ['1st', '2nd', '3rd'];
const name = id => F.D.T[id]?.name || id;
// Tint a cell by how far a pass rate sits from the league's: orange = throws more, teal = runs more.
const tint = (x, lg, k = 0.2) => { if (x == null || lg == null) return ''; const d = x - lg, a = Math.min(1, Math.abs(d) / k) * 42;
  return a < 4 ? '' : ` data-s="background:color-mix(in srgb, var(${d > 0 ? '--c1' : '--c0'}) ${a.toFixed(0)}%, transparent)"`; };
const lean = (x, lg) => x == null ? '' : x - lg >= 0.04 ? 'pass-heavy' : lg - x >= 0.04 ? 'run-heavy' : 'about average';

// [key, header, format, higher means..., tooltip]
const COLS = [
  ['neu', 'Neutral pass rate', P, 'How often they pass on 1st to 3rd down when the game is close (win chance 20-80%), outside the last 2 minutes of a half.'],
  ['proe', 'Pass rate over expected', PP, 'How much more often they pass than an average team would in the same down, distance, field position, score, and time.'],
  ['neu12', 'Early-down pass rate', P, 'Pass rate on 1st and 2nd down in neutral situations.'],
  ['go4sm', '4th & short go rate', P, 'How often they go for it on 4th and 1 or 2 past their own 40, instead of punting or kicking.'],
  ['gun', 'Shotgun', P, 'Share of plays from shotgun or pistol.'],
  ['nohud', 'No huddle', P, 'Share of plays run without a huddle.'],
  ['air', 'Avg air yards', x => x == null ? '–' : F.f1(x), 'Average distance the ball travels past the line of scrimmage on throws.'],
  ['deep', 'Deep throws', P, 'Share of throws 20 or more yards downfield.']
];

function leagueView() {
  const L = T.lg, ids = Object.keys(T.teams).filter(id => F.D.T[id]);
  ids.sort((a, b) => S.sort === 'team' ? name(a).localeCompare(name(b)) * -S.dir : ((v(T.teams[b], S.sort) ?? -9) - (v(T.teams[a], S.sort) ?? -9)) * -S.dir);
  const th = (k, l, tip) => `<th${k === 'team' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === k ? ' on' + (S.dir > 0 ? ' up' : '') : ''}" data-tdsort="${k}" title="${esc(tip || '')}">${esc(l)}</button></th>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Play-calling tendencies</h1><p>How every offense calls it in ${T.season}: when they throw, how aggressive they are on fourth down, and how they line up. Click a team for its full breakdown by down, distance, and score.</p>
    <div class="figs"><div class="fig"><b>${P(v(L, 'neu'))}</b><span>League pass rate in neutral situations</span></div><div class="fig"><b>${P(v(L, 'go4sm'))}</b><span>League go rate on 4th and short</span><small>past their own 40</small></div><div class="fig"><b>${P(v(L, 'gun'))}</b><span>Plays from shotgun</span></div></div></div></section>
  <section class="sec"><div class="wrap stack"><div class="card flush scroll"><h2>Every offense</h2>
    <table class="tdt"><thead><tr>${th('team', 'Team')}<th class="l">Head coach</th>${COLS.map(c => th(c[0], c[1], c[3])).join('')}</tr></thead><tbody>${ids.map(id => { const t = T.teams[id];
      return `<tr><td class="l stk"><a href="#tendencies-${esc(id)}">${F.tmb(id)}${esc(name(id))}</a></td><td class="l small">${esc(t.coach || '')}</td>${COLS.map(c => `<td${c[0] === 'neu' || c[0] === 'neu12' ? tint(v(t, c[0]), v(L, c[0]), 0.12) : ''}>${c[2](v(t, c[0]))}</td>`).join('')}</tr>`; }).join('')}
      <tr class="tdlg"><td class="l stk"><b>League</b></td><td></td>${COLS.map(c => `<td><b>${c[2](v(L, c[0]))}</b></td>`).join('')}</tr></tbody></table>
    <p class="note">Pass plays include sacks and scrambles (they were called passes). Kneel-downs, spikes, and two-point tries are left out. Orange cells pass more than average, teal cells run more. Regular season and playoffs, from nflverse play-by-play.</p></div></div></section>`;
}

function grid(t, L) {
  const rows = [1, 2, 3].map(d => `<tr><th class="l">${DOWN[d - 1]} down</th>${T.dist.map(x => { const k = `d${d}_${x}`, val = v(t, k), cnt = n(t, k);
    return `<td${cnt >= 8 ? tint(val, v(L, k)) : ''} title="${cnt} plays. League: ${P(v(L, k))}">${cnt ? `<b>${P(val)}</b>` : '–'}<small>${cnt >= 8 ? `lg ${P(v(L, k))}` : cnt ? `${cnt} plays` : ''}</small></td>`; }).join('')}</tr>`).join('');
  return `<table class="tdgrid"><thead><tr><th class="l">Pass rate</th>${T.dist.map(x => `<th>${esc(x)} to go</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

function barRow(label, x, lg, cnt) {
  return `<div class="tdbar"><span class="l">${esc(label)}</span><span class="tdtrack"><i data-s="width:${((x || 0) * 100).toFixed(1)}%"></i><b data-s="left:${((lg || 0) * 100).toFixed(1)}%" title="League ${P(lg)}"></b></span><span class="r"><b>${P(x)}</b> <small class="mute">${cnt} plays</small></span></div>`;
}

function teamView(id) {
  const t = T.teams[id], L = T.lg, tm = F.D.T[id];
  if (!t) return F.notFound();
  const neu = v(t, 'neu'), proe = v(t, 'proe');
  const rank = k => { const all = Object.values(T.teams).map(o => v(o, k)).filter(x => x != null).sort((a, b) => b - a); return all.indexOf(v(t, k)) + 1; };
  const split = (pre, keys, lab) => keys.map(k => `<div class="tdsplit"><span>${esc(lab(k))}</span><b>${P(v(t, pre + k))}</b><small class="mute">lg ${P(v(L, pre + k))}</small></div>`).join('');
  const go = v(t, 'go4sm');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#tendencies">← All teams</a>
    <p class="pv-k">Play-calling tendencies · ${T.season}</p><h1>${F.tmb(id)}${esc(tm.name)}</h1>
    <p>${t.coach ? `Head coach ${esc(t.coach)}. ` : ''}In neutral situations they pass ${P(neu)} of the time, ${lean(neu, v(L, 'neu'))} (league ${P(v(L, 'neu'))}), and their pass rate is ${Math.abs(Math.round(proe * 100))} points ${proe >= 0 ? 'above' : 'below'} what an average team would call in the same spots.</p>
    <div class="figs">
      <div class="fig"><b>${PP(proe)}</b><span>Pass rate over expected</span><small>${F.ord(rank('proe'))} most pass-happy of 32</small></div>
      <div class="fig"><b>${P(go)}</b><span>Go rate on 4th and short</span><small>${n(t, 'go4sm')} chances, league ${P(v(L, 'go4sm'))}</small></div>
      <div class="fig"><b>${P(v(t, 'conv4'))}</b><span>4th downs converted</span><small>${n(t, 'conv4')} tries</small></div>
      <div class="fig"><b>${P(v(t, 'gun'))}</b><span>From shotgun</span><small>No huddle ${P(v(t, 'nohud'))}</small></div>
    </div></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card flush scroll"><h2>Pass rate by down and distance</h2>${grid(t, L)}<p class="note">Orange: they throw more than the league in that spot. Teal: they run more. "lg" is the league rate. Cells with fewer than 8 plays aren't shaded.</p></div>
    <div class="grid2">
      <div class="card"><h2>By score</h2>${T.score.map(s => barRow(s, v(t, 's_' + s), v(L, 's_' + s), n(t, 's_' + s))).join('')}<p class="note">Pass rate by score margin, outside the last 2 minutes of each half. The dark tick is the league rate.</p></div>
      <div class="card"><h2>Situations</h2>${barRow('Neutral, 1st-3rd down', neu, v(L, 'neu'), n(t, 'neu'))}${barRow('Neutral, early downs', v(t, 'neu12'), v(L, 'neu12'), n(t, 'neu12'))}${barRow('Red zone', v(t, 'rz'), v(L, 'rz'), n(t, 'rz'))}${barRow('Goal to go', v(t, 'gl'), v(L, 'gl'), n(t, 'gl'))}${barRow('All plays', v(t, 'pass'), v(L, 'pass'), n(t, 'pass'))}</div>
    </div>
    <div class="grid2">
      <div class="card"><h2>Where the throws go</h2><div class="tdsplits">${split('pl_', ['left', 'middle', 'right'], k => k[0].toUpperCase() + k.slice(1))}</div>
        <div class="tdsplits"><div class="tdsplit"><span>Avg air yards</span><b>${F.f1(v(t, 'air'))}</b><small class="mute">lg ${F.f1(v(L, 'air'))}</small></div><div class="tdsplit"><span>Deep (20+)</span><b>${P(v(t, 'deep'))}</b><small class="mute">lg ${P(v(L, 'deep'))}</small></div><div class="tdsplit"><span>At or behind the line</span><b>${P(v(t, 'behind'))}</b><small class="mute">lg ${P(v(L, 'behind'))}</small></div></div></div>
      <div class="card"><h2>Where the runs go</h2><div class="tdsplits">${split('rl_', ['left', 'middle', 'right'], k => k[0].toUpperCase() + k.slice(1))}</div>
        <div class="tdsplits"><div class="tdsplit"><span>Outside the tackles</span><b>${P(v(t, 'outside'))}</b><small class="mute">lg ${P(v(L, 'outside'))}</small></div></div><p class="note">Designed runs only; scrambles count as passes.</p></div>
    </div>
    <div class="card"><h2>Fourth down</h2><div class="tdsplits">
      <div class="tdsplit"><span>Went for it, all 4th downs</span><b>${P(v(t, 'go4'))}</b><small class="mute">${n(t, 'go4')} 4th downs, lg ${P(v(L, 'go4'))}</small></div>
      <div class="tdsplit"><span>4th and 1-2, anywhere</span><b>${P(v(t, 'go4s'))}</b><small class="mute">${n(t, 'go4s')} chances, lg ${P(v(L, 'go4s'))}</small></div>
      <div class="tdsplit"><span>4th and 1-2, past own 40</span><b>${P(go)}</b><small class="mute">${n(t, 'go4sm')} chances, lg ${P(v(L, 'go4sm'))}</small></div>
      <div class="tdsplit"><span>Converted when going</span><b>${P(v(t, 'conv4'))}</b><small class="mute">${n(t, 'conv4')} tries, lg ${P(v(L, 'conv4'))}</small></div></div>
      <p class="note">"Went for it" means a run or pass on 4th down rather than a punt or field goal attempt. Fake punts count as going for it.</p></div>
    <p class="note">Regular season and playoffs, from nflverse play-by-play. Pass plays include sacks and scrambles. <a href="#t-${esc(id)}">Back to the ${esc(tm.name)} page</a> · <a href="#tendencies">Compare every team</a></p>
  </div></section>`;
}

function view(h) {
  if (!T.teams || !Object.keys(T.teams).length) return `<section class="sec"><div class="wrap">${F.empty('No play-by-play yet', 'Tendencies appear once this season\'s play-by-play is in.')}</div></section>`;
  const id = h.startsWith('tendencies-') ? h.slice(11).toUpperCase() : null;
  return id ? teamView(id) : leagueView();
}

document.addEventListener('click', e => {
  if (location.hash !== '#tendencies') return;
  const b = e.target.closest('[data-tdsort]'); if (!b) return;
  const k = b.dataset.tdsort; S.dir = S.sort === k ? -S.dir : -1; S.sort = k; F.route(true);
});

F.slots.team = [...(F.slots.team || []), tm => {
  if (!T) { load().then(() => { if (F.onTeam(tm.id, 1)) F.route(true); }); return ''; }
  return card(T.teams[tm.id], T.lg, tm.id);
}];
F.slots.teamPast = [...(F.slots.teamPast || []), p => card(p.X.tend[p.id] && Object.fromEntries(Object.entries(p.X.tend[p.id]).map(([k, x]) => [k, [x]])), Object.fromEntries(Object.entries(p.X.tend.lg).map(([k, x]) => [k, [x]])))];
function card(t, L, link) {
  if (!t) return '';
  return `<div class="card"><div class="head"><h2>Play-calling</h2>${link ? `<a class="more" href="#tendencies-${esc(link)}">Full tendencies</a>` : ''}</div>
    <div class="tdsplits">
      <div class="tdsplit"><span>Neutral pass rate</span><b>${P(v(t, 'neu'))}</b><small class="mute">${lean(v(t, 'neu'), v(L, 'neu'))}, lg ${P(v(L, 'neu'))}</small></div>
      ${v(t, 'proe') == null ? '' : `<div class="tdsplit"><span>Pass rate over expected</span><b>${PP(v(t, 'proe'))}</b><small class="mute">vs an average team</small></div>`}
      <div class="tdsplit"><span>3rd and short pass rate</span><b>${P(v(t, 'd3_1-3'))}</b><small class="mute">lg ${P(v(L, 'd3_1-3'))}</small></div>
      <div class="tdsplit"><span>4th and short go rate</span><b>${P(v(t, 'go4sm'))}</b><small class="mute">lg ${P(v(L, 'go4sm'))}</small></div>
    </div>${t.coach ? `<p class="note">Head coach: ${esc(t.coach)}.</p>` : ''}</div>`;
}

F.pages.push({ id: 'tendencies', match: h => h === 'tendencies' || h.startsWith('tendencies-'), nav: 'teams', need: () => T ? null : load(), view });
F.search.push(q => /tendenc|play.?call|coach|fourth down|4th down|pass rate/.test(q) ? [{ href: '#tendencies', l: 'Play-calling tendencies', s: 'Pass rates, 4th-down aggressiveness, shotgun use' }] : []);
}
