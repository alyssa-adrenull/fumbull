/* Fumbull weekly recaps in the app: #recap (latest week) and #recap-14.
   Recaps are built by scripts/build_recaps.py into web/data/recaps/ (index.json and week-NN.json,
   which carries the HTML body), and pre-rendered for search at /recap/<season>-wNN/. */
{
const F = window.Fumbull;
const { esc } = F;
const once = {};
const get = n => once[n] ||= fetch('data/recaps/' + n).then(r => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); }).catch(e => { delete once[n]; throw e; });
const R = { index: null, wk: {} };
const loadIndex = () => R.index ? null : get('index.json').then(x => { R.index = x; });
const loadWeek = n => R.wk[n] ? null : get(`week-${String(n).padStart(2, '0')}.json`).then(x => { R.wk[n] = x; });
const latest = () => R.index?.weeks.at(-1)?.week;
const weekOf = h => h === 'recap' ? latest() : +h.slice(6);
const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const staticPath = n => `/recap/${R.index.season}-w${String(n).padStart(2, '0')}/`;

function recapView(h) {
  if (!R.index?.weeks.length) return F.empty('No recaps yet', 'The first recap appears the morning after week 1 ends.');
  const n = weekOf(h), r = R.wk[n];
  if (!r) return F.notFound(`There's no recap for week ${esc(String(h.slice(6)))} yet.`);
  const weeks = R.index.weeks.map(w => w.week), i = weeks.indexOf(n), [a, b] = r.dates, st = r.star;
  const fig = (v, l, s) => `<div class="fig"><b>${esc(v)}</b><span>${esc(l)}</span><small>${esc(s)}</small></div>`;
  return `<section class="hero ink"><div class="wrap">
    <p class="rc-kick">Week ${n} recap · ${day(a)}${a !== b ? ' – ' + day(b) : ''}, ${r.season}</p>
    <h1>${esc(r.headline)}</h1>
    <p>${esc(r.summary.join(' '))}</p>
    <div class="acts rc-acts"><button class="btn" data-rcshare="${n}">Share image</button><a class="btn ghost" href="${staticPath(n)}">Page link</a></div>
    <div class="figs">${fig(r.games.length, 'Games', `${(r.totalPts / r.games.length).toFixed(1)} points a game`)}${fig(r.upsets.length, 'Underdogs won', 'by the betting line')}${fig(st.pts.toFixed(1), 'Top fantasy score', `${st.name}, ${st.pos}`)}${fig(`${r.picks.su[0]}-${r.picks.su[1]}`, 'Fumbull picks', 'straight up')}</div>
  </div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls"><div class="weeks" role="group" aria-label="Recap week">${weeks.map(w => `<a href="#recap-${w}" class="${w === n ? 'on' : ''}" ${w === n ? 'aria-current="page"' : ''} title="Week ${w} recap">${w}</a>`).join('')}</div></div>
    ${r.html}
    <div class="rc-pn">${i > 0 ? `<a class="btn" href="#recap-${weeks[i - 1]}">← Week ${weeks[i - 1]}</a>` : ''}${i < weeks.length - 1 ? `<a class="btn rc-next" href="#recap-${weeks[i + 1]}">Week ${weeks[i + 1]}</a>` : ''}</div>
  </div></section>`;
}

F.pages.push({
  match: h => h === 'recap' || /^recap-\d{1,2}$/.test(h), nav: 'games',
  need: h => { const p = loadIndex(); return p ? p.then(() => loadWeek(weekOf(h))) : (latest() && loadWeek(weekOf(h))); },
  view: recapView,
});

// a pointer to the latest recap on home, and to the week's recap on Games
const banner = n => {
  const w = R.index?.weeks.find(x => x.week === n);
  return w ? `<div class="rc-banner"><span><span class="rc-wk">Week ${n} recap</span><br><b>${esc(w.headline)}</b></span><a class="btn" href="#recap-${n}">Read the recap</a></div>` : '';
};
const need = () => { if (!R.index) { loadIndex()?.then(() => F.reroute()).catch(() => {}); return false; } return true; };
if (!location.hash || location.hash === '#home') F.homeWait.push(loadIndex());
(F.slots.home ||= []).push(() => need() ? banner(latest()) : '');
(F.slots.games ||= []).push(wk => need() ? banner(wk) : '');
// header search: "recap", "week 12", "week 12 recap"
F.search.push(q => {
  if (!R.index || !/^(rec|week)/.test(q)) return [];
  const m = q.match(/\d+/), ws = R.index.weeks.slice().reverse().filter(w => !m || w.week === +m[0]);
  return ws.slice(0, 4).map(w => ({ href: '#recap-' + w.week, l: `Week ${w.week} recap`, s: w.headline }));
});
document.querySelector('#search')?.addEventListener('focus', () => { loadIndex()?.catch(() => {}); });

document.querySelector('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-rcshare]'); if (!b) return;
  const n = +b.dataset.rcshare, img = new Image();
  img.onload = () => F.share?.({ file: `fumbull-week-${n}-recap.png`, title: `Week ${n} recap on Fumbull`, draw: ctx => ctx.drawImage(img, 0, 0, 1200, 630) });
  img.onerror = () => { location.href = staticPath(n) + 'card.png'; };
  img.src = staticPath(n) + 'card.png';
});
}
