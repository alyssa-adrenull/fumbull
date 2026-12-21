/* Offseason hub (#offseason, #offseason-<team>, and a card on team pages): next year's free agents and where
   they sign, each team's cap commitments and estimated room, and every contract's last year.
   data/offseason.json comes from scripts/build_offseason.py (nflverse's copy of OverTheCap.com contract data),
   rebuilt with the daily refresh, so signings show up within a day of OverTheCap listing them. */
{
const F = window.Fumbull, { esc } = F;
const GRP = { QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE', LT: 'OL', RT: 'OL', LG: 'OL', RG: 'OL', C: 'OL', IDL: 'DL', ED: 'EDGE', LB: 'LB', CB: 'CB', S: 'S', K: 'ST', P: 'ST', LS: 'ST' };
const POSN = ['ALL', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'EDGE', 'LB', 'CB', 'S', 'ST'];
const S = { view: 'fa', pos: 'ALL', st: 'all', sort: 'apy', capSort: 'room' };
let O = null, busy = null;
const load = () => busy ||= F.getJSON('offseason.json').then(d => { O = d || null; if (/^#(offseason|ts-)/.test(location.hash)) F.route(true); });
const m$ = v => v == null ? '–' : v >= 1 ? `$${F.f1(v)}M` : `$${Math.round(v * 1000)}K`;
const pl = (id, name) => F.D.P[id] ? F.pLink(F.D.P[id]) : esc(name);
const status = x => x[7] ? (x[7] === x[3] ? `<b class="good">Re-signed</b> <span class="small">${x[8]} yr${x[8] > 1 ? 's' : ''}, ${m$(x[9])}</span>` : `<b>Signed with ${F.tLink(x[7])}</b> <span class="small">${x[8]} yr${x[8] > 1 ? 's' : ''}, ${m$(x[9])}</span>`) : '<span class="mute">Unsigned</span>';
function capRows() {
  const fa = {}; O.fa.forEach(x => { if (x[3]) (fa[x[3]] ||= []).push(x); });
  return F.D.teams.map(t => ({ t, com: O.teams[t.id] || 0, room: O.cap.value - (O.teams[t.id] || 0), n: (O.deals[t.id] || []).filter(d => d[3] > O.season).length, fa: (fa[t.id] || []).filter(x => !x[7]) }));
}
const capNote = () => `Committed: next year's cap numbers on current contracts, from OverTheCap.com. Room is against ${O.cap.est ? `an estimated ${O.next} cap of ${m$(O.cap.value)} (${O.season}'s was ${m$(O.cap.now)}; the league sets the real number in late February)` : `the ${O.next} cap of ${m$(O.cap.value)}`}. It leaves out dead money, money carried over from this year, and the rookie class, and every contract counts (in the offseason only the top 51 do), so treat it as a rough guide.`;

function hub() {
  const keyLinks = `<p class="mt pl-links"><a class="btn" href="#needs"><span class="bi" aria-hidden="true">🧩</span>Team needs</a> <a class="btn" href="#nfldraft"><span class="bi" aria-hidden="true">🎓</span>${O.next} NFL Draft</a> <a class="btn" href="#pickvalue"><span class="bi" aria-hidden="true">💱</span>Draft pick value chart</a> <a class="btn" href="#sos"><span class="bi" aria-hidden="true">🗓️</span>${O.next} schedule strength</a> <a class="btn" href="#news"><span class="bi" aria-hidden="true">📰</span>Player news</a></p>`;
  let body = '';
  if (S.view === 'fa') {
    let rows = O.fa.filter(x => (S.pos === 'ALL' || GRP[x[2]] === S.pos) && (!x[3] || F.tfOk(x[3])) && (S.st === 'all' || (S.st === 'signed') === !!x[7]));
    rows = rows.slice().sort(S.sort === 'fant' ? (a, b) => (F.D.P[b[0]] ? F.ppg(F.D.P[b[0]]) : -1) - (F.D.P[a[0]] ? F.ppg(F.D.P[a[0]]) : -1) : S.sort === 'age' ? (a, b) => (a[6] ?? 99) - (b[6] ?? 99) : (a, b) => (b[4] || 0) - (a[4] || 0));
    const signed = O.fa.filter(x => x[7]).length;
    body = `<div class="card flush scroll"><h2>${O.next} free agents${S.pos !== 'ALL' ? ': ' + esc(S.pos) : ''}</h2><table><thead><tr><th>#</th><th class="l stk">Player</th><th>Pos</th><th class="l">${O.season} team</th><th>Age</th><th>Last deal a year</th><th class="l">Status</th></tr></thead><tbody>
      ${rows.slice(0, S.more ? 400 : 100).map((x, i) => `<tr class="${F.follow.has(x[0]) ? 'me' : ''}"><td>${i + 1}</td><td class="l stk">${pl(x[0], x[1])}</td><td>${esc(x[2])}</td><td class="l">${x[3] ? F.tLink(x[3]) : '–'}</td><td>${x[6] ?? '–'}</td><td>${m$(x[4])}</td><td class="l">${status(x)}</td></tr>`).join('') || '<tr><td colspan="7" class="mute">No free agents match.</td></tr>'}</tbody></table>
      ${rows.length > 100 ? `<p class="mt"><button class="btn" data-osmore="1">${S.more ? 'Show the top 100' : `Show more (${Math.min(400, rows.length)} of ${rows.length})`}</button></p>` : ''}<p class="note">Players whose contracts run out after the ${O.season} season, ${signed ? `${signed} signed so far` : 'none signed yet'}. Some will be re-signed or tagged before free agency opens in March, and a player on a cheap deal may be a restricted or exclusive-rights free agent his team can keep. Age is on September 1, ${O.next}, where known.</p></div>`;
  } else if (S.view === 'cap') {
    const rows = capRows().sort(S.capSort === 'fa' ? (a, b) => b.fa.length - a.fa.length : S.capSort === 'com' ? (a, b) => b.com - a.com : (a, b) => b.room - a.room);
    body = `<div class="card flush scroll"><h2>${O.next} cap room, estimated</h2><table><thead><tr><th>#</th><th class="l stk">Team</th><th>Committed</th><th>Room</th><th>Players under contract</th><th>Free agents</th><th class="l">Biggest free agent</th></tr></thead><tbody>
      ${rows.filter(r => F.tfOk(r.t.id)).map((r, i) => `<tr><td>${i + 1}</td><td class="l stk"><a href="#offseason-${esc(r.t.id)}">${F.tmb(r.t.id)}${esc(r.t.name)}</a></td><td>${m$(r.com)}</td><td class="${r.room < 0 ? 'bad' : r.room > 40 ? 'good' : ''}">${r.room < 0 ? '−' + m$(-r.room) : m$(r.room)}</td><td>${r.n}</td><td>${r.fa.length}</td><td class="l">${r.fa[0] ? `${pl(r.fa[0][0], r.fa[0][1])} <span class="mute small">${esc(r.fa[0][2])}, ${m$(r.fa[0][4])}</span>` : '–'}</td></tr>`).join('')}</tbody></table>
      <p class="note">${esc(capNote())} Teams over the cap get under it by releasing, restructuring, or extending players before the new league year.</p></div>`;
  }
  const ctl = `<div class="controls">${F.seg('osview', [['fa', 'Free agents'], ['cap', 'Cap room']], S.view, 'View')}${S.view === 'fa' ? F.seg('ospos', POSN, S.pos, 'Position') + F.seg('osst', [['all', 'Everyone'], ['open', 'Unsigned'], ['signed', 'Signed']], S.st, 'Status') + F.seg('ossort', [['apy', 'Last deal'], ['fant', 'Fantasy points'], ['age', 'Youngest']], S.sort, 'Sort') : F.seg('oscap', [['room', 'Most room'], ['com', 'Most committed'], ['fa', 'Most free agents']], S.capSort, 'Sort')}${F.tfPicker()}</div>`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#teams">← Teams</a><h1>Offseason hub</h1><p>${O.next} free agents and where they sign, every team's cap room, and how long each contract runs. Free agency opens in March with the new league year, and the draft follows in late April.</p>${keyLinks}</div></section>
  <section class="sec"><div class="wrap">${ctl}${body}<p class="note">Contract data from <a href="https://overthecap.com" rel="noopener">OverTheCap.com</a> via nflverse, refreshed every morning (last ${esc(O.built)}). Not official NFL data.</p></div></section>`;
}

function team(id) {
  const t = F.D.T[id]; if (!t) return F.notFound();
  const r = capRows().find(x => x.t.id === id), deals = O.deals[id] || [];
  const years = [...new Set(deals.map(d => d[3]))].sort((a, b) => a - b);
  const fa = O.fa.filter(x => x[3] === id);
  const yr = y => { const ds = deals.filter(d => d[3] === y); return `<div class="card flush scroll"><h2>${y === O.season ? `Free agents after ${y}` : `Signed through ${y}`} <span class="mute small">(${ds.length})</span></h2><table><thead><tr><th class="l stk">Player</th><th>Pos</th><th>A year</th><th>Guaranteed</th><th>${O.next} cap</th></tr></thead><tbody>${ds.map(d => `<tr><td class="l stk">${pl(d[0], d[1])}</td><td>${esc(d[2])}</td><td>${m$(d[4])}</td><td>${m$(d[5])}</td><td>${d[3] > O.season ? m$(d[6]) : '–'}</td></tr>`).join('')}</tbody></table></div>`; };
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#offseason">← Offseason hub</a><h1>${F.tmb(id)}${esc(t.name)}: offseason</h1><p>${fa.filter(x => !x[7]).length} players heading for free agency, ${m$(r.com)} already committed to ${O.next}, and an estimated ${r.room < 0 ? m$(-r.room) + ' over' : m$(r.room) + ' of room'}.</p>
    <p class="mt pl-links"><a class="btn" href="#t-${esc(id)}">${esc(t.name)} page</a> <a class="btn" href="#needs-${esc(id)}">Team needs</a></p></div></section>
  <section class="sec"><div class="wrap"><div class="stack">
    <div class="card"><div class="kv"><div><span>Committed to ${O.next}</span><b>${m$(r.com)}</b></div><div><span>Cap room${O.cap.est ? ', estimated' : ''}</span><b class="${r.room < 0 ? 'bad' : ''}">${r.room < 0 ? '−' + m$(-r.room) : m$(r.room)}</b></div><div><span>Under contract for ${O.next}</span><b>${r.n}</b></div><div><span>Free agents to be</span><b>${fa.filter(x => !x[7]).length}</b></div></div><p class="note">${esc(capNote())}</p></div>
    ${fa.some(x => x[7]) ? `<div class="card flush scroll"><h2>Signed so far</h2><table><thead><tr><th class="l stk">Player</th><th>Pos</th><th class="l">Status</th></tr></thead><tbody>${fa.filter(x => x[7]).map(x => `<tr><td class="l stk">${pl(x[0], x[1])}</td><td>${esc(x[2])}</td><td class="l">${status(x)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${years.map(yr).join('')}
  </div><p class="note">Contract data from <a href="https://overthecap.com" rel="noopener">OverTheCap.com</a> via nflverse. A year: average a season over the whole contract. Players who already signed elsewhere are listed under their new team once OverTheCap moves them.</p></div></section>`;
}
function view(h) {
  if (!O) { load(); return F.loadingHTML('Loading contracts…'); }
  return h.startsWith('offseason-') ? team(h.slice(10).toUpperCase()) : hub();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-osview],[data-ospos],[data-osst],[data-ossort],[data-oscap],[data-osmore]'); if (!b) return;
  const d = b.dataset;
  if (d.osmore) S.more = !S.more; else if (d.osview) S.view = d.osview; else if (d.ospos) S.pos = d.ospos; else if (d.osst) S.st = d.osst; else if (d.ossort) S.sort = d.ossort; else S.capSort = d.oscap;
  F.route(true);
});
// team pages: a small offseason card
(F.slots.team ||= []).push(t => {
  if (!O) { load(); return ''; }
  const r = capRows().find(x => x.t.id === t.id); if (!r) return '';
  return `<div class="card"><div class="head"><h2>Offseason outlook</h2><a class="more" href="#offseason-${esc(t.id)}">Contracts and free agents</a></div><div class="kv"><div><span>${O.next} cap room${O.cap.est ? ', est.' : ''}</span><b class="${r.room < 0 ? 'bad' : ''}">${r.room < 0 ? '−' + m$(-r.room) : m$(r.room)}</b></div><div><span>Free agents to be</span><b>${r.fa.length}</b></div><div><span>Biggest</span><b>${r.fa[0] ? pl(r.fa[0][0], r.fa[0][1]) : '–'}</b><small>${r.fa[0] ? esc(r.fa[0][2]) : ''}</small></div></div></div>`;
});
// a finished season: cap numbers and contracts aren't kept for past years, so this is the draft that followed
(F.slots.teamPast ||= []).push(p => p.t.draft.length ? `<div class="card"><h2>${p.y + 1} draft picks</h2><p class="mute small">Who the ${esc(p.name)} drafted after this season.</p>
  <div class="scroll"><table><thead><tr><th>Round</th><th>Pick</th><th class="l">Player</th><th>Pos</th><th class="l">College</th></tr></thead><tbody>${p.t.draft.map(([r, n, id, name, pos, col, page]) => `<tr><td>${r}</td><td>${n}</td><td class="l">${F.D.P[id] ? F.pLink(F.D.P[id]) : page ? `<a href="#c-${esc(id)}">${F.nm(name)}</a>` : F.nm(name)}</td><td>${esc(pos)}</td><td class="l">${esc(col)}</td></tr>`).join('')}</tbody></table></div></div>` : '');
F.pages.push({ id: 'offseason', match: h => h === 'offseason' || h.startsWith('offseason-'), nav: 'teams', view });
F.search.push(q => /offseason|free agen|cap space|cap room|salary cap|contract/.test(q) ? [{ href: '#offseason', l: 'Offseason hub', s: 'Free agents, cap room, and contracts' }] : []);
}
