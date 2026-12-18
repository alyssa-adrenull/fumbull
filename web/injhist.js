/* Injury timeline on player pages: every injury since 2013, the games it cost and the weeks he played
   through it, as a week-by-week strip per season plus a list. Past seasons: data/injuries/NN.json (shards,
   scripts/build_injuries.py --all, yearly); this season: data/injuries-now.json (daily refresh). */
{
const F = window.Fumbull, { esc } = F;
const S = { now: null, shard: {}, busy: {} };
const getj = n => fetch('data/' + n).then(r => r.ok ? r.json() : null).catch(() => null);
const k2 = id => String(F.shardOf(id)).padStart(2, '0');
function load(id) {
  const k = k2(id);
  return S.busy[k] ||= Promise.all([S.now || getj('injuries-now.json'), getj(`injuries/${k}.json`)]).then(([now, sh]) => {
    S.now = now || { season: 0, p: {} }; S.shard[k] = sh || {};
    if (location.hash === '#p-' + id) F.route(true);
  });
}
const injName = s => s === 'Undisclosed' ? 'Not listed' : (s[0].toUpperCase() + s.slice(1).toLowerCase());
const STATUS = { IR: 'Reserve list', Out: 'Out', Doubtful: 'Doubtful', Questionable: 'Questionable', Probable: 'Probable' };
const regWeeks = y => y >= 2021 ? 18 : 17;

function card(p) {
  const k = k2(p.id);
  if (!S.now || !S.shard[k]) { load(p.id); return ''; }
  const rows = [...(S.shard[k][p.id] || []), ...(S.now.p[p.id] || [])].sort((a, b) => b[0] - a[0] || b[3] - a[3]);
  if (!rows.length) return '';
  const missed = rows.reduce((s, r) => s + r[5], 0), thru = rows.reduce((s, r) => s + r[6], 0);
  const ended = rows.filter(r => r[8] && r[0] < S.now.season).length, out = rows.find(r => r[8] && r[0] === S.now.season && r[5]);
  // week strip per season
  const years = [...new Set(rows.map(r => r[0]))];
  const strip = y => {
    const rs = rows.filter(r => r[0] === y), n = Math.max(regWeeks(y), ...rs.map(r => r[4])), w = {};
    rs.forEach(r => [...r[9]].forEach((c, i) => { if (c !== '.') w[r[3] + i] = { c, r }; }));
    const yMiss = rs.reduce((s, r) => s + r[5], 0);
    return `<div class="ih-row"><b>${y}</b><div class="ih-wk" style="--n:${n}">${Array.from({ length: n }, (_, i) => {
      const x = w[i + 1]; return `<i class="${x ? x.c : ''}${i + 1 > regWeeks(y) ? ' po' : ''}" title="Week ${i + 1}${x ? `: ${esc(injName(x.r[2]))}, ${x.c === 'm' ? 'missed' : 'listed, played'}` : ''}"></i>`;
    }).join('')}</div><span class="small ${yMiss ? '' : 'mute'}">${yMiss ? `${yMiss} missed` : 'none missed'}</span></div>`;
  };
  const list = rows.map(r => `<tr><td class="l">${r[0]}</td><td class="l">${esc(injName(r[2]))}</td><td class="l">${r[3] === r[4] ? `Wk ${r[3]}` : `Wks ${r[3]}–${r[4]}`}</td><td>${r[5] || '<span class="mute">0</span>'}</td><td>${r[6] || '<span class="mute">0</span>'}</td><td class="l">${r[8] && r[5] ? (r[0] === S.now.season ? '<span class="bad">Still out</span>' : 'Season over') : esc(STATUS[r[7]] || '–')}</td></tr>`).join('');
  return `<div class="card ih"><h2>Injury history</h2>
    <div class="figs"><div class="fig"><b>${missed}</b><span>Games missed</span></div><div class="fig"><b>${thru}</b><span>Played through</span></div><div class="fig"><b>${ended}</b><span>Seasons cut short</span></div></div>
    ${out ? `<p class="verdict small"><span class="bad">Out now:</span> ${esc(injName(out[2]))}, ${out[5]} game${out[5] === 1 ? '' : 's'} missed so far.</p>` : ''}
    <div class="ih-strips" role="img" aria-label="Week-by-week injury strip for each season">${years.map(strip).join('')}</div>
    <p class="ih-key small mute"><span><i class="m"></i> Missed</span><span><i class="t"></i> Listed, played</span><span><i></i> Healthy or bye</span></p>
    <details class="ih-more"><summary>Every injury (${rows.length})</summary><div class="scroll"><table><thead><tr><th class="l">Season</th><th class="l">Injury</th><th class="l">Weeks</th><th>Missed</th><th>Played through</th><th class="l">Status</th></tr></thead><tbody>${list}</tbody></table></div></details>
    <p class="note">Since 2013, from the weekly NFL injury reports, reserve lists and snap counts (nflverse). A game counts as missed when he took no snaps while listed, on a reserve list, or still out with the same injury.</p></div>`;
}
(F.slots.player ||= []).push(card);
F.search.push(q => /injur|games missed|\bir\b/.test(q) ? [{ href: '#players', l: 'Injury history', s: 'Open a player page for every injury since 2013' }] : []);
}
