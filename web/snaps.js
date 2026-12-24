/* Snap count trends (#snaps, #snaps-<pos>): who's gaining or losing playing time week to week. For every running
   back, receiver, tight end, and quarterback: the share of his team's offensive snaps in each of the last six games,
   the season average, and the change from the three games before to the latest three, which is where waiver
   pickups usually show up first. Data: this season's weekly snap shares in players.json (nflverse snap counts). */
{
const F = window.Fumbull, { esc } = F;
const S = { pos: 'RB', show: 'up', fa: false, sort: 'd', dir: -1 };
const POS = ['RB', 'WR', 'TE', 'QB'], SHOW = 6;
const re = () => F.route(true);
const cell = v => v == null ? '<td class="mute">–</td>' : `<td class="sn-c" data-s="--a:${(0.08 + v / 100 * 0.6).toFixed(2)}">${v}%</td>`;

// A player's last six weeks of snap share (null for a game he missed or no data) and the 3-vs-3 change.
function trend(p, weeks) {
  const by = Object.fromEntries(p.wk.filter(w => w.snap != null).map(w => [w.wk, w.snap]));
  const vals = weeks.map(w => by[w] ?? null), have = p.wk.filter(w => w.snap != null).map(w => w.snap);
  if (have.length < 3) return null;
  const last = have.slice(-3), prev = have.slice(-6, -3);
  const a = last.reduce((s, x) => s + x, 0) / last.length, b = prev.length ? prev.reduce((s, x) => s + x, 0) / prev.length : null;
  return { p, vals, avg: have.reduce((s, x) => s + x, 0) / have.length, l3: a, p3: b, d: b == null ? 0 : a - b, lastW: p.wk[p.wk.length - 1].wk };
}

function view(h) {
  const m = h.match(/^snaps-([a-z]{2})$/i); if (m && POS.includes(m[1].toUpperCase())) S.pos = m[1].toUpperCase();
  const D = F.D, cur = Math.max(...D.players.flatMap(p => p.wk.filter(w => w.snap != null).map(w => w.wk))); // snap counts can lag the box scores by a day or two
  const weeks = Array.from({ length: SHOW }, (_, i) => cur - SHOW + 1 + i).filter(w => w >= 1);
  const sl = !!F.SL && F.SLD?.rosters;
  let rows = D.players.filter(p => F.here(p) && p.pos === S.pos && F.tfOk(p.team) && (!S.fa || !sl || !F.slTaken(p))).map(p => trend(p, weeks)).filter(x => x && x.lastW >= cur - 2);
  if (S.show === 'up') rows = rows.filter(x => x.d > 0);
  if (S.show === 'down') rows = rows.filter(x => x.d < 0);
  const k = S.show === 'down' && S.sort === 'd' ? 'd' : S.sort, dir = S.show === 'down' && S.sort === 'd' ? 1 : S.dir;
  rows.sort((a, b) => k === 'n' ? a.p.name.localeCompare(b.p.name) * -dir : ((a[k] ?? -1) - (b[k] ?? -1)) * dir);
  const th = (key, l, tip = '') => `<th${key === 'n' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === key ? ' on' + (S.dir > 0 ? ' up' : '') : ''}" data-snsort="${key}"${tip ? ` title="${esc(tip)}"` : ''}>${l}</button></th>`;
  const up = [...rows].sort((a, b) => b.d - a.d)[0], dn = [...rows].sort((a, b) => a.d - b.d)[0];
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#fantasy">← Fantasy hub</a><h1>Snap count trends</h1><p>Who's getting more of the field and who's losing it. The share of each team's offensive snaps every player was on the field for, over the last ${SHOW} weeks, with the change from the three games before to the latest three. Rising snaps usually come before rising points, so this is a good place to look before waivers.</p>
    <div class="figs">${up && up.d > 0 ? `<div class="fig"><b>+${Math.round(up.d)} pts</b><span>Biggest gain in snap share, ${S.pos}</span><small>${esc(up.p.name)}</small></div>` : ''}${dn && dn.d < 0 ? `<div class="fig"><b>−${Math.abs(Math.round(dn.d))} pts</b><span>Biggest drop in snap share, ${S.pos}</span><small>${esc(dn.p.name)}</small></div>` : ''}<div class="fig"><b>${rows.length}</b><span>Players listed</span><small>through week ${cur}</small></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${F.seg('snpos', POS, S.pos, 'Position')}${F.seg('snshow', [['up', 'Gaining'], ['down', 'Losing'], ['all', 'Everyone']], S.show, 'Show')}${sl ? `<label class="small chk"><input type="checkbox" data-snfa ${S.fa ? 'checked' : ''}> Free agents in my league</label>` : ''}</div>
    ${F.tfPicker()}
    <div class="card flush scroll"><h2>${S.show === 'up' ? 'Gaining snaps' : S.show === 'down' ? 'Losing snaps' : 'Snap shares'}, ${S.pos}</h2><table class="sn-t"><thead><tr>${th('n', 'Player')}<th>Team</th>${weeks.map(w => `<th>Wk ${w}</th>`).join('')}${th('avg', 'Season')}${th('p3', 'Three before')}${th('l3', 'Latest three')}${th('d', 'Change', 'Latest three games minus the three before, in percentage points')}</tr></thead>
      <tbody>${rows.length ? rows.map(x => `<tr><td class="l stk">${F.pLink(x.p)}${F.injPill ? F.injPill(x.p) : ''}</td><td>${F.tLink(x.p.team)}</td>${x.vals.map(cell).join('')}<td>${Math.round(x.avg)}%</td><td>${x.p3 == null ? '–' : Math.round(x.p3) + '%'}</td><td><b>${Math.round(x.l3)}%</b></td><td class="${x.d >= 8 ? 'good' : x.d <= -8 ? 'bad' : 'mute'}"><b>${x.d > 0 ? '+' : x.d < 0 ? '−' : ''}${Math.abs(Math.round(x.d))}</b></td></tr>`).join('') : `<tr><td class="l" colspan="${weeks.length + 6}">Nobody matches these filters.</td></tr>`}</tbody></table></div>
    <p class="note">Offensive snaps only, from nflverse snap counts. A dash is a game the player missed (or a bye). Players who haven't played in the last two weeks are left out. Snap share counts how often a player is on the field, not how often he gets the ball, so pair it with targets and carries. <a href="/how-it-works/#fantasy-points-and-projections">How it works</a>.</p>
  </div></section>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-snsort],[data-snpos],[data-snshow]'); if (!b) return;
  if (b.dataset.snpos) { location.hash = `#snaps-${b.dataset.snpos.toLowerCase()}`; return; }
  if (b.dataset.snshow) { S.show = b.dataset.snshow; S.sort = 'd'; S.dir = -1; }
  else { const k = b.dataset.snsort; if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'n' ? 1 : -1; } }
  re();
});
document.addEventListener('change', e => { if (e.target.matches('[data-snfa]')) { S.fa = e.target.checked; re(); } });
F.pages.push({ id: 'snaps', match: h => h === 'snaps' || /^snaps-[a-z]{2}$/i.test(h), nav: 'fantasy', view });
F.search.push(q => /\bsnap|playing time|usage/.test(q) ? [{ href: '#snaps', l: 'Snap count trends', s: 'Who is gaining or losing playing time' }] : []);
}
