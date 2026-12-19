/* Player news feed (#news, plus a "Latest news" card on player pages and a line in your alerts):
   injury report listings, depth chart moves, and roster moves (new team, injured reserve, released) for the
   players you follow, your Sleeper roster, or everyone. data/news.json comes from scripts/build_news.py
   (nflverse depth charts, injury reports, and weekly rosters), rebuilt with the daily data refresh.
   What's new since your last visit is marked; the date of that visit is kept in this browser (fumbull.newsseen). */
{
const F = window.Fumbull, { esc } = F;
const KIND = { inj: ['Injury report', '🩹'], depth: ['Depth chart', '📋'], move: ['Roster move', '🔁'] };
const S = { who: null, kind: 'all', pos: 'ALL', seen: F.store.get('newsseen', null), seenNow: null };
let N = null, busy = null;
const load = () => busy ||= F.getJSON('news.json').then(d => { N = d || { ev: [] }; if (/^#?(news|p-|home)/.test(location.hash || '#home')) F.route(true); });
const dayTxt = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const item = (e, { name = true, fresh = false } = {}) => {
  const p = F.D.P[e[1]], [label, icon] = KIND[e[2]] || ['News', '•'];
  return `<li class="nw-i nw-${e[2]}"><span class="nw-k" aria-hidden="true">${icon}</span><div>${name && p ? `${F.pLink(p)} <span class="mute small">${esc(p.pos)}, ${esc(p.team)}</span>${F.injPill(p)} ` : ''}${fresh ? '<span class="pill q">New</span> ' : ''}<span>${esc(e[3])}</span><small class="mute"> · ${esc(label)}</small></div></li>`;
};
function mineIds() {
  const s = F.slState(); if (!s?.mine) return [];
  return s.ids(s.mine);
}

function view() {
  if (!N) { load(); return F.loadingHTML('Loading player news…'); }
  const fol = [...F.follow], sl = F.SL ? mineIds() : [];
  if (F.SL) F.slEnsure();
  const who = S.who || (fol.length ? 'follow' : sl.length ? 'sleeper' : 'all');
  const ids = who === 'follow' ? new Set(fol) : who === 'sleeper' ? new Set(sl) : null;
  // the first time the page opens in a visit, remember where "new" starts, then move the marker on
  if (S.seenNow == null) { S.seenNow = S.seen || ''; const top = N.ev[0]?.[0]; if (top) F.store.set('newsseen', top); }
  let ev = N.ev.filter(e => (!ids || ids.has(e[1])) && F.D.P[e[1]]);
  if (S.kind !== 'all') ev = ev.filter(e => e[2] === S.kind);
  if (S.pos !== 'ALL') ev = ev.filter(e => F.D.P[e[1]].pos === S.pos);
  if (!ids) ev = ev.filter(e => F.tfOk ? F.tfOk(F.D.P[e[1]].team) : true);
  const shown = ev.slice(0, 300), days = [];
  for (const e of shown) { if (days[days.length - 1]?.d !== e[0]) days.push({ d: e[0], ev: [] }); days[days.length - 1].ev.push(e); }
  const nNew = ev.filter(e => S.seenNow && e[0] > S.seenNow).length;
  const whoOpts = [['follow', `Players I follow (${fol.length})`], ...(F.SL ? [['sleeper', 'My Sleeper roster']] : []), ['all', 'All players']];
  const emptyMsg = who === 'follow' && !fol.length ? F.empty('You don\'t follow anyone yet', 'Tap ☆ Follow on any player page and their injury, depth chart, and roster news shows up here.', '<a class="btn" href="#players">Browse players</a>')
    : who === 'sleeper' && !sl.length ? F.empty('Your Sleeper roster is loading', 'Give it a second, or link your league from the Fantasy hub.', '<a class="btn" href="#fantasy">Fantasy hub</a>')
    : F.empty('No news for this pick', 'Nothing in the last ten weeks matches. Try another filter.', '');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#players">← Players</a><h1>Player news</h1><p>Injury reports, depth chart moves, and roster moves for ${who === 'follow' ? 'the players you follow' : who === 'sleeper' ? 'your Sleeper roster' : 'every fantasy-relevant player'}, newest first.${nNew ? ` <b>${nNew} new</b> since your last visit.` : ''}</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls">${F.seg('nwwho', whoOpts, who, 'Whose news')}${F.seg('nwkind', [['all', 'Everything'], ['inj', 'Injuries'], ['depth', 'Depth charts'], ['move', 'Roster moves']], S.kind, 'Kind')}${F.seg('nwpos', ['ALL', 'QB', 'RB', 'WR', 'TE', 'K'], S.pos, 'Position')}${!ids && F.tfPicker ? F.tfPicker() : ''}</div>
    ${days.length ? `<div class="stack">${days.map(d => `<div class="card"><h2>${esc(dayTxt(d.d))}</h2><ul class="nwl">${d.ev.map(e => item(e, { fresh: S.seenNow && e[0] > S.seenNow })).join('')}</ul></div>`).join('')}</div>` : emptyMsg}
    <p class="note">From nflverse's depth charts (checked twice a day), weekly injury reports, and weekly rosters, refreshed every morning. Depth chart moves only count when a player becomes or stops being a starter or backup (1st or 2nd at his position), and a move that flips straight back the next day is left out. Injury listings are dated the Friday before the game and roster moves the Wednesday of that week, since the source doesn't date them. Not official NFL news.</p>
  </div></section>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-nwwho],[data-nwkind],[data-nwpos]'); if (!b) return;
  const d = b.dataset;
  if (d.nwwho) S.who = d.nwwho; else if (d.nwkind) S.kind = d.nwkind; else S.pos = d.nwpos;
  F.route(true);
});
// player pages: the latest five items
(F.slots.player ||= []).push(p => {
  if (!N) { load(); return ''; }
  const ev = N.ev.filter(e => e[1] === p.id).slice(0, 5);
  if (!ev.length) return '';
  return `<div class="card"><div class="head"><h2>Latest news</h2><a class="more" href="#news">All player news</a></div><ul class="nwl">${ev.map(e => item(e, { name: false }).replace('<div>', `<div><small class="mute">${esc(new Date(e[0] + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</small> `)).join('')}</ul></div>`;
});
// home alerts card: a pointer to this week's news for followed players
(F.slots.alerts ||= []).push(() => {
  if (!N) { load(); return ''; }
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), n = N.ev.filter(e => F.follow.has(e[1]) && e[0] >= since).length;
  return n ? `<p class="small"><a href="#news">📰 ${n} news item${n > 1 ? 's' : ''} this week for players you follow</a></p>` : '';
});
F.pages.push({ id: 'news', match: h => h === 'news', nav: 'players', view });
F.search.push(q => /news|depth chart|injur|transaction|roster move|signed|released/.test(q) ? [{ href: '#news', l: 'Player news', s: 'Injuries, depth chart, and roster moves for your players' }] : []);
}
