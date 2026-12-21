/* "Birthdays today" home card: current and former players born on today's date, from data/birthdays/<MM>.json
   (scripts/build_birthdays.py), with each player's age and zodiac sign. The arrows step to the day before or after.
   Ages and dates use the viewer's own calendar day. Helpers (zodiac, ageOn, bornFacts) live in app.js. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
const M = {}, loading = {};
let shift = 0;
const day = () => { const d = new Date(); d.setDate(d.getDate() + shift); return d; };
const mm = d => String(d.getMonth() + 1).padStart(2, '0'), md = d => `${mm(d)}-${String(d.getDate()).padStart(2, '0')}`;
const label = d => F.dtf('en-US', { month: 'long', day: 'numeric' }).format(d);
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
  return `<div class="card bdays" data-bday><div class="otd-h"><h2 data-jnh>Birthdays ${shift ? 'on' : 'today'}</h2>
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
  const day = label(on);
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
      K.badge(ctx, team, 1140, 142, 64, true);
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
/* Team pages: zodiac pie charts for the whole team, offense, defense, and special teams, from data/zodiac-teams.json
   (scripts/build_birthdays.py): everyone with a stat or a snap for the team this season. Slices are coloured by element:
   fire reds, earth greens, air yellows and greys, water blues. Hover a slice or a legend sign for the players. */
const SIGNS = [['♈', 'Aries', '#C9533A'], ['♉', 'Taurus', '#5E8C3A'], ['♊', 'Gemini', '#E0B83C'], ['♋', 'Cancer', '#2F6FA8'],
  ['♌', 'Leo', '#E58A3C'], ['♍', 'Virgo', '#93A63F'], ['♎', 'Libra', '#98A3B0'], ['♏', 'Scorpio', '#1E6C7B'],
  ['♐', 'Sagittarius', '#A8344A'], ['♑', 'Capricorn', '#7A6243'], ['♒', 'Aquarius', '#4FB3C8'], ['♓', 'Pisces', '#6E5BAA']];
const SIX = Object.fromEntries(SIGNS.map((s, i) => [s[1], i]));
const UNITS = [['', 'Whole team'], ['o', 'Offense'], ['d', 'Defense'], ['s', 'Special teams']];
let ZT = null, ztLoad = null;
const loadZT = () => ztLoad ||= F.getJSON('zodiac-teams.json').then(j => { ZT = j || {}; });
const who = list => list.length > 8 ? `${list.slice(0, 8).join(', ')}, and ${list.length - 8} more` : list.length > 2 ? `${list.slice(0, -1).join(', ')}, and ${list.at(-1)}` : list.join(' and ');
function pie(rows, title) {
  const by = SIGNS.map(() => []);
  for (const r of rows) by[SIX[F.zodiac(r[4]).name]].push(`${r[1]} (${r[2]})`);
  const n = rows.length, top = Math.max(...by.map(b => b.length));
  const best = SIGNS.filter((_, i) => by[i].length === top && top), used = by.filter(b => b.length).length;
  const R = 56, C = 60, pt = a => `${(C + R * Math.sin(a)).toFixed(2)} ${(C - R * Math.cos(a)).toFixed(2)}`;
  let a0 = 0;
  const slices = by.map((b, i) => {
    if (!b.length) return '';
    const tip = `${SIGNS[i][0]} ${SIGNS[i][1]}: ${b.length} of ${n} (${Math.round(b.length / n * 100)}%). ${who(b)}`;
    if (b.length === n) return `<circle cx="${C}" cy="${C}" r="${R}" fill="${SIGNS[i][2]}" data-tip="${esc(tip)}"/>`;
    const a1 = a0 + b.length / n * 2 * Math.PI, d = `M${C} ${C}L${pt(a0)}A${R} ${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}Z`;
    a0 = a1;
    return `<path d="${d}" fill="${SIGNS[i][2]}" data-tip="${esc(tip)}"/>`;
  }).join('');
  return `<figure class="zpie"><figcaption><b>${esc(title)}</b> <span class="mute small">${n} player${n === 1 ? '' : 's'}</span></figcaption>
    ${n ? `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(`${title} zodiac signs: ${by.map((b, i) => b.length ? `${SIGNS[i][1]} ${b.length}` : '').filter(Boolean).join(', ')}`)}">${slices}</svg>
    <p class="small zpie-top">${best.length === used && used > 1 ? 'No sign leads' : `Most: ${best.map(s => `<span aria-hidden="true">${s[0]}</span> ${s[1]}`).join(', ')} (${top})`}</p>` : '<p class="mute small">No players yet.</p>'}</figure>`;
}
(F.slots.team ||= []).push(tm => {
  if (!ZT) { loadZT().then(() => { if (F.onTeam(tm.id, 1)) F.route(true); }); return ''; }
  return card(ZT[tm.id] || [], F.D.T[tm.id]?.name || tm.id);
});
(F.slots.teamPast ||= []).push(p => card(p.t.z.map(r => ['', ...r]), p.name, `in ${p.y}`));
function card(rows, name, when = 'this season') {
  if (!rows.length) return '';
  const all = SIGNS.map(() => 0); for (const r of rows) all[SIX[F.zodiac(r[4]).name]]++;
  return `<div class="card"><h2>Zodiac signs</h2>
    <p class="mute small">Star signs of everyone who has played a snap or posted a stat for the ${esc(name)} ${when}, by birth date. Hover a slice for the players.</p>
    <div class="zpies">${UNITS.map(([u, l]) => pie(u ? rows.filter(r => r[3] === u) : rows, l)).join('')}</div>
    <ul class="zleg">${SIGNS.map((s, i) => `<li data-tip="${esc(`${s[1]}: ${all[i]} on the whole team`)}"><i data-s="background:${s[2]}"></i><span aria-hidden="true">${s[0]}</span> ${s[1]}</li>`).join('')}</ul>
    <p class="note">Signs use the usual Western (tropical) dates. Offense counts quarterbacks, running backs, receivers, tight ends, and linemen; defense counts linemen, linebackers, and defensive backs; special teams counts kickers, punters, and long snappers.</p></div>`;
}
F.search.push(q => /birthday|born today|zodiac|star sign|horoscope/.test(q) ? [{ href: '#home', l: 'Birthdays today', s: 'Players born on today’s date, with their zodiac signs' }] : []);
}
