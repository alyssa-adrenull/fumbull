/* "Birthdays today" home card: current and former players born on today's date, from data/birthdays/<MM>.json
   (scripts/build_birthdays.py), with each player's age and zodiac sign. The arrows step to the day before or after.
   Ages and dates use the viewer's own calendar day. Helpers (zodiac, ageOn, bornFacts) live in app.js. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const M = {}, loading = {};
let shift = 0;
const day = () => { const d = new Date(); d.setDate(d.getDate() + shift); return d; };
const mm = d => String(d.getMonth() + 1).padStart(2, '0'), md = d => `${mm(d)}-${String(d.getDate()).padStart(2, '0')}`;
const label = d => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const load = m => loading[m] ||= F.getJSON(`birthdays/${m}.json`).then(j => { M[m] = j || {}; });
const home = () => !location.hash || location.hash === '#home';

(F.slots.home ||= []).push(() => {
  const d = day(), m = mm(d);
  if (!M[m]) { load(m).then(() => { if (home()) F.route(true); }); return ''; }
  const list = M[m][md(d)] || [];
  if (!list.length && !shift) return '';
  const now = list.filter(r => r[5]), old = list.filter(r => !r[5]), z = F.zodiac(`2000-${md(d)}`);
  // age they turn on this date (this year's date, even when stepping back or ahead)
  const turns = r => d.getFullYear() - +r[4].slice(0, 4);
  const row = r => `<li><a href="#${r[5] ? 'p' : 'c'}-${esc(r[0])}">${esc(r[1])}</a> <span class="mute small">${esc(r[2])}${r[3] ? ', ' + esc(r[3]) : ''}</span>
    <span class="fr small">${r[5] ? `turns <b>${turns(r)}</b>` : `born ${esc(r[4].slice(0, 4))}`}</span></li>`;
  return `<div class="card bdays" data-bday><div class="otd-h"><h2>Birthdays ${shift ? 'on' : 'today'}</h2>
      <span class="otd-nav"><button class="btn sm" data-bday-step="-1" aria-label="Day before">‹</button><b>${esc(label(d))}</b><button class="btn sm" data-bday-step="1" aria-label="Day after">›</button></span></div>
    <p class="mute small bd-sign"><span aria-hidden="true">${z.sym}</span> ${z.name} season</p>
    <div class="bd-cols">${now.length ? `<div><h3 class="bd-h">Current players</h3><ul class="bd-list">${now.map(row).join('')}</ul></div>` : ''}
    ${old.length ? `<div><h3 class="bd-h">Former players</h3><ul class="bd-list">${old.map(row).join('')}</ul></div>` : ''}</div>
    ${list.length ? '' : '<p class="mute">No players with stats since 1999 were born on this date.</p>'}
  </div>`;
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-bday-step]'); if (!b) return;
  shift += +b.dataset.bdayStep;
  const m = mm(day());
  (M[m] ? Promise.resolve() : load(m)).then(() => {
    F.route(true);
    document.querySelector(`[data-bday] [data-bday-step="${b.dataset.bdayStep}"]`)?.focus();
  });
});
F.search.push(q => /birthday|born today|zodiac|star sign|horoscope/.test(q) ? [{ href: '#home', l: 'Birthdays today', s: 'Players born on today’s date, with their zodiac signs' }] : []);
}
