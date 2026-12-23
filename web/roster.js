/* Roster card on team season pages (#ts-<team>-<year>, this season's and every one since 1999): everyone who was on the
   team that season by position, with number, age, size, experience, college, games, and what became of him.
   app.js (teamView) and teamseason.js draw it through F.slots.teamRoster.
   Data: data/rosters/<year>.json from scripts/build_rosters.py, where the row format and what each era's rosters hold are explained. */
{
const F = window.Fumbull, { esc } = F;
const Y = {}, busy = {};
const load = y => busy[y] ||= F.getJSON(`rosters/${y}.json`).then(d => { Y[y] = d; });
const COLS = ['id', 'name', 'num', 'pos', 'age', 'ht', 'wt', 'exp', 'college', 'g', 'st', 'from', 'to', 'page', 'off'];
const GROUPS = [['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR', 'Wide receivers'], ['TE', 'Tight ends'], ['OL', 'Offensive line'], ['DL', 'Defensive line'], ['LB', 'Linebackers'], ['DB', 'Defensive backs'], ['ST', 'Kickers, punters, and long snappers']];
const LEFT = 7, STATUS = { 1: 'Injured reserve', 2: 'PUP list', 3: 'Non-football injury list', 4: 'Suspended', 5: 'Reserve list', 6: 'Practice squad' };
const who = p => !p.page ? F.nm(p.name) : `<a href="#${F.D?.P?.[p.id] || F.SX?.byId?.[p.id] ? 'p' : 'c'}-${esc(p.id)}">${F.nm(p.name)}</a>`;
const dash = v => v == null || v === '' ? '–' : v;
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// "Joined week 6, left after week 9", "Injured reserve", or how a player who was there throughout is described.
// Before 2017 the weekly rosters leave out suspensions (Tom Brady, 2016) and practice squads, so a player who shows up late
// or drops off didn't always join or leave the team: those seasons only say the weeks ("Weeks 6 to 9").
function status(p, d) {
  const po = w => w > d.week, out = [];
  if (d.season < 2017 && d.week && (p.from || p.st === LEFT)) {
    const left = p.st === LEFT && p.to;
    out.push(po(p.from) ? 'Playoffs only' : left && !po(p.to) ? p.from === p.to || (!p.from && p.to === 1) ? `Week ${p.to} only` : p.from ? `Weeks ${p.from} to ${p.to}` : `Through week ${p.to}` : p.from ? `From week ${p.from}` : 'Until the playoffs');
    if (STATUS[p.st]) out.push(STATUS[p.st]);
    return out.map((s, i) => i ? s.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()) : s).join(', ');
  }
  if (p.from) out.push(po(p.from) ? 'Joined for the playoffs' : `Joined week ${p.from}`);
  if (STATUS[p.st]) out.push(STATUS[p.st] + (p.to && p.to < d.week ? ` after week ${p.to}` : ''));
  else if (p.st === LEFT) out.push(!p.to ? 'Left during the season' : po(p.to) ? 'Left during the playoffs' : p.to === d.week ? 'Left after the regular season' : `Left after week ${p.to}`);
  if (!out.length) return `<span class="mute">${d.done ? d.week ? 'All season' : 'On the team' : 'Active'}</span>`;
  return out.map((s, i) => i ? s.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()) : s).join(', ');
}
// Each position folds from its heading row. What a visitor folds or opens is remembered in this browser for every team and
// season (fumbull.rosfold), with the practice squad table on its own ("x-QB"). On phones only the quarterbacks start open.
const PHONE = matchMedia('(max-width:700px)');
const isShut = k => F.store.get('rosfold', {})[k] ?? (PHONE.matches && !k.endsWith('QB'));
document.addEventListener('click', e => {
  const row = e.target.closest?.('.rs-g'); if (!row) return;
  const body = row.parentElement, shut = body.classList.toggle('shut');
  row.querySelector('button').setAttribute('aria-expanded', String(!shut));
  F.store.set('rosfold', { ...F.store.get('rosfold', {}), [body.dataset.rs]: shut });
  dispatchEvent(new Event('resize')); // the pinned table header measures again
});
function table(ps, d, id, pre = '') {
  const grp = p => F.numKit.GRP[p.pos] || (GROUPS.some(([g]) => g === p.pos) ? p.pos : 'ST');
  const row = p => `<tr><td>${p.num == null ? '–' : `<a href="#number-${p.num}?team=${esc(id)}">${p.num}</a>`}</td><td class="l stk">${who(p)}</td><td>${esc(p.pos)}</td><td>${dash(p.age)}</td><td>${p.ht ? `${Math.floor(p.ht / 12)}'${p.ht % 12}"` : '–'}</td><td>${dash(p.wt)}</td><td>${p.exp === 0 ? 'Rookie' : dash(p.exp)}</td><td class="l">${esc(dash(p.college))}</td><td>${dash(p.g)}</td><td class="l">${status(p, d)}</td></tr>`;
  return `<table class="rs-t nocut"><thead><tr><th>No.</th><th class="l stk">Player</th><th>Pos</th><th>Age</th><th>Height</th><th>Weight</th><th>Exp</th><th class="l">College</th><th>Games</th><th class="l">Status</th></tr></thead>${GROUPS.map(([g, l]) => {
    const mine = ps.filter(p => grp(p) === g).sort((a, b) => (a.st === LEFT) - (b.st === LEFT)); // the file is already most games first
    const k = pre + g, shut = isShut(k);
    return mine.length ? `<tbody data-rs="${k}"${shut ? ' class="shut"' : ''}><tr class="rs-g"><th class="l" colspan="10" scope="rowgroup"><button type="button" aria-expanded="${!shut}">${l} (${mine.length})</button></th></tr>${mine.map(row).join('')}</tbody>` : ''; }).join('')}</table>`;
}
function card(id, y) {
  const d = Y[y], rows = d?.t[id]; if (!rows?.length) return '';
  const all = rows.map(r => F.named(COLS, r)), main = all.filter(p => !p.off), extra = all.filter(p => p.off);
  const aged = main.filter(p => p.age != null), rookies = main.filter(p => p.exp === 0).length, here = main.filter(p => p.st === 0).length;
  const games = y >= 2013 ? 'Games are regular-season games with at least one snap for this team.' : y >= 2002 ? 'Games are regular-season games the player dressed for with this team; snap counts start in 2013.' : 'Games are regular-season games with a stat for this team, so most offensive linemen have none listed.';
  const gaps = y < 2002 ? ' Weekly rosters start in 2002, so there are no dates for who joined and left.' : y < 2016 ? ' Weeks are the ones on the active roster, so suspensions don\'t count. Players who spent the whole season on injured reserve or the practice squad aren\'t listed before 2016.' : y === 2016 ? ' Weeks are the ones on the active roster, so suspensions don\'t count. Practice squads are listed from 2017.' : '';
  return `<div class="card flush scroll" data-fold="Roster"><h2>Roster</h2>
    <p class="mute small rs-s">${count(main.length, 'player')}${d.done ? ` over the season, ${here} on the active roster at the end` : ` so far, ${here} on the active roster in week ${d.week}`}. Average age ${F.f1(F.avg(aged.map(p => p.age)))}, ${count(rookies, 'rookie')}.</p>
    ${table(main, d, id)}
    ${extra.length ? `<details class="rs-x"><summary>${y === 2016 ? 'Injured all season' : 'Practice squad and injured lists only'} (${extra.length})</summary>${table(extra, d, id, 'x-')}</details>` : ''}
    <p class="note">From nflverse's rosters. Age is on September 1, and Exp is seasons before this one. ${games}${gaps} Tap a number to see who else wore it.</p></div>`;
}
(F.slots.teamRoster ||= []).push((id, y) => {
  if (Y[y] !== undefined) return card(id, y);
  load(y).then(() => { const h = location.hash.toLowerCase(); if (h.startsWith('#ts-') && h.endsWith('-' + y)) F.reroute(); });
  return '';
});
// "chiefs roster", "2009 saints roster"
F.search.push(q => {
  if (!/\broster/.test(q)) return [];
  const y = +(q.match(/\b(?:19|20)\d{2}\b/)?.[0] || F.D.meta.season);
  if (y < 1999 || y > F.D.meta.season) return [];
  const w = q.replace(/\brosters?\b|\b\d{4}\b/g, '').trim();
  return (F.D?.teams || []).filter(t => w.length > 1 && (t.id.toLowerCase() === w || w.length > 2 && t.name.toLowerCase().includes(w))).slice(0, 3)
    .map(t => ({ href: `#ts-${t.id}-${y}`, l: `${y} ${t.name} roster`, s: 'Everyone on the team, by position', score: 110 }));
});
}
