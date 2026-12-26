/* "On this day" home card: the best games and performances played on today's date in past seasons. The arrows step
   to the day before or after. Hidden on dates with no games (most of the offseason). The NFL home page reads
   data/onthisday.json (since 1999, scripts/build_onthisday.py), and College home reads data/cfb/onthisday.json
   (since 1978, scripts/build_cfb_onthisday.py). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const feed = (key, file, home, none) => ({ key, file, home, none, O: null, busy: null, shift: 0 }); // one card per side
const NFL = feed('nfl', 'onthisday.json', ['', '#home'], 'No NFL games were played on this date since 1999.');
const CFB = feed('cfb', 'cfb/onthisday.json', ['#college'], 'No FBS games were played on this date since 1978.');
const load = S => S.busy ||= F.getJSON(S.file).then(j => { S.O = j || {}; if (S.home.includes(location.hash)) F.reroute(); });
if (NFL.home.includes(location.hash)) F.homeWait.push(load(NFL));
const day = S => { const d = new Date(); d.setDate(d.getDate() + S.shift); return d; };
const md = d => F.dtf('en-CA', { timeZone: 'America/New_York' }).format(d).slice(5);
const label = d => F.dtf('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' }).format(d);
const ago = y => { const n = new Date().getFullYear() - y; return n === 1 ? '1 year ago' : `${n} years ago`; };

const ICO = { game: '🏈', title: '🏆', perf: '⭐' };
const card = S => {
  if (!S.O) { load(S); return ''; }
  const d = day(S), items = S.O[md(d)] || [];
  if (!items.length && !S.shift) return '';
  const [top, ...rest] = items;
  return `<div class="card otd" data-otd="${S.key}"><div class="otd-h"><h2 data-jnh>On this day</h2>
      <span class="otd-nav"><button class="btn sm" data-otd-step="-1" aria-label="Day before">‹</button><b>${esc(label(d))}</b><button class="btn sm" data-otd-step="1" aria-label="Day after">›</button></span></div>
    ${top ? `<a class="otd-top" href="#${esc(top.h)}"><span class="otd-y">${top.y} · ${ago(top.y)}</span><b>${esc(top.t)}</b><span class="mute">${esc(top.s)}</span></a>
    ${rest.length ? `<ul class="otd-list">${rest.map(i => `<li><span aria-hidden="true">${ICO[i.k]}</span><div><a href="#${esc(i.h)}"><b>${i.y}</b> ${esc(i.t)}</a> <span class="mute small">${esc(i.s)}</span></div></li>`).join('')}</ul>` : ''}`
      : `<p class="mute">${S.none}</p>`}
  </div>`;
};
(F.slots.home ||= []).push(() => card(NFL));
(F.slots.collegeFun ||= []).push(() => card(CFB));
document.addEventListener('click', e => {
  const b = e.target.closest('[data-otd-step]'); if (!b) return;
  const S = b.closest('[data-otd]').dataset.otd === 'cfb' ? CFB : NFL;
  S.shift += +b.dataset.otdStep;
  // Skip dates with no games, up to a week at a time.
  for (let i = 0; i < 7 && S.O && !(S.O[md(day(S))] || []).length && S.shift; i++) S.shift += +b.dataset.otdStep;
  F.route(true);
  document.querySelector(`[data-otd] [data-otd-step="${b.dataset.otdStep}"]`)?.focus();
});
F.search.push(q => /on this day|this date|history today/.test(q) ? [{ href: '#home', l: 'On this day', s: 'Great games and records from today’s date' }, { href: '#college', l: 'On this day in college football', s: 'Great college games from today’s date since 1978' }] : []);
}
