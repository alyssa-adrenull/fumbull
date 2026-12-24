/* My team: pick a favourite NFL team (saved in this browser). The home page then leads with that team's
   next or live game, last result, division standing, key players, and injury report, in the team's colour.
   Set it from the home page or any team page (☆ Make my team); the team filter then gets a ★ My team shortcut. */
{
const F = window.Fumbull;
// Primary team colours, from nflverse's teams_colors_logos table (colour values only, no marks).
const TCOL = { BUF: '#00338D', MIA: '#008E97', NE: '#002244', NYJ: '#003F2D', BAL: '#241773', CIN: '#FB4F14', CLE: '#FF3C00', PIT: '#101820', HOU: '#03202F', IND: '#002C5F', JAX: '#006778', TEN: '#4495D2', DEN: '#002244', KC: '#E31837', LV: '#101820', LAC: '#007BC7', DAL: '#002244', NYG: '#0B2265', PHI: '#004C54', WAS: '#5A1414', CHI: '#0B162A', DET: '#0076B6', GB: '#203731', MIN: '#4F2683', ATL: '#A71930', CAR: '#0085CA', NO: '#D1B062', TB: '#A71930', ARI: '#97233F', LA: '#003594', SF: '#AA0000', SEA: '#002244' };
// Text on the team colour: white unless the colour is light (Saints gold), then near-black.
const ink = hex => { const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.3 ? '#16181D' : '#fff'; };
const mine = () => { const id = F.store.get('myteam', ''); return F.D?.T[id] ? id : ''; };
const setMine = id => { F.store.set('myteam', id || ''); if (!id) F.store.set('myteamSkip', false); F.route(true); dispatchEvent(new CustomEvent('fumbull:follow', { detail: [...F.follow] })); }; // push.js re-sends the subscription (weekly digest uses My team)
F.myTeam = mine;
F.setMyTeam = setMine;
F.teamColor = id => TCOL[id] || '#1E6C7B';
F.teamInk = id => ink(TCOL[id] || '#1E6C7B');

function divTable(t) {
  const D = F.D, rows = D.teams.filter(x => x.conf === t.conf && x.div === t.div).sort((a, b) => b.w - a.w || a.l - b.l || (b.pf - b.pa) - (a.pf - a.pa));
  return `<table class="mt-div"><thead><tr><th class="l">${F.esc(t.conf)} ${F.esc(t.div)}</th><th>W-L</th><th>Diff</th></tr></thead><tbody>${rows.map(x => `<tr class="${x.id === t.id ? 'me' : ''}"><td class="l"><a href="#t-${x.id}">${F.tmb(x.id)}${F.esc(x.name)}</a></td><td>${F.rec(x)}</td><td>${x.pf - x.pa > 0 ? '+' : ''}${x.pf - x.pa}</td></tr>`).join('')}</tbody></table>`;
}

function card(id) {
  const D = F.D, t = D.T[id], esc = F.esc, col = TCOL[id] || '#1E6C7B', fg = ink(col);
  const games = F.allGames().filter(g => g.homeT === id || g.awayT === id).sort((a, b) => a.date.localeCompare(b.date));
  const live = games.find(g => F.liveOf(g)), next = live || games.find(g => g.res == null), last = [...games].reverse().find(g => g.res != null);
  const lastTxt = last ? (() => { const home = last.homeT === id, us = home ? last.pf : last.pa, them = home ? last.pa : last.pf, opp = home ? last.awayT : last.homeT;
    return `${us > them ? 'Won' : us < them ? 'Lost' : 'Tied'} ${us}-${them} ${home ? 'vs' : 'at'} ${esc(D.T[opp]?.name || opp)} in ${last.wk > 18 ? (last.wk === 22 ? 'the Super Bowl' : 'the ' + F.wkGames(last.wk, 1)) : `week ${last.wk}`}`; })() : '';
  const roster = D.players.filter(p => p.team === id && F.here(p) && p.pos !== 'DEF');
  const key = ['QB', 'RB', 'WR', 'TE'].map(pos => roster.filter(p => p.pos === pos).sort((a, b) => F.sum(b.wk, F.pts) - F.sum(a.wk, F.pts))[0]).filter(Boolean);
  const hurt = roster.filter(p => F.injState(p)).sort((a, b) => F.ppg(b) - F.ppg(a)).slice(0, 8);
  const pv = next && next.res == null && F.pages.some(x => x.id === 'preview') ? `<a class="more" href="#preview-${next.gid.replace(/_/g, '-')}">Matchup preview</a>` : '';
  return `<div class="card myteam" data-s="--tc:${col};--tf:${fg}">
    <div class="mt-band"><div><span class="mt-k">My team</span><h2 data-jnh><a href="#t-${id}">${F.tmb(id)}${esc(t.name)}</a></h2><p>${F.rec(t)} · ${F.ord(t.offEpaRank)} offense, ${F.ord(t.defEpaRank)} defense by EPA${lastTxt ? ` · ${lastTxt}` : ''}</p></div>
      <button class="btn ghost" data-myteam="" title="Stop showing ${esc(t.name)} first">Change team</button></div>
    <div class="mt-grid">
      <div><div class="head"><h3>${live ? 'Live now' : next ? next.wk > 18 ? `Next up, ${F.wkGames(next.wk, 1)}` : `Next up, week ${next.wk}` : 'Season over'}</h3>${pv}</div>${next ? `<div class="games">${F.gameCard(next, { implied: true })}</div>` : '<p class="mute">No games left on the schedule.</p>'}</div>
      <div><h3>Standing</h3>${divTable(t)}</div>
      <div><h3>Key players</h3>${key.length ? `<ul class="mt-list">${key.map(p => { const pr = F.project(p); return `<li>${F.pLink(p)}${F.injPill(p)} <span class="mute small">${esc(p.pos)} · ${F.f1(F.ppg(p))} pts a game${pr && !pr.bye && !pr.stale ? `, ${F.f1(pr.pts)} projected` : ''}</span></li>`; }).join('')}</ul>` : '<p class="mute">No fantasy players yet.</p>'}</div>
      <div><h3>Injury report</h3>${hurt.length ? `<ul class="mt-list">${hurt.map(p => { const s = F.injState(p); return `<li>${F.pLink(p)} <span class="pill ${s.cls}">${esc(s.label)}</span> <span class="mute small">${esc(p.pos)}${p.inj?.injury ? ', ' + esc(p.inj.injury) : ''}</span></li>`; }).join('')}</ul>` : '<p class="mute">Nobody on the fantasy injury watch.</p>'}</div>
    </div></div>`;
}

function picker() {
  const D = F.D, teams = [...D.teams].sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="card mt-pick"><div><h2 data-jnh>Pick your team</h2><p class="mute">The home page will lead with their next game, standing, key players, and injuries. Saved in this browser only.</p></div>
    <label><span class="vh">Your team</span><select id="mt-sel"><option value="">Choose a team…</option>${teams.map(t => `<option value="${t.id}">${F.esc(t.name)}</option>`).join('')}</select></label> <button class="btn" data-mtskip>Not now</button></div>`;
}

F.slots.home = [...(F.slots.home || []), () => mine() ? card(mine()) : (F.store.get('myteamSkip', false) ? '' : picker())];
F.slots.teamActs = [...(F.slots.teamActs || []), t => { const on = mine() === t.id; return `<button class="btn${on ? '' : ' ghost'}" data-myteam="${on ? '' : t.id}" aria-pressed="${on}">${on ? '★ My team' : '☆ Make my team'}</button>`; }];

F.slots.tfExtra = [...(F.slots.tfExtra || []), TF => { const id = mine(); if (!id) return ''; const on = TF.team === id;
  return `<div class="seg"><button data-tfteam="${id}" class="${on ? 'on' : ''}" aria-pressed="${on}" title="Show only ${F.esc(F.D.T[id].name)}">★ My team</button></div>`; }];

document.addEventListener('click', e => { const b = e.target.closest('[data-myteam]'); if (b) setMine(b.dataset.myteam); });
document.addEventListener('click', e => { if (e.target.closest('[data-mtskip]')) { F.store.set('myteamSkip', true); F.route(true); } });
document.addEventListener('change', e => { if (e.target.id === 'mt-sel' && e.target.value) setMine(e.target.value); });
}
