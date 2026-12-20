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
const load = m => loading[m] ||= F.getJSON(`birthdays/${m}.json`).then(j => { M[m] = j || {}; if (home()) F.reroute(); });
const home = () => !location.hash || location.hash === '#home';
if (home()) F.homeWait.push(load(mm(day())));

(F.slots.home ||= []).push(() => {
  const d = day(), m = mm(d);
  if (!M[m]) { load(m); return ''; }
  const list = M[m][md(d)] || [];
  if (!list.length && !shift) return '';
  const now = list.filter(r => r[5]), old = list.filter(r => !r[5]), z = F.zodiac(`2000-${md(d)}`);
  // age they turn on this date (this year's date, even when stepping back or ahead)
  const turns = r => d.getFullYear() - +r[4].slice(0, 4);
  const row = r => `<li><a href="#${r[5] ? 'p' : 'c'}-${esc(r[0])}">${esc(r[1])}</a> <span class="mute small">${esc(r[2])}${r[3] ? ', ' + esc(r[3]) : ''}</span>
    <span class="fr small">${r[5] ? `turns <b>${turns(r)}</b>` : `born ${esc(r[4].slice(0, 4))}`}${bdayBtn(r, d)}</span></li>`;
  return `<div class="card bdays" data-bday><div class="otd-h"><h2>Birthdays ${shift ? 'on' : 'today'}</h2>
      <span class="otd-nav"><button class="btn sm" data-bday-step="-1" aria-label="Day before">‹</button><b>${esc(label(d))}</b><button class="btn sm" data-bday-step="1" aria-label="Day after">›</button></span></div>
    <p class="mute small bd-sign"><span aria-hidden="true">${z.sym}</span> ${z.name} season</p>
    <div class="bd-cols">${now.length ? `<div><h3 class="bd-h">Current players</h3><ul class="bd-list">${now.map(row).join('')}</ul></div>` : ''}
    ${old.length ? `<div><h3 class="bd-h">Former players</h3><ul class="bd-list">${old.map(row).join('')}</ul></div>` : ''}</div>
    ${list.length ? '' : '<p class="mute">No players with stats since 1999 were born on this date.</p>'}
  </div>`;
});

/* Happy birthday share card. r is a birthdays row: [id, name, pos, team, born, current, first season, last season];
   on is the date the card celebrates (today on player pages, the card's day on the home card). */
const bdayBtn = (r, on = new Date(), big = false) => big
  ? `<button class="btn" data-bday-card="${esc(JSON.stringify(r))}" data-bday-on="${on.getFullYear()}-${esc(md(on))}"><span class="bi" aria-hidden="true">🎂</span>Birthday card</button>`
  : ` <button class="link bd-share" data-bday-card="${esc(JSON.stringify(r))}" data-bday-on="${on.getFullYear()}-${esc(md(on))}" aria-label="Happy birthday share card for ${esc(r[1])}" title="Happy birthday share card"><span aria-hidden="true">🎂</span></button>`;
// hash of the player id, so each player's confetti falls the same way every time
const seed = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) % 10000) / 10000; };
function bdayShare(r, onIso) {
  const K = F.cardKit, SC = K.SC, [id, name, pos, team, born, cur, , last] = r;
  const on = new Date(`${onIso}T12:00:00`);
  const turns = on.getFullYear() - +born.slice(0, 4), z = F.zodiac(born);
  const day = on.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const teamName = F.D?.T?.[team]?.name || team;
  const tiles = cur ? [[String(turns), 'Turns today'], [`${z.sym} ${z.name}`, 'Zodiac sign'], [F.bornDate(born), 'Born']]
    : [[F.bornDate(born), 'Born'], [`${z.sym} ${z.name}`, 'Zodiac sign'], [String(last), 'Last NFL season']];
  return {
    file: `fumbull-happy-birthday-${name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`,
    title: `Happy birthday, ${name}!`,
    draw(ctx, logo) {
      K.frame(ctx, logo, `Happy birthday · ${day}`);
      // confetti
      const rnd = seed(id), cols = [SC.amber, SC.teal2, SC.cream, SC.amberT];
      for (let i = 0; i < 70; i++) {
        const x = 40 + rnd() * 1120, yy = 125 + rnd() * 440, right = x > 760;
        ctx.save(); ctx.globalAlpha = right ? 0.9 : 0.22; ctx.translate(x, yy); ctx.rotate(rnd() * Math.PI);
        ctx.fillStyle = cols[i % 4];
        if (i % 3) ctx.fillRect(-7, -3, 14, 6); else { ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); }
        ctx.restore();
      }
      ctx.font = `800 44px ${K.RUB}`; ctx.fillStyle = SC.amber; ctx.fillText('Happy birthday', 60, 196);
      const sz = K.fit(ctx, name, 800, 92, K.RUB, 1080, 44); ctx.fillStyle = SC.cream; ctx.fillText(name, 60, 196 + sz + 4);
      const sub = `${pos}${teamName ? ' · ' + (cur ? teamName : `Last team: ${teamName}`) : ''}`;
      ctx.font = `500 26px ${K.INT}`; ctx.fillStyle = SC.mute; ctx.fillText(sub, 60, 196 + sz + 48);
      const gap = 20, tw = (1080 - gap * 2) / 3, ty = 400;
      tiles.forEach(([v, l], i) => {
        const x = 60 + i * (tw + gap);
        ctx.fillStyle = SC.card; ctx.beginPath(); ctx.roundRect(x, ty, tw, 124, 18); ctx.fill();
        K.fit(ctx, v, 800, 52, K.RUB, tw - 48, 20); ctx.fillStyle = i === 0 && cur ? SC.amber : SC.cream; ctx.fillText(v, x + 24, ty + 70);
        K.fit(ctx, l, 600, 22, K.INT, tw - 48, 14); ctx.fillStyle = SC.mute; ctx.fillText(l, x + 24, ty + 104);
      });
    }
  };
}
// Player pages: a Birthday card button on the player's birthday.
(F.slots.playerActs ||= []).push(p => p.born && F.isBday(p.born) ? bdayBtn([p.id, p.name, p.pos, p.team, p.born, 1, null, F.D?.meta.season], new Date(), true) : '');
F.bdayBtn = bdayBtn;

document.addEventListener('click', e => {
  const c = e.target.closest('[data-bday-card]');
  if (c) { try { F.share(bdayShare(JSON.parse(c.dataset.bdayCard), c.dataset.bdayOn)); } catch (err) { console.error(err); } return; }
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
