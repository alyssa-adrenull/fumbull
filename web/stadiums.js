/* Stadium guide (#stadiums, #stadium-<id>): every NFL home stadium with its home teams' records there, how much
   scoring it sees against the league, the weather on game days (average by month, the coldest, hottest, and
   windiest games, rain and snow), quirks like altitude, roofs, and turf, the surfaces over the years, Super Bowls
   hosted, the biggest wins, and the next games there. Also international venues and former homes since 1999.
   Data: data/stadiums.json from scripts/build_stadiums.py (nfldata schedules, nflverse weather). */
{
const F = window.Fumbull, { esc } = F;
let SD = null, busy = null;
const load = () => busy ||= F.getJSON('stadiums.json').then(d => { SD = d || { stadiums: [] }; F.route(true); });
const S = { roof: 'ALL', surf: 'ALL', sort: 'name' };
const OLD = { SD: 'San Diego Chargers', OAK: 'Oakland Raiders', STL: 'St. Louis Rams' };
const tName = id => F.D?.T[id]?.name || OLD[id] || id;
const tLink = id => { const cur = F.FR[id] || id; return F.D?.T[cur] ? `<a href="#t-${esc(cur)}">${F.tmb(cur)}${esc(tName(id))}</a>` : esc(tName(id)); };
const MON = { 8: 'Aug', 9: 'Sep', 10: 'Oct', 11: 'Nov', 12: 'Dec', 1: 'Jan', 2: 'Feb' };
const covered = v => /dome|roof/i.test(v.facts?.[4] || '') && !/canopy|over most seats/i.test(v.facts?.[4] || '') || ['dome', 'closed'].includes(v.roof);
const turf = v => /artificial/i.test(v.surface || '');
const ROOF = { outdoors: 'Open air', dome: 'Dome', closed: 'Roof closed', open: 'Roof open' };
const roofTxt = v => v.facts?.[4] || ROOF[v.roof] || v.roof || '';
const pct = x => x == null ? '–' : Math.round(x * 100) + '%';
const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : '') + F.f1(Math.abs(x));
const recTxt = r => `${r[0]}-${r[1]}${r[2] ? '-' + r[2] : ''}`;
const winPct = r => (r[0] + r[2] / 2) / Math.max(1, r[0] + r[1] + r[2]);
const allRec = v => v.teams.reduce((a, t) => a.map((x, i) => x + v.rec[t][i]), [0, 0, 0, 0, 0]);
const gLink = (g, txt) => `<a href="#${g[1] < SD.season ? 'hg' : 'g'}-${esc(g[0].replace(/_/g, '-'))}">${txt}</a>`;
const dTxt = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
// game row: [gid, season, week, date, home, away, home pts, away pts, type, temp, wind, rain/snow]
const score = g => `${esc(g[5])} ${g[7]}, ${esc(g[4])} ${g[6]}`;
const RD = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference title', SB: 'Super Bowl' };
const when = g => `${g[1]}, ${RD[g[8]] || 'week ' + g[2]}`;
const heroBg = '<section class="hero ink"><div class="wrap">';

function card(v) {
  const f = v.facts || [], r = allRec(v);
  return `<a class="sg-card" href="#stadium-${esc(v.id)}"><b>${esc(v.name)}</b><span>${v.teams.map(tName).map(esc).join(' and ')}</span>
    <small class="mute">${esc(f[0] || '')}${f[1] ? `, opened ${f[1]}` : ''}</small>
    <span class="sg-tags"><i>${esc(roofTxt(v))}</i><i>${esc((v.surface || '').replace(' (artificial)', ''))}</i>${f[3] >= 1000 ? `<i>${f[3].toLocaleString('en-US')} ft up</i>` : ''}</span>
    <small>Home ${recTxt(r)} since ${Math.max(v.first, SD.first)} · ${pct(v.homewin)} wins</small></a>`;
}

function index() {
  let list = SD.stadiums.filter(v => v.active);
  if (S.roof !== 'ALL') list = list.filter(v => (S.roof === 'covered') === covered(v));
  if (S.surf !== 'ALL') list = list.filter(v => (S.surf === 'turf') === turf(v));
  const key = { name: v => v.name, win: v => -v.homewin, elev: v => -(v.facts?.[3] || 0), cold: v => v.wx.avg ?? 999, pts: v => -v.ppg, old: v => v.facts?.[1] || 9999 }[S.sort];
  list.sort((a, b) => { const x = key(a), y = key(b); return typeof x === 'string' ? x.localeCompare(y) : x - y; });
  const abroad = SD.stadiums.filter(v => v.abroad), former = SD.stadiums.filter(v => !v.active && !v.abroad);
  const sortSel = `<label class="small">Sort by <select data-sgsort>${[['name', 'Name'], ['win', 'Home win rate'], ['elev', 'Elevation'], ['cold', 'Coldest on game day'], ['pts', 'Most points'], ['old', 'Oldest']].map(([k, l]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  return `${heroBg}<a class="crumb" href="#teams">← Teams</a><h1>Stadium guide</h1><p>Every NFL stadium: the home team's record there, the weather on game days, how much scoring it sees, and its quirks, from altitude and roofs to grass or turf. Records and weather go back to ${SD.first}.</p></div></section>
  <section class="sec"><div class="wrap stack">
    <div class="controls">${F.seg('sgroof', [['ALL', 'All'], ['open', 'Open air'], ['covered', 'Dome or roof']], S.roof, 'Roof')}${F.seg('sgsurf', [['ALL', 'All'], ['grass', 'Grass'], ['turf', 'Turf']], S.surf, 'Surface')}${sortSel}</div>
    <div class="sg-grid">${list.map(card).join('') || F.empty('No stadiums match', 'Try another roof or surface.')}</div>
    <div class="card flush scroll"><h2>International and other neutral sites</h2><table><thead><tr><th class="l">Stadium</th><th>Games</th><th class="l">Seasons</th></tr></thead><tbody>${abroad.map(v => `<tr><td class="l"><a href="#stadium-${esc(v.id)}">${esc(v.name)}</a></td><td>${v.n + v.next.length}</td><td class="l">${v.first === v.last ? v.first : `${v.first} to ${v.last}`}</td></tr>`).join('')}</tbody></table></div>
    <div class="card flush scroll"><h2>Former homes since ${SD.first}</h2><table><thead><tr><th class="l">Stadium</th><th class="l">Home team</th><th class="l">Seasons</th><th>Home record</th></tr></thead><tbody>${former.sort((a, b) => b.last - a.last).map(v => `<tr><td class="l"><a href="#stadium-${esc(v.id)}">${esc(v.name)}</a></td><td class="l">${v.teams.map(tLink).join(', ')}</td><td class="l">${v.first === v.last ? v.first : `${v.first} to ${v.last}`}</td><td>${recTxt(allRec(v))}</td></tr>`).join('')}</tbody></table>
    <p class="note">Only seasons since ${SD.first} are counted, so older stadiums' records start then. Temporary homes (like the Saints' 2005 season after Hurricane Katrina) are listed too.</p></div>
  </div></section>`;
}

function gameTable(title, gs, extra) {
  if (!gs.length) return '';
  return `<div class="card flush scroll"><h2>${title}</h2><table><thead><tr><th class="l">Game</th><th class="l">Score</th>${extra ? `<th>${extra[0]}</th>` : ''}</tr></thead><tbody>${gs.map(g => `<tr><td class="l">${gLink(g, esc(when(g)))}</td><td class="l">${score(g)}</td>${extra ? `<td>${extra[1](g)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}

function detail(id) {
  const v = SD.stadiums.find(x => x.id === id); if (!v) return F.notFound();
  const f = v.facts || [], w = v.wx, since = Math.max(v.first, SD.first);
  const facts = [f[0], f[1] && `Opened ${f[1]}`, f[2] && `${f[2].toLocaleString('en-US')} seats`, f[3] != null && `${f[3].toLocaleString('en-US')} ft above sea level`, roofTxt(v), v.surface].filter(Boolean).map(esc);
  const r = allRec(v), ouN = v.ou[0] + v.ou[1];
  const fig = (b, s, sm = '') => `<div class="fig"><b>${b}</b><span>${s}</span>${sm ? `<small>${sm}</small>` : ''}</div>`;
  const figs = `<div class="figs">${v.teams.length ? fig(recTxt(r), 'Home record', `regular season since ${since}${r[3] + r[4] ? `; ${r[3]}-${r[4]} in the playoffs` : ''}`) : fig(v.n, 'Games played', `${v.first === v.last ? v.first : `${v.first} to ${v.last}`}`)}
    ${v.homewin != null ? fig(pct(v.homewin), 'Home teams win', `league ${pct(v.lghomewin)}`) : ''}
    ${v.ppg != null ? fig(F.f1(v.ppg), 'Points per game', `${sgn(v.ppg - v.lgppg)} vs the league`) : ''}
    ${ouN ? fig(pct(v.ou[0] / ouN), 'Games over the total', `${v.ou[0]} of ${ouN}`) : ''}
    ${w.avg != null ? fig(`${Math.round(w.avg)}°F`, 'Average kickoff', `${w.n} outdoor games with a reading`) : fig('Indoors', 'Climate', 'roof closed for games')}</div>`;
  const months = Object.entries(w.months).map(([m, x]) => [+m, x]).sort((a, b) => ((a[0] + 4) % 12) - ((b[0] + 4) % 12));
  const wxCard = w.n ? `<div class="card"><h2>Weather on game days</h2>
      <div class="kv"><div><span>32°F or colder</span><b>${w.freezing}</b><small>games</small></div><div><span>85°F or hotter</span><b>${w.hot}</b><small>games</small></div><div><span>Wind 15+ mph</span><b>${w.windy}</b><small>games</small></div><div><span>Rain</span><b>${w.rain}</b><small>games</small></div><div><span>Snow</span><b>${w.snow}</b><small>games</small></div></div>
      ${months.length > 1 ? `<h3 class="mt">Average kickoff temperature by month</h3>${F.bars(months.map(([, x]) => x[1]), months.map(([m]) => MON[m] || m), { aria: 'Average kickoff temperature by month', fmt: x => Math.round(x) + '°F' })}` : ''}
      <p class="note">Kickoff temperature and wind from nfldata's schedule (and the play-by-play weather report for recent games). Some games have no reading. Rain and snow come from the weather report.</p></div>` : '';
  const quirks = f[5]?.length ? `<div class="card"><h2>What makes it different</h2><ul class="sg-q">${f[5].map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>` : '';
  const recCard = v.teams.length ? `<div class="card flush scroll"><h2>Home records here</h2><table><thead><tr><th class="l">Team</th><th>Regular season</th><th>Win rate</th><th>Playoffs</th></tr></thead><tbody>${v.teams.map(t => { const x = v.rec[t]; return `<tr><td class="l">${tLink(t)}</td><td>${recTxt(x)}</td><td>${pct(winPct(x))}</td><td>${x[3] + x[4] ? `${x[3]}-${x[4]}` : '–'}</td></tr>`; }).join('')}</tbody></table><p class="note">Since ${since}. Neutral-site games here (Super Bowls and the like) aren't counted.</p></div>` : '';
  const surf = v.surfaces.length > 1 ? `<div class="card"><h2>Playing surface over the years</h2><ul class="sg-q">${v.surfaces.map((s, i) => `<li><b>${s[0]}${v.surfaces[i + 1] ? `–${v.surfaces[i + 1][0] - 1}` : ' on'}</b>: ${esc(s[1])}</li>`).join('')}</ul><p class="note">As listed in nfldata's schedule.</p></div>` : '';
  const sb = v.sb.length ? `<div class="card"><h2>Super Bowls here</h2><ul class="sg-q">${v.sb.map(s => `<li><b>${s[0]} season</b>: ${tLink(s[1])} beat ${tLink(s[2])} ${s[3]}-${s[4]}</li>`).join('')}</ul></div>` : '';
  const next = v.next.length ? `<div class="card"><h2>Next games here</h2><ul class="sg-q">${v.next.map(g => `<li><a href="#preview-${esc(g[0].replace(/_/g, '-'))}">${esc(g[3])} at ${esc(g[2])}</a> <span class="mute small">${esc(dTxt(g[1]))}</span></li>`).join('')}</ul></div>` : '';
  const deg = g => `${g[9]}°F${g[10] != null ? `, wind ${g[10]}` : ''}${g[11] ? `, ${g[11]}` : ''}`;
  const names = v.names.length ? `<p class="note">Also known as ${v.names.map(esc).join(', ')} in seasons since ${SD.first}.</p>` : '';
  const acts = v.teams.filter(t => F.D?.T[F.FR[t] || t]).map(t => `<a class="btn" href="#t-${esc(F.FR[t] || t)}">${esc(tName(F.FR[t] || t))}</a>`).join('');
  return `<section class="hero"><div class="wrap"><a class="crumb" href="#stadiums">← Stadium guide</a>
    <div class="ph"><div class="avatar" aria-hidden="true">🏟️</div><div class="who-t"><h1>${esc(v.name)}</h1><div class="facts">${facts.map(x => `<span>${x}</span>`).join('')}</div></div><div class="acts">${acts}</div></div>
    ${figs}</div></section>
  <section class="sec"><div class="wrap stack">
    <div class="grid2">${quirks || ''}${recCard}</div>
    ${wxCard}
    ${w.n ? `<div class="grid2">${gameTable('Coldest games', w.cold, ['Kickoff', deg])}${gameTable('Hottest games', w.hottest, ['Kickoff', deg])}</div>${gameTable('Windiest games', w.wind, ['Wind', g => `${g[10]} mph`])}` : ''}
    <div class="grid2">${gameTable('Highest scoring', v.high, ['Points', g => g[6] + g[7]])}${gameTable('Lowest scoring', v.low, ['Points', g => g[6] + g[7]])}</div>
    ${v.teams.length ? `<div class="grid2">${gameTable('Biggest home wins', v.bighome.filter(g => g[6] > g[7]), ['Margin', g => g[6] - g[7]])}${gameTable('Biggest road wins', v.bigaway.filter(g => g[7] > g[6]), ['Margin', g => g[7] - g[6]])}</div>` : ''}
    <div class="grid2">${surf}${sb}${next}</div>
    ${gameTable('Latest games', v.recent)}
    ${names}<p class="note">Records, scoring, and weather from ${SD.first} on (nfldata schedules). Points per game against the league compares with every game in the same seasons. Over the total uses the closing betting line. Elevation and capacity are approximate.</p>
  </div></section>`;
}

F.pages.push({ id: 'stadiums', match: h => h === 'stadiums', nav: 'teams', need: () => SD ? null : load(), view: index });
F.pages.push({ id: 'stadium', match: h => /^stadium-[A-Z]{3}\d\d$/.test(h), nav: 'teams', need: () => SD ? null : load(), view: h => detail(h.slice(8)) });
// team page: its home stadium in brief
(F.slots.teamAll ||= []).push(t => {
  if (!SD) { load(); return ''; }
  const v = SD.stadiums.find(x => x.active && x.teams.includes(t.id)); if (!v) return '';
  const f = v.facts || [], x = v.rec[t.id];
  return `<div class="card"><h2>Home stadium</h2><p><a href="#stadium-${esc(v.id)}"><b>${esc(v.name)}</b></a> <span class="mute small">${esc(f[0] || '')}</span></p>
    <p class="sg-tags"><i>${esc(roofTxt(v))}</i><i>${esc(v.surface || '')}</i>${f[3] != null ? `<i>${f[3].toLocaleString('en-US')} ft up</i>` : ''}</p>
    <p class="mute small">${esc(t.name)} at home here: ${recTxt(x)} since ${Math.max(v.first, SD.first)}${x[3] + x[4] ? `, ${x[3]}-${x[4]} in the playoffs` : ''}.${v.wx.avg != null ? ` Average kickoff ${Math.round(v.wx.avg)}°F.` : ''}</p>
    <p><a class="btn" href="#stadium-${esc(v.id)}"><span class="bi" aria-hidden="true">🏟️</span>Stadium guide</a></p></div>`;
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sgroof],[data-sgsurf]'); if (!b) return;
  if (b.dataset.sgroof) S.roof = b.dataset.sgroof; if (b.dataset.sgsurf) S.surf = b.dataset.sgsurf;
  F.route(true);
});
document.addEventListener('change', e => { if (e.target.dataset?.sgsort !== undefined) { S.sort = e.target.value; F.route(true); } });
F.search.push(q => {
  const out = /stadium|venue|dome|turf|grass|altitude|field/.test(q) ? [{ href: '#stadiums', l: 'Stadium guide', s: 'Every stadium: records, weather, and quirks' }] : [];
  if (SD && q.length > 2) for (const v of SD.stadiums) if (v.active && v.name.toLowerCase().includes(q)) out.push({ href: '#stadium-' + v.id, l: v.name, s: 'Stadium guide' });
  return out;
});
}
