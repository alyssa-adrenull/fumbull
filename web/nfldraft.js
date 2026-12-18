/* NFL Draft countdown on the home page. The 2027 draft runs Thursday April 29 to Saturday May 1 on the National
   Mall in Washington, D.C. (announced by the NFL); round 1 has started at 8 PM ET in recent years. */
{
const F = window.Fumbull;
const DRAFT = { year: 2027, start: Date.parse('2027-04-30T00:00:00Z'), end: Date.parse('2027-05-02T04:00:00Z'), where: 'National Mall, Washington, D.C.', dates: 'April 29 to May 1' };
const left = () => {
  const ms = DRAFT.start - Date.now(); if (ms <= 0) return null;
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  return d >= 2 ? [[d, 'days'], [h, 'hours']] : [[d * 24 + h, 'hours'], [m, 'minutes']];
};
const html = () => { const l = left(); return l ? l.map(([n, u]) => `<b>${n}</b><span>${n === 1 ? u.slice(0, -1) : u}</span>`).join('') : '<b>Live</b><span>now</span>'; };
(F.slots.home ||= []).splice(1, 0, () => {
  if (Date.now() > DRAFT.end) return '';
  const live = !left();
  return `<a class="card cd" href="${F.draftHref || '#draft'}"><div><b class="cd-k">${live ? 'Happening now' : 'Countdown'}</b><span class="cd-t">${DRAFT.year} NFL Draft</span><span class="mute small">${DRAFT.dates} · ${DRAFT.where}${live ? '' : ' · Round 1 at 8 PM ET'}</span></div>
    <div class="cd-n" data-cd aria-live="off">${html()}</div></a>`;
});
setInterval(() => { const el = document.querySelector('[data-cd]'); if (el && !document.hidden) el.innerHTML = html(); }, 30000);
}
