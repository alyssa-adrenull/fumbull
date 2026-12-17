/* Player similarity ("Plays like"): the five most similar player-seasons since 1999 for this season's
   QBs, RBs, WRs and TEs, with how those players did the following year. Data: data/similar.json from
   scripts/build_similar.py (daily refresh). Shown on player pages through the 'player' slot. */
{
const F = window.Fumbull, esc = (...a) => F.esc(...a);
let SIM = null, busy = null;
const load = () => busy ||= fetch('data/similar.json').then(r => r.ok ? r.json() : { comps: {} }).catch(() => ({ comps: {} })).then(d => { SIM = d; if (location.hash.startsWith('#p-')) F.route(true); });
function card(p) {
  if (!SIM) { load(); return ''; }
  const cs = SIM.comps[p.id];
  if (!cs?.length) return '';
  const nx = cs.filter(c => c[7] != null), avgThen = F.avg(nx.map(c => c[6])), avgNext = F.avg(nx.map(c => c[7]));
  const chg = (a, b) => { const d = b - a; return `<span class="${d >= 0 ? 'good' : 'bad'}">${F.sgn(d, 1)}</span>`; };
  const sum = nx.length >= 3 ? `<p class="verdict small">The next season, ${nx.length} of these players averaged ${F.f1(avgNext)} PPR points a game, ${avgNext >= avgThen ? 'up' : 'down'} ${F.f1(Math.abs(avgNext - avgThen))} from their comparable year.</p>` : '';
  return `<div class="card flush scroll"><h2>Plays like</h2>${sum}<table><thead><tr><th class="l">Player</th><th class="l">Season</th><th>Age</th><th>Similarity</th><th>PPR/game</th><th>Next season</th></tr></thead><tbody>
    ${cs.map(c => `<tr><td class="l"><a href="#c-${esc(c[0])}">${F.nm(c[1])}</a></td><td class="l">${c[2]} ${esc(c[3])}</td><td>${c[4]}</td><td><span class="sim-bar"><i style="width:${c[5]}%"></i></span> ${c[5]}</td><td>${F.f1(c[6])}</td><td>${c[7] == null ? '<span class="mute">–</span>' : `${F.f1(c[7])} ${chg(c[6], c[7])}`}</td></tr>`).join('')}</tbody></table>
    <p class="note">The closest seasons since 1999 at the same position, matched on per-game usage, efficiency, age and fantasy output this season. Similarity is 0 to 100. "Next season" is the following year's PPR points a game (– if he played fewer than 4 games or it hasn't happened yet).</p></div>`;
}
(F.slots.player ||= []).push(p => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) ? card(p) : '');
F.search.push(q => /plays like|similar|comparable|comps?\b/.test(q) ? [{ href: '#players', l: 'Plays like', s: 'Open a player page for similar seasons since 1999' }] : []);
}
