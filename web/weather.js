/* Weather and venue splits (#weather, and a card on QB/RB/WR/TE player pages): fantasy points and yards
   in domes and outdoors, on grass and turf, in cold (40 F or colder), heat (80 F+), wind (15 mph+), rain
   and snow, against the player's own average. Careers since 1999 plus this season. Data:
   data/weather.json from scripts/build_weather.py (career splits yearly, this season's game conditions daily). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let W = null, busy = null;
const load = () => busy ||= fetch('data/weather.json').then(r => r.ok ? r.json() : null).catch(() => null).then(d => { W = d || { games: {}, players: {} }; memo = {}; });
const COLS = ['fantasy_points', 'fantasy_points_ppr', 'receptions', 'passing_yards', 'passing_tds', 'passing_interceptions', 'rushing_yards', 'rushing_tds', 'receiving_yards', 'receiving_tds', 'fumbles_lost_total'];
const B = [['dome', 'Dome or closed roof', '🏟️'], ['out', 'Outdoors', '🌤️'], ['grass', 'Grass', '🌱'], ['turf', 'Artificial turf', '🟩'],
  ['cold', 'Cold (40°F or colder)', '🥶'], ['hot', 'Hot (80°F or warmer)', '🥵'], ['wind', 'Windy (15+ mph)', '💨'], ['rain', 'Rain', '🌧️'], ['snow', 'Snow', '🌨️']];
const MIN = { rain: 3, snow: 2 };
const S = { b: 'cold', pos: 'ALL', wk: 0 };
let memo = {};

const buckets = c => { const [ind, grass, temp, wind, pr] = c, o = [ind ? 'dome' : 'out'];
  if (grass != null) o.push(grass ? 'grass' : 'turf');
  if (!ind) { if (temp != null && temp <= 40) o.push('cold'); if (temp != null && temp >= 80) o.push('hot'); if (wind != null && wind >= 15) o.push('wind'); if (pr) o.push(pr); }
  return o; };
const gidOf = (p, w) => { const t = F.D.T[w.opp]; const g = t?.games.find(x => x.wk === w.wk); return g?.gid; };
const add = (a, b) => a.map((x, i) => x + (b[i] || 0));
const fromWk = w => [1, w.std || 0, w.ppr || 0, w.rec || 0, w.pyd || 0, w.ptd || 0, w.int || 0, w.ryd || 0, w.rtd || 0, w.yd || 0, w.td || 0, w.fl || 0];

// career (before this season) plus this season, by bucket; "all" = every game
function splits(p) {
  if (memo[p.id]) return memo[p.id];
  const out = {}, past = W.players[p.id] || {};
  for (const [k, v] of Object.entries(past)) out[k] = v.slice();
  for (const w of p.wk) { const c = W.games[gidOf(p, w)]; if (!c) continue;
    for (const b of buckets(c)) out[b] = add(out[b] || Array(12).fill(0), fromWk(w)); }
  out.all = add(out.dome || Array(12).fill(0), out.out || Array(12).fill(0));
  return memo[p.id] = out;
}
const ptsOf = (a, pos) => { const x = Object.fromEntries(COLS.map((c, i) => [c, a[i + 1]])); return F.fpOf(a[1], a[2], a[3], x, pos); };
const ppg = (a, pos) => a && a[0] ? ptsOf(a, pos) / a[0] : null;
const yds = (a, pos) => pos === 'QB' ? a[4] + a[7] : pos === 'RB' ? a[7] + a[9] : a[9];
const tds = a => a[5] + a[8] + a[10];
const diffTxt = d => d == null ? '' : `<span class="${d >= 1 ? 'good' : d <= -1 ? 'bad' : 'mute'}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${F.f1(Math.abs(d))}</span>`;

function playerCard(p) {
  if (!['QB', 'RB', 'WR', 'TE'].includes(p.pos)) return '';
  const s = splits(p), all = s.all; if (!all || all[0] < 4) return '';
  const avg = ppg(all, p.pos), yl = p.pos === 'QB' ? 'Pass + rush yds' : p.pos === 'RB' ? 'Scrimmage yds' : 'Rec yds';
  const rows = B.filter(([k]) => s[k]?.[0]).map(([k, l, ic]) => { const a = s[k], small = a[0] < (MIN[k] || 4);
    return `<tr class="${small ? 'mute' : ''}"><td class="l">${ic} ${esc(l)}</td><td>${a[0]}</td><td><b>${F.f1(ppg(a, p.pos))}</b></td><td>${small ? '<span class="small">small sample</span>' : diffTxt(ppg(a, p.pos) - avg)}</td><td>${Math.round(yds(a, p.pos) / a[0])}</td><td>${F.f1(tds(a) / a[0])}</td></tr>`; }).join('');
  return `<div class="card flush scroll"><div class="head"><h2>Weather and venue</h2><a class="more" href="#weather">Everyone's splits →</a></div>
    <table><thead><tr><th class="l">Conditions</th><th>G</th><th>${esc(F.FMT[F.fmt])} per game</th><th>vs his avg</th><th>${yl} per game</th><th>TD per game</th></tr></thead><tbody>
    <tr><td class="l"><b>All games</b></td><td>${all[0]}</td><td><b>${F.f1(avg)}</b></td><td></td><td>${Math.round(yds(all, p.pos) / all[0])}</td><td>${F.f1(tds(all) / all[0])}</td></tr>${rows}</tbody></table>
    <p class="note">Every game since 1999, playoffs included, with this season. Rain and snow come from game-day weather reports from 2001 on; temperature and wind are at kickoff. Under ${4} games (3 for rain, 2 for snow) is marked as a small sample.</p></div>`;
}

function venue(c) { if (!c) return ''; const [ind, grass, temp, wind, pr] = c;
  return [ind ? '🏟️ Dome' : '🌤️ Outdoors', grass == null ? '' : grass ? 'grass' : 'turf', temp != null ? `${temp}°F` : '', wind != null ? `wind ${wind} mph` : '', pr].filter(Boolean).join(' · '); }

function view() {
  const D = F.D, wk = D.meta.nextWeek, esc_ = esc;
  const ps = D.players.filter(p => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) && (S.pos === 'ALL' || p.pos === S.pos) && p.wk.length);
  const min = MIN[S.b] || 6;
  const rows = ps.map(p => { const s = splits(p), a = s[S.b], all = s.all; if (!a || a[0] < min || !all || all[0] < 16) return null;
    const v = ppg(a, p.pos), avg = ppg(all, p.pos); return { p, a, v, avg, d: v - avg }; }).filter(Boolean);
  const up = rows.slice().sort((x, y) => y.d - x.d).slice(0, 15), down = rows.slice().sort((x, y) => x.d - y.d).slice(0, 15);
  const tbl = (list, title) => `<div class="card flush scroll"><h2>${title}</h2><table><thead><tr><th class="l">Player</th><th>G</th><th>Per game</th><th>His avg</th><th>Diff</th></tr></thead><tbody>${list.map(r => `<tr><td class="l">${F.pLink(r.p)} <span class="mute small">${esc(r.p.pos)} ${esc(r.p.team)}</span></td><td>${r.a[0]}</td><td><b>${F.f1(r.v)}</b></td><td>${F.f1(r.avg)}</td><td>${diffTxt(r.d)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Not enough games yet.</td></tr>'}</tbody></table></div>`;
  // this week's slate: venue and the players whose venue splits stand out
  const sw = S.wk && S.wk <= wk ? S.wk : wk, past = sw < wk || F.allGames().filter(g => g.wk === sw).every(g => g.res != null);
  const slate = F.allGames().filter(g => g.wk === sw).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  // past weeks: the game's top fantasy scorers that week, with how that compares with their usual
  const tops = g => D.players.filter(p => (p.team === g.homeT || p.team === g.awayT) && ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).map(p => { const w = p.wk.find(x => x.wk === sw); return w ? [p, F.pts(w)] : null; })
    .filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, v]) => { const avg = F.ppg(p); return `${F.pLink(p)} <b>${F.f1(v)}</b>${p.wk.length >= 4 ? ` <span class="mute small">(avg ${F.f1(avg)})</span>` : ''}`; }).join(' · ');
  const score = g => g.res != null && g.pf != null ? ` <span class="mute small">${g.pa}-${g.pf}</span>` : '';
  const weeks = Array.from({ length: wk }, (_, i) => i + 1);
  const notes = g => { const c = W.games[g.gid]; if (!c) return ''; const bs = buckets(c).filter(b => b !== 'cold' && b !== 'hot' && b !== 'wind');
    const hits = D.players.filter(p => (p.team === g.homeT || p.team === g.awayT) && ['QB', 'RB', 'WR', 'TE'].includes(p.pos) && F.ppg(p) >= 8).map(p => { const s = splits(p), avg = ppg(s.all, p.pos);
      const best = bs.map(b => [b, s[b]]).filter(([, a]) => a && a[0] >= 8).map(([b, a]) => [b, ppg(a, p.pos) - avg]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
      return best && Math.abs(best[1]) >= 2.5 ? [p, best] : null; }).filter(Boolean).slice(0, 4);
    return hits.map(([p, [b, d]]) => `${F.pLink(p)} ${diffTxt(d)} <span class="mute small">${esc(B.find(x => x[0] === b)[1].toLowerCase())}</span>`).join(' · '); };
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Weather and venue splits</h1><p>How players do in domes and outdoors, on grass and turf, and in cold, heat, wind, rain and snow, against their own average. Careers since 1999 plus this season, in ${esc_(F.FMT[F.fmt])} points.</p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="card flush scroll"><div class="head"><h2>Week ${sw} ${past ? 'conditions' : 'venues'}</h2><label class="wx-wk"><span class="vh">Week</span><select data-wxwk aria-label="Week">${weeks.map(w => `<option value="${w}"${w === sw ? ' selected' : ''}>Week ${w}${w === wk && !past ? ' (next)' : ''}</option>`).join('')}</select></label></div>
      <table><thead><tr><th class="l">Game</th><th class="l">${past ? 'Conditions' : 'Venue'}</th><th class="l">${past ? 'Top fantasy scores' : 'Splits worth knowing'}</th></tr></thead><tbody>${slate.map(g => `<tr><td class="l">${esc(g.awayT)} @ ${esc(g.homeT)}${score(g)}</td><td class="l small">${venue(W.games[g.gid]) || '<span class="mute">Not reported</span>'}</td><td class="l small">${past ? tops(g) : notes(g)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No games this week.</td></tr>'}</tbody></table>
      <p class="note">${past ? `Kickoff temperature, wind and precipitation as reported for each game in week ${sw}, with the three best ${esc_(F.FMT[F.fmt])} scores from each game and the player's season average.` : 'Forecasts aren\'t in the data, so check the weather closer to kickoff. "Splits worth knowing" lists players averaging 2.5+ points more or less than usual in this venue type or surface (8+ games).'} Pick any week of the season above.</p></div>
    <div class="controls">${F.seg('wxb', B.map(([k, l, ic]) => [k, `${ic} ${l.split(' (')[0]}`]), S.b, 'Conditions')}</div>
    <div class="controls">${F.seg('wxpos', ['ALL', 'QB', 'RB', 'WR', 'TE'], S.pos, 'Position')}</div>
    <div class="grid2">${tbl(up, `Better in ${esc(B.find(x => x[0] === S.b)[1].toLowerCase().replace('°f', '°F'))}`)}${tbl(down, `Worse in ${esc(B.find(x => x[0] === S.b)[1].toLowerCase().replace('°f', '°F'))}`)}</div>
    <p class="note">Players with at least ${min} games in these conditions and 16 overall. Every game since 1999, playoffs included. Rain and snow are from game-day weather reports (2001 on); temperature and wind are at kickoff and count only outdoors. Small samples swing a lot, so treat them as a nudge, not a rule.</p>
  </div></section>`;
}

document.addEventListener('click', e => {
  if (location.hash !== '#weather') return;
  const a = e.target.closest('[data-wxb]'), b = e.target.closest('[data-wxpos]');
  if (a) { S.b = a.dataset.wxb; F.route(true); }
  if (b) { S.pos = b.dataset.wxpos; F.route(true); }
});
document.addEventListener('change', e => { const w = e.target.closest('[data-wxwk]'); if (w && location.hash === '#weather') { S.wk = +w.value; F.route(true); } });
(F.slots.player ||= []).push(p => {
  if (!W) { load().then(() => { if (location.hash === '#p-' + p.id) F.route(true); }); return ''; }
  return playerCard(p);
});
F.pages.push({ id: 'weather', match: h => h === 'weather', nav: 'fantasy', need: () => W ? null : load(), view });
F.search.push(q => /weather|dome|turf|grass|snow|rain|wind|cold/.test(q) ? [{ href: '#weather', l: 'Weather and venue splits', s: 'Domes, turf, cold, wind, rain and snow' }] : []);
}
