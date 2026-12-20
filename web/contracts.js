/* Contract value (#contracts, #contracts-<pos>): who outplays or underplays their salary this season. Each
   quarterback, running back, receiver, and tight end is ranked twice within his position, by average salary (APY) and
   by fantasy points per game in the scoring set in the top bar; value = production percentile minus pay percentile.
   Data: data/contracts.json (scripts/build_offseason.py, nflverse contract data from OverTheCap.com) and this
   season's games. Also a contract line on player pages. */
{
const F = window.Fumbull, { esc } = F;
let K = null, busy = null;
const S = { pos: 'QB', show: 'best', vet: false, sort: 'v', dir: -1 };
const POS = ['QB', 'RB', 'WR', 'TE'], MIN_G = 4;
const re = () => F.route(true);
const load = () => busy ||= F.getJSON('contracts.json').then(d => { K = d || { p: [] }; re(); });
const money = m => m == null ? '–' : m >= 1 ? `$${m >= 10 ? Math.round(m) : m.toFixed(1)}M` : `$${Math.round(m * 1000)}K`;
const verdict = v => v >= 0.2 ? ['Outplaying it', 'good'] : v <= -0.2 ? ['Underplaying it', 'bad'] : ['About right', 'mute'];

// Every qualified player at a position with pay and production percentiles (0 = lowest, 1 = highest).
function rate(pos) {
  const by = Object.fromEntries(K.p.map(x => [x[0], x]));
  const xs = F.D.players.filter(p => p.pos === pos && by[p.id] && by[p.id][1] && p.wk.length >= MIN_G).map(p => { const c = by[p.id]; return { p, c, apy: c[1], ppg: F.ppg(p) }; });
  const pr = (k, x) => xs.length > 1 ? xs.filter(y => y[k] < x[k]).length / (xs.length - 1) : 0.5;
  xs.forEach(x => { x.pp = pr('apy', x); x.qp = pr('ppg', x); x.v = x.qp - x.pp; });
  const rk = k => [...xs].sort((a, b) => b[k] - a[k]).forEach((x, i) => { x[k + 'R'] = i + 1; });
  rk('apy'); rk('ppg');
  return xs;
}

function view(h) {
  if (!K) { load(); return F.loadingHTML('Loading contracts…'); }
  if (!K.p.length) return F.empty('No contracts yet', 'Contract value appears after the next data refresh.');
  const m = h.match(/^contracts-([a-z]{2})$/i); if (m && POS.includes(m[1].toUpperCase())) S.pos = m[1].toUpperCase();
  const all = rate(S.pos), xs = all.filter(x => !S.vet || !x.c[8]);
  const k = S.sort;
  let rows = [...xs].sort((a, b) => k === 'n' ? a.p.name.localeCompare(b.p.name) * -S.dir : ((a[k] ?? 0) - (b[k] ?? 0)) * S.dir);
  if (S.show !== 'all' && k === 'v') rows = [...xs].sort((a, b) => S.show === 'best' ? b.v - a.v : a.v - b.v);
  const th = (key, l, tip = '') => `<th${key === 'n' ? ' class="l stk"' : ''}><button class="tdsort${S.sort === key ? ' on' + (S.dir > 0 ? ' up' : '') : ''}" data-ctsort="${key}"${tip ? ` title="${esc(tip)}"` : ''}>${l}</button></th>`;
  const best = [...xs].sort((a, b) => b.v - a.v)[0], worst = [...xs].sort((a, b) => a.v - b.v)[0], top = [...all].sort((a, b) => b.apy - a.apy)[0];
  const fmtName = F.FMT[F.fmt] || 'PPR';
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#offseason">← Offseason hub</a><h1>Contract value</h1><p>Who's outplaying their contract and who isn't. Every ${S.pos === 'QB' ? 'quarterback' : S.pos === 'RB' ? 'running back' : S.pos === 'WR' ? 'wide receiver' : 'tight end'} with ${MIN_G}+ games this season, ranked by average salary and by fantasy points per game (${esc(fmtName)}). Value is how much higher they rank on the field than on the payroll.</p>
    <div class="figs">${best ? `<div class="fig"><b>${esc(best.p.name)}</b><span>Best value</span><small>${money(best.apy)} a year, ${F.ord(best.ppgR)} in points per game</small></div>` : ''}${worst ? `<div class="fig"><b>${esc(worst.p.name)}</b><span>Furthest below their pay</span><small>${money(worst.apy)} a year, ${F.ord(worst.apyR)} in pay, ${F.ord(worst.ppgR)} in points</small></div>` : ''}${top ? `<div class="fig"><b>${money(top.apy)}</b><span>Top salary</span><small>${esc(top.p.name)}</small></div>` : ''}<div class="fig"><b>${xs.length}</b><span>Players ranked</span></div></div></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${F.seg('ctpos', POS, S.pos, 'Position')}${F.seg('ctshow', [['best', 'Best value'], ['worst', 'Worst value'], ['all', 'Everyone']], S.show, 'Show')}<label class="small chk"><input type="checkbox" data-ctvet ${S.vet ? 'checked' : ''}> Leave out rookie deals</label></div>
    <div class="card flush scroll"><h2>${S.show === 'worst' ? 'Underplaying their contracts' : S.show === 'best' ? 'Outplaying their contracts' : 'Every contract'}, ${S.pos}</h2><table><thead><tr>${th('n', 'Player')}<th>Team</th>${th('apy', 'Salary per year', 'Average per year (APY) of the current contract')}<th>Share of the cap</th><th class="l">Contract</th>${th('ppg', 'Points per game')}${th('apyR', 'Pay rank', 'Rank by salary at the position, highest first')}${th('ppgR', 'Points rank', 'Rank by points per game at the position')}${th('v', 'Value', 'Production percentile minus pay percentile, in points: +50 means they rank half the position higher on the field than on the payroll')}<th class="l">Verdict</th></tr></thead>
      <tbody>${rows.map(x => { const [vl, vc] = verdict(x.v), c = x.c; return `<tr><td class="l stk">${F.pLink(x.p)}</td><td>${F.tLink(x.p.team)}</td><td><b>${money(x.apy)}</b></td><td>${c[2] != null ? (c[2] * 100).toFixed(1) + '%' : '–'}</td><td class="l small">${c[3]} yr${c[3] === 1 ? '' : 's'}, ${money(c[5])} from ${c[4]}${c[8] ? ' <span class="pill">Rookie deal</span>' : ''}</td><td>${F.f1(x.ppg)}</td><td>${x.apyR}</td><td>${x.ppgR}</td><td class="${vc}"><b>${x.v >= 0 ? '+' : '−'}${Math.abs(Math.round(x.v * 100))}</b></td><td class="l ${vc}">${vl}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="note">Salary is the contract's average per year; share of the cap is that salary as a share of the cap in the year it was signed. Rookie deals are cheap by design, so the best values lean young: tick the box to compare veteran contracts only. Fantasy points are only part of a player's worth (blocking, for one, isn't in them). Contracts from OverTheCap.com via nflverse. <a href="/how-it-works/#market-value-charts">How it works</a>.</p>
  </div></section>`;
}
// Player page: the contract, and how the season compares with it.
(F.slots.player ||= []).push(p => {
  if (!POS.includes(p.pos)) return '';
  if (!K) { load(); return ''; }
  const x = rate(p.pos).find(y => y.p.id === p.id); if (!x) return '';
  const [vl, vc] = verdict(x.v), c = x.c;
  return `<div class="card"><h2>Contract value</h2><p><b>${money(x.apy)}</b> a year (${c[3]} years from ${c[4]}${c[8] ? ', rookie deal' : ''}): ${F.ord(x.apyR)} in pay among ${p.pos}s and ${F.ord(x.ppgR)} in points per game. <span class="${vc}"><b>${vl}</b></span>. <a href="#contracts-${p.pos.toLowerCase()}">Every ${p.pos} contract</a>.</p></div>`;
});

document.addEventListener('click', e => {
  const b = e.target.closest('[data-ctsort],[data-ctpos],[data-ctshow]'); if (!b) return;
  if (b.dataset.ctpos) { location.hash = `#contracts-${b.dataset.ctpos.toLowerCase()}`; return; }
  if (b.dataset.ctshow) { S.show = b.dataset.ctshow; S.sort = 'v'; S.dir = -1; }
  else { const k = b.dataset.ctsort; if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'n' || k.endsWith('R') ? 1 : -1; } S.show = 'all'; }
  re();
});
document.addEventListener('change', e => { if (e.target.matches('[data-ctvet]')) { S.vet = e.target.checked; re(); } });
F.pages.push({ id: 'contracts', match: h => h === 'contracts' || /^contracts-[a-z]{2}$/i.test(h), nav: 'players', view });
F.search.push(q => /contract|salar|overpaid|underpaid|bargain|\bpaid\b|cap hit/.test(q) ? [{ href: '#contracts', l: 'Contract value', s: 'Who outplays or underplays their salary' }] : []);
}
