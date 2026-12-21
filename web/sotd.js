/* Stat of the day, a home page card: one standout number from this season (a hot streak, a runaway league
   lead, an odd efficiency number, a team streak, or a close-game record), a new one each day, with arrows to see
   the others and a share card. Different from "On this day", which looks back at past seasons. Data:
   data/sotd.json from scripts/build_sotd.py (daily refresh). */
{
const F = window.Fumbull, { esc } = F;
let D = null, busy = null, shift = 0;
const load = () => busy ||= F.getJSON('sotd.json').then(d => { D = d || { facts: [] }; if (!location.hash || location.hash === '#home') F.reroute(); });
if (!location.hash || location.hash === '#home') F.homeWait.push(load());
// Days since 1970 in US Eastern time, so the stat changes at midnight ET like the rest of the site.
const dayNo = () => { const [y, m, d] = F.etDay().split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 864e5); };
const ix = () => { const n = D.facts.length; return (((dayNo() + shift) % n) + n) % n; };
const cur = () => D.facts[ix()];

(F.slots.home ||= []).push(() => {
  if (!D) { load(); return ''; }
  if (!D.facts.length) return '';
  const f = cur();
  return `<div class="card sotd" data-sotd><div class="otd-h"><h2 data-jnh>Stat of the day</h2>
    <span class="otd-nav"><button class="btn sm" data-sotd-step="-1" aria-label="Previous stat">‹</button><b>${shift ? `${ix() + 1} of ${D.facts.length}` : 'Today'}</b><button class="btn sm" data-sotd-step="1" aria-label="Next stat">›</button></span></div>
    <a class="sotd-main" href="#${esc(f.h)}"><span class="sotd-big">${esc(String(f.big))}</span> <span class="sotd-unit">${esc(f.unit)}</span></a>
    <p class="sotd-t"><b>${esc(f.t)}</b></p><p class="mute small">${esc(f.s)}</p>
    <div class="acts"><a class="btn sm" href="#${esc(f.h)}">${esc(f.name)}</a><button class="btn sm" data-sotd-share>Share card</button></div></div>`;
});

function shareData(f) {
  const K = F.cardKit, SC = K.SC;
  return {
    file: `fumbull-stat-of-the-day.png`, title: `Stat of the day: ${f.t}`,
    draw(ctx, logo) {
      K.frame(ctx, logo, `Stat of the day · ${D.season} season`);
      K.badge(ctx, f.h.startsWith('t-') ? f.h.slice(2) : F.D.P[f.h.slice(2)]?.team, 1140, 146, 64, true);
      const big = String(f.big);
      K.fit(ctx, big, 800, 150, K.RUB, 700, 60); ctx.fillStyle = SC.amber; ctx.fillText(big, 60, 300);
      const w = ctx.measureText(big).width;
      K.fit(ctx, f.unit, 700, 34, K.INT, 1080 - w - 30, 18); ctx.fillStyle = SC.cream; ctx.fillText(f.unit, 60 + w + 24, 300);
      // headline, wrapped onto up to three lines
      ctx.font = `700 34px ${K.INT}`; ctx.fillStyle = SC.cream;
      const words = f.t.split(' '), lines = []; let ln = '';
      for (const wd of words) { const t = ln ? ln + ' ' + wd : wd; if (ctx.measureText(t).width > 1080 && ln) { lines.push(ln); ln = wd; } else ln = t; }
      lines.push(ln); lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, 60, 370 + i * 44));
      ctx.font = `500 24px ${K.INT}`; ctx.fillStyle = SC.mute; K.fit(ctx, f.s, 500, 24, K.INT, 1080, 14); ctx.fillText(f.s, 60, 380 + Math.min(3, lines.length) * 44 + 8);
    }
  };
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sotd-step],[data-sotd-share]'); if (!b || !D) return;
  if (b.dataset.sotdShare !== undefined) { F.share(shareData(cur())); return; }
  shift += +b.dataset.sotdStep;
  F.route(true);
  document.querySelector(`[data-sotd] [data-sotd-step="${b.dataset.sotdStep}"]`)?.focus();
});
F.search.push(q => /stat of the day|daily stat|streak/.test(q) ? [{ href: '#home', l: 'Stat of the day', s: 'One standout number from this season, every day' }] : []);
}
