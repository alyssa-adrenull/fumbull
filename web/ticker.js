/* Live game ticker on the home page: every game today (and any still running from last night) with the
   score, quarter, clock, and (before kickoff) TV channel. With play by play in data/live.json (BALLDONTLIE GOAT plan, or else
   ESPN's public scoreboard) it also shows who has the ball, timeouts left, a field-position strip, down and distance, and the latest play, and a red border when a team is
   inside the opponent's 20 (F.redZone, which also works from ESPN's red zone flag); and the leading
   passer, rusher, and receiver from the live box score (ALL-STAR plan). Collapsible; the open or closed
   choice is saved in this browser (fumbull.ticker). Re-renders with the home page whenever live.json changes. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const today = () => F.etDay();
const open = () => F.store.get('ticker', true) !== false;
const z = (s, k) => s?.[k] || 0;
const last = n => (n || '').split(' ').slice(1).join(' ') || n;

function games() {
  const L = F.LIVE, d = today();
  return F.allGames().filter(g => (g.date === d && g.res == null) || L[g.gid]?.st === 'in_progress')
    .map(g => ({ g, L: L[g.gid] }))
    .sort((a, b) => (b.L?.st === 'in_progress') - (a.L?.st === 'in_progress') || !!F.redZone(b.L) - !!F.redZone(a.L) || a.g.date.localeCompare(b.g.date));
}
function leaders(L) {
  const b = L?.box || []; if (!b.length) return '';
  const top = k => b.filter(r => z(r.s, k)).sort((x, y) => z(y.s, k) - z(x.s, k))[0];
  const p = top('pyd'), r = top('ryd'), c = top('reyd');
  return `<ul class="tk-lead">${[p && `${esc(last(p.n))} ${z(p.s, 'cmp')}/${z(p.s, 'att')}, ${z(p.s, 'pyd')} yds${z(p.s, 'ptd') ? `, ${z(p.s, 'ptd')} TD` : ''}`,
    r && `${esc(last(r.n))} ${z(r.s, 'car')} car, ${z(r.s, 'ryd')} yds${z(r.s, 'rtd') ? `, ${z(r.s, 'rtd')} TD` : ''}`,
    c && `${esc(last(c.n))} ${z(c.s, 'rec')} rec, ${z(c.s, 'reyd')} yds${z(c.s, 'retd') ? `, ${z(c.s, 'retd')} TD` : ''}`].filter(Boolean).map(x => `<li>${x}</li>`).join('')}</ul>`;
}
// The ball's spot on a strip from the away end zone (left) to the home end zone (right).
function field(g, d) {
  if (d?.ytg == null || !d.pos) return '';
  const toHome = d.pos === g.awayT, x = toHome ? 100 - d.ytg : d.ytg; // distance from the away goal line
  return `<div class="tk-field" role="img" aria-label="${esc(d.pos)} ball${d.spot ? ' at ' + esc(d.spot) : ''}"><span class="tk-ez">${esc(g.awayT)}</span><div class="tk-turf"><i data-s="left:${Math.max(0, Math.min(100, x))}%" class="${toHome ? 'r' : 'l'}"></i></div><span class="tk-ez">${esc(g.homeT)}</span></div>`;
}
function card({ g, L }) {
  // d: BALLDONTLIE play by play (GOAT plan), else ESPN's scoreboard situation (ball, down and distance, timeouts, latest play)
  const live = L?.st === 'in_progress', fin = L?.st === 'final', d = L?.drive || L?.sit, rz = F.redZone(L);
  const to = i => live && d?.to ? `<span class="tk-to" title="${d.to[i]} timeout${d.to[i] === 1 ? '' : 's'} left" aria-label="${d.to[i]} timeouts left">${F.pips(d.to[i])}</span>` : '';
  const side = (t, s, i) => `<div class="tk-row"><b>${F.tmb(t, 1)}</b>${d?.pos === t && live ? '<span class="tk-ball" title="Has the ball">🏈</span>' : ''}${to(i)}<span class="tk-sc">${s ?? ''}</span></div>`;
  const status = live ? `<span class="live">● ${esc(F.liveTxt(L))}</span>${rz ? ` <span class="rz-tag">${esc(rz)} in the red zone</span>` : ''}` : fin ? 'Final' : L?.status ? esc(L.status) : `Today${g.spread != null ? ` · ${esc(F.lineTxt(g))}` : ''}`;
  const tv = !fin && !live && L?.tv ? ` · ${esc(L.tv)}` : ''; // live cards are full enough
  const wx = !fin && L?.wx ? ' · ' + F.wxTxt(L.wx) : ''; // outdoor games only (server leaves it out for domes)
  const plays = d?.plays?.length ? `<ol class="tk-plays">${d.plays.slice(0, L.box?.length ? 1 : 3).map(p => `<li${p.sc ? ' class="sc"' : ''}><span class="mute">${p.q ? `Q${p.q}` : ''} ${esc(p.c || '')}</span> ${esc(p.t)}</li>`).join('')}</ol>` : '';
  return `<a class="tk-g${live ? ' on' : ''}${rz ? ' rz' : ''}" href="${F.gHash(g.gid)}">
    <div class="tk-st">${status}${tv}${wx}</div>${side(g.awayT, L?.as, 0)}${side(g.homeT, L?.hs, 1)}
    ${live && d ? `<div class="tk-dd">${esc(d.dd || '')}${d.spot && !(d.dd || '').includes(d.spot) ? ` · ball on ${esc(d.spot)}` : ''}</div>${field(g, d)}${plays}` : ''}${live || fin ? leaders(L) : ''}
  </a>`;
}
F.tickerCard = card; F.todayGames = games; // the Red Zone page (redzone.js) shows the same cards
F.slots.home ||= [];
F.slots.home.unshift(() => {
  const gs = games(); if (!gs.length) return '';
  const n = gs.filter(x => x.L?.st === 'in_progress').length;
  return `<details class="card tk" data-ticker ${open() ? 'open' : ''}><summary><b data-jnh>${n ? `<span class="live" aria-hidden="true">●</span> Live now` : 'Today’s games'}</b><span class="mute small">${n ? `${n} game${n > 1 ? 's' : ''} in progress` : `${gs.length} game${gs.length > 1 ? 's' : ''}`}</span></summary>
    <div class="tk-rail">${gs.map(card).join('')}</div>
    ${n ? '<p class="note">Updates every 15 seconds. Tap a game for the full box score' + (!F.sources ? '.' : ', or <a href="#redzone">open the Red Zone</a> to watch every game and the field for any team inside the 20.') + '</p>' : ''}</details>`;
});
document.addEventListener('toggle', e => { if (e.target.matches?.('[data-ticker]')) F.store.set('ticker', e.target.open); }, true);
}
