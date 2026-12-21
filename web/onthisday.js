/* "On this day" home card: the best games and performances played on today's date since 1999, from
   data/onthisday.json (scripts/build_onthisday.py). The arrows step to the day before or after. Hidden on dates
   with no NFL games (most of the offseason). */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let O = null, loading = null, shift = 0;
const load = () => loading ||= F.getJSON('onthisday.json').then(j => { O = j || {}; if (!location.hash || location.hash === '#home') F.reroute(); });
if (!location.hash || location.hash === '#home') F.homeWait.push(load());
const day = () => { const d = new Date(); d.setDate(d.getDate() + shift); return d; };
const md = d => F.dtf('en-CA', { timeZone: 'America/New_York' }).format(d).slice(5);
const label = d => F.dtf('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' }).format(d);
const ago = y => { const n = new Date().getFullYear() - y; return n === 1 ? '1 year ago' : `${n} years ago`; };

(F.slots.home ||= []).push(() => {
  if (!O) { load(); return ''; }
  const d = day(), items = O[md(d)] || [];
  if (!items.length && !shift) return '';
  const [top, ...rest] = items;
  const ico = i => i.k === 'game' ? '🏈' : '⭐';
  return `<div class="card otd" data-otd><div class="otd-h"><h2 data-jnh>On this day</h2>
      <span class="otd-nav"><button class="btn sm" data-otd-step="-1" aria-label="Day before">‹</button><b>${esc(label(d))}</b><button class="btn sm" data-otd-step="1" aria-label="Day after">›</button></span></div>
    ${top ? `<a class="otd-top" href="#${esc(top.h)}"><span class="otd-y">${top.y} · ${ago(top.y)}</span><b>${esc(top.t)}</b><span class="mute">${esc(top.s)}</span></a>
    ${rest.length ? `<ul class="otd-list">${rest.map(i => `<li><span aria-hidden="true">${ico(i)}</span><div><a href="#${esc(i.h)}"><b>${i.y}</b> ${esc(i.t)}</a> <span class="mute small">${esc(i.s)}</span></div></li>`).join('')}</ul>` : ''}`
      : '<p class="mute">No NFL games were played on this date since 1999.</p>'}
  </div>`;
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-otd-step]'); if (!b) return;
  shift += +b.dataset.otdStep;
  // Skip dates with no games, up to a week at a time.
  for (let i = 0; i < 7 && O && !(O[md(day())] || []).length && shift; i++) shift += +b.dataset.otdStep;
  F.route(true);
  document.querySelector('[data-otd] [data-otd-step="' + b.dataset.otdStep + '"]')?.focus();
});
F.search.push(q => /on this day|this date|history today/.test(q) ? [{ href: '#home', l: 'On this day', s: 'Great games and records from today’s date' }] : []);
}
