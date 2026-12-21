/* Red Zone (#redzone): every NFL game of the day on one page, updating together every 15 seconds from
   data/live.json (app.js re-draws this page whenever it changes). On top, the live field for each game with a
   team inside the opponent's 20 (F.redZone), closest to the end zone first; a switch shows the field for every
   live game instead. Below, a card for every game today (the home ticker's cards, F.tickerCard): score, clock,
   ball, timeouts, down and distance, field strip, last play, and leaders. A card flashes when its score changes
   and says what it was (touchdown, field goal, and so on) for a minute. The field and cards reuse replay.js
   (F.liveCard) and ticker.js. Fields always span the full width, one per row (Aly's call); nothing here asks any server for more than the rest of the site already does. */
{
const F = window.Fumbull, { esc } = F;
const S = { show: F.store.get('rzshow', 'rz') }; // 'rz': fields for red zone trips only, 'all': every live game
const seen = {}; // gid -> { a, h, at, what }: the score last drawn, and the last change
const SCORE = { 1: 'Extra point', 2: 'Safety or 2-point try', 3: 'Field goal', 6: 'Touchdown', 7: 'Touchdown', 8: 'Touchdown' };
const ytg = L => (L.drive || L.sit)?.ytg ?? 99;

// Remember each game's score; when it moves, note who scored and what it probably was (by the points added).
// Shared with the college Red Zone (cfb.js, keys 'cfb-<id>') as F.rzTrack(key, away, home).
function rzTrack(key, as, hs) {
  if (as == null || hs == null) return null;
  const s = seen[key];
  if (!s) { seen[key] = { a: as, h: hs, at: 0 }; return null; }
  if (s.a !== as || s.h !== hs) {
    const da = as - s.a, dh = hs - s.h, d = Math.max(da, dh);
    Object.assign(s, { a: as, h: hs, at: Date.now(), who: dh > da ? 'h' : 'a', what: d > 0 ? SCORE[d] || 'Score' : 'Score change' });
  }
  return Date.now() - s.at < 60000 ? s : null;
}
F.rzTrack = rzTrack;
const track = (gid, L) => rzTrack(gid, L?.as, L?.hs);
function card(x) {
  const html = F.tickerCard(x).replace('<a class="tk-g', `<a data-jnsub="${esc(x.g.awayT)} at ${esc(x.g.homeT)}" class="tk-g`), s = track(x.g.gid, x.L);
  if (!s) return html;
  const fresh = Date.now() - s.at < 20000, team = s.who === 'h' ? x.g.homeT : x.g.awayT;
  return html.replace('class="tk-g', `class="tk-g rz-sc${fresh ? ' rz-new' : ''}`)
    .replace('<div class="tk-st">', `<div class="rz-what"><span class="pill good">${esc(team)} ${esc(s.what.toLowerCase())}</span></div><div class="tk-st">`);
}
const field = x => F.liveCard?.(x.g.gid, x.L, x.g.awayT, x.g.homeT, { head: `<h2><a href="${F.gHash(x.g.gid)}">${esc(x.g.awayT)} at ${esc(x.g.homeT)}</a></h2>` }) || '';

function view() {
  const all = F.todayGames(), live = all.filter(x => x.L?.st === 'in_progress');
  const rz = live.filter(x => F.redZone(x.L)).sort((a, b) => ytg(a.L) - ytg(b.L));
  const fin = all.filter(x => x.L?.st === 'final').length;
  const shown = S.show === 'all' ? [...rz, ...live.filter(x => !rz.includes(x))] : rz;
  const fields = shown.map(field).filter(Boolean);
  const cardsLive = S.show === 'rz' && live.length; // Aly: with "Red zone only", the cards are just the games on now
  // nothing today: the next game day's games, with kickoff times in the visitor's time zone
  let later = '';
  if (!all.length) {
    const up = F.allGames().filter(g => g.res == null && g.date > F.etDay()).sort((a, b) => (a.ko || a.date).localeCompare(b.ko || b.date));
    const day = up[0]?.date, next = up.filter(g => g.date === day);
    later = next.length ? `<h2>Next up, ${esc(F.dateTxt(day))}</h2><div class="games">${next.map(g => F.gameCard(g)).join('')}</div>` : F.empty('No more games this season', 'The Red Zone comes back with the next kickoff.');
  }
  const fieldsBox = !live.length ? '' : fields.length
    ? `<div class="rzf-grid">${fields.join('')}</div>`
    : `<div class="card rzf-none"><h2>In the red zone</h2><p><b>Nobody is in the red zone right now.</b> The field for a game shows up here the moment a team with the ball gets inside the opponent’s 20.</p></div>`;
  return `<section class="hero ink" data-jnall><div class="wrap"><a class="crumb" href="#games">← Games</a><h1>Red Zone</h1>
    <p>Every game today on one screen, updating every 15 seconds. When a team gets inside the opponent’s 20, its field pops up at the top.</p>
    <p><a class="btn sm ghost" href="#college-redzone">College Red Zone</a></p>
    ${all.length ? `<div class="figs"><div class="fig"><b>${live.length}</b><span>Live now</span></div><div class="fig"><b class="${rz.length ? 'rz-tag' : ''}">${rz.length}</b><span>In the red zone</span></div><div class="fig"><b>${fin}</b><span>Final</span></div><div class="fig"><b>${all.length - live.length - fin}</b><span>Still to come</span></div></div>` : ''}
  </div></section>
  <section class="sec"><div class="wrap">
    ${live.length ? `<div class="controls">${F.seg('rzshow', [['rz', 'Red zone only'], ['all', 'Every live game']], S.show, 'Fields')}</div>` : ''}
    <div>${fieldsBox}
    ${all.length ? `<div class="card rz-list"><h2 class="rz-h">${cardsLive ? 'Live now' : live.length ? 'All of today’s games' : 'Today’s games'}</h2><div class="rz-cards" aria-live="off">${(cardsLive ? live : all).map(card).join('')}</div>
      <p class="note">Scores and stats from BALLDONTLIE. Who has the ball, down and distance, the red zone, timeouts, and the last play from ESPN’s public scoreboard, read by Fumbull’s server. Tap a game for its full live page.</p></div>` : later}</div>
  </div></section>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-rzshow]'); if (!b) return;
  S.show = b.dataset.rzshow; F.store.set('rzshow', S.show); F.route(true);
});
F.pages.push({ id: 'redzone', match: h => h === 'redzone', nav: 'games', need: () => F.PR ? null : F.prLoad(), view });
F.search.push(q => /red ?zone|live|scores? now|every game/.test(q) ? [{ href: '#redzone', l: 'Red Zone', s: 'Every live game at once, with the field for any team inside the 20' }] : []);
}
