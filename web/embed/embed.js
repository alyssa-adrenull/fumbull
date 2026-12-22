/* Fumbull embed cards. Other sites show these in an iframe:
     /embed/?p=<player id>   season card for a player: fantasy points, key stats, points by week
     /embed/?g=<game id>     score card for a game, past seasons too (live score during the game, refreshed every 30 seconds)
     /embed/?t=<team>        team card: record, division place, recent results, next game
   Options: &theme=light|dark (default: follows the reader's system), &fmt=ppr|half|std.
   The in-app builder is #embed (web/embedkit.js). Caddy lets only /embed/ be framed by other sites. */
(() => {
  // The CSP has no 'unsafe-inline' for styles, so templates write data-s and this applies it via the CSSOM.
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) for (const x of [n, ...n.querySelectorAll('[data-s]')]) if (x.hasAttribute('data-s')) { x.style.cssText = x.getAttribute('data-s'); x.removeAttribute('data-s'); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  const q = new URLSearchParams(location.search), el = document.getElementById('card');
  const theme = q.get('theme'); if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  const fmt = ['ppr', 'half', 'std'].includes(q.get('fmt')) ? q.get('fmt') : 'ppr', FMT = { ppr: 'PPR', half: 'Half PPR', std: 'Standard' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Fumbull's own team badge, as in web/app.js; the letters are drawn by CSS and hidden from screen readers
  const tmb = id => `<span class="tmb tmb-${esc(id)}" aria-hidden="true" data-t="${esc(id)}"></span>`;
  const get = n => fetch('/data/' + n, n === 'live.json' ? { cache: 'no-store' } : {}).then(r => r.ok ? r.json() : null).catch(() => null);
  const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const SITE = 'https://fumbull.com/';
  const link = (h, t) => `<a href="${SITE}#${esc(h)}" target="_blank" rel="noopener">${t}</a>`;
  const foot = (h, label) => `<div class="ec-foot"><a class="ec-brand" href="${SITE}" target="_blank" rel="noopener"><img src="/icon-192.png" alt=""><span class="ec-wm">fumbu<span>ll</span></span></a>${link(h, esc(label))}</div>`;
  const fail = m => { el.innerHTML = `<p class="ec-err">${esc(m)}</p>${foot('home', 'Open Fumbull')}`; };
  const sum = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
  const rec = t => `${t.w}-${t.l}${t.t ? '-' + t.t : ''}`;
  const date = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };

  async function player(id) {
    const [ps, meta] = await Promise.all([get('players.json'), get('meta.json')]);
    const p = (ps || []).find(x => x.id === id); if (!p) return fail('Player not found.');
    const w = p.wk, tot = sum(w, fmt), g = w.length, rank = ps.filter(x => x.pos === p.pos).sort((a, b) => sum(b.wk, fmt) - sum(a.wk, fmt)).indexOf(p) + 1;
    const tiles = p.pos === 'QB' ? [['Pass yds', sum(w, 'pyd')], ['Pass TD', sum(w, 'ptd')], ['Rush yds', sum(w, 'ryd')]]
      : p.pos === 'RB' ? [['Rush yds', sum(w, 'ryd')], ['Rush TD', sum(w, 'rtd')], ['Rec', sum(w, 'rec')]]
      : ['WR', 'TE'].includes(p.pos) ? [['Rec', sum(w, 'rec')], ['Rec yds', sum(w, 'yd')], ['Rec TD', sum(w, 'td')]]
      : [['Games', g], ['Per game', f1(tot / Math.max(1, g))], [p.pos + ' rank', rank]];
    const last = meta?.lastWeek || Math.max(0, ...w.map(x => x.wk)), byWk = Object.fromEntries(w.map(x => [x.wk, x[fmt] || 0])), mx = Math.max(1, ...Object.values(byWk));
    document.title = `${p.name} · Fumbull`;
    el.innerHTML = `<div class="ec-top">${p.team ? tmb(p.team) : `<div class="ec-av" aria-hidden="true">${esc(p.name.split(' ').map(x => x[0]).slice(0, 2).join(''))}</div>`}<div><h1>${link('p-' + p.id, esc(p.name))}</h1><div class="ec-sub">${esc(p.pos)} · ${esc(p.team)} · ${meta?.season || ''} season, ${g} game${g === 1 ? '' : 's'}</div></div></div>
      <div class="ec-tiles"><div class="hi"><b>${f1(tot)}</b><span>${FMT[fmt]} pts</span></div>${tiles.map(([l, v]) => `<div><b>${typeof v === 'number' ? v.toLocaleString() : esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
      <div class="ec-bars" role="img" aria-label="Fantasy points by week">${Array.from({ length: last }, (_, i) => { const v = byWk[i + 1]; return `<i class="${v == null ? 'no' : ''}" data-s="height:${v == null ? 3 : Math.max(3, v / mx * 42)}px" title="Week ${i + 1}: ${v == null ? 'no game' : f1(v)}"></i>`; }).join('')}</div>
      <div class="ec-cap">Points by week · ${f1(tot / Math.max(1, g))} a game · ${esc(p.pos)}${rank} in ${FMT[fmt]}</div>${foot('p-' + p.id, 'Full stats')}`;
  }

  let timer = 0;
  // a game from a past season: its score and both teams' final records that season
  async function pastGame(gid) {
    const [y, , away, home] = gid.split('_'), [s, w] = await Promise.all([get(`history/season-${y}.json`), get(`history/weeks-${y}.json`)]);
    const T = Object.fromEntries((s?.teams || []).map(t => [t.id, t])), wk = w?.weeks.find(x => x.games.some(g => g.gid === gid)), g = wk?.games.find(x => x.gid === gid);
    if (!g || !T[away] || !T[home]) return fail('Game not found.');
    const row = (t, s, o) => `<div class="ec-row ${s > o ? 'win' : s < o ? 'lose' : ''}">${`<span class="tmb tmb-${esc(t.fr)}" aria-hidden="true" data-t="${esc(t.id)}"></span>`}<div class="n">${link(`ts-${t.id}-${y}`, esc(t.name))}<small>${rec(t)}</small></div><b>${s}</b></div>`;
    const round = { WC: 'Wild card round', DIV: 'Divisional round', CON: 'Conference title game', SB: 'Super Bowl' }[wk.kind] || `Week ${wk.wk}`;
    document.title = `${away} at ${home}, ${y} · Fumbull`;
    el.innerHTML = `<div class="ec-game">${row(T[away], g.as, g.hs)}${row(T[home], g.hs, g.as)}</div><div class="ec-st">${round}, ${y} season · Final${g.ot ? ' (OT)' : ''}</div>${foot('hg-' + gid.replace(/_/g, '-'), 'Game centre')}`;
  }
  async function game(gid) {
    const [ts, live] = await Promise.all([get('teams.json'), get('live.json')]);
    const T = Object.fromEntries((ts || []).map(t => [t.id, t]));
    const [, wk, away, home] = gid.split('_'), H = T[home], A = T[away];
    let g = H?.games.find(x => x.gid === gid);
    if (!g && +wk > 18) { // this season's playoff games are in their own list
      const r = (await get('po.json') || []).find(x => x[1] === gid);
      if (r) g = { gid, date: r[2], ...(r[7] != null ? { pf: r[7], pa: r[6], res: 1 } : {}) };
    }
    if (!g || !A) return pastGame(gid);
    const L = g.res == null && live?.games?.[gid], on = L && L.st !== 'scheduled' && L.hs != null;
    const hs = g.res != null ? g.pf : on ? L.hs : null, as = g.res != null ? g.pa : on ? L.as : null;
    const st = g.res != null ? 'Final' : on ? (L.st === 'final' ? 'Final' : `<span class="live">● Live</span> ${esc(L.status || '')}`) : `${date(g.date)}${g.time ? ', ' + esc(g.time) : ''}`;
    const row = (t, s, o) => `<div class="ec-row ${s != null && o != null ? (s > o ? 'win' : s < o ? 'lose' : '') : ''}">${tmb(t.id)}<div class="n">${link('t-' + t.id, esc(t.name))}<small>${rec(t)}</small></div><b>${s ?? ''}</b></div>`;
    document.title = `${A.id} at ${H.id} · Fumbull`;
    el.innerHTML = `<div class="ec-game">${row(A, as, hs)}${row(H, hs, as)}</div><div class="ec-st">${{ 19: 'Wild card round', 20: 'Divisional round', 21: 'Conference title game', 22: 'Super Bowl' }[+wk] || `Week ${+wk}`} · ${st}</div>${foot('g-' + gid.replace(/_/g, '-'), 'Game centre')}`;
    clearTimeout(timer); if (on && L.st === 'in_progress') timer = setTimeout(() => game(gid), 30000);
  }

  async function team(id) {
    const ts = await get('teams.json'), t = (ts || []).find(x => x.id === id); if (!t) return fail('Team not found.');
    const div = ts.filter(x => x.conf === t.conf && x.div === t.div).sort((a, b) => b.w - a.w || a.l - b.l), rk = div.indexOf(t) + 1;
    const played = t.games.filter(g => g.res != null), nx = t.games.find(g => g.res == null);
    const ord = n => n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n] || 'th'); // division places only go to 4
    document.title = `${t.name} · Fumbull`;
    el.innerHTML = `<div class="ec-top">${tmb(t.id)}<div><h1>${link('t-' + t.id, esc(t.name))}</h1><div class="ec-sub">${rec(t)} · ${ord(rk)} in the ${esc(t.conf)} ${esc(t.div)}</div></div></div>
      <div class="ec-tiles"><div class="hi"><b>${rec(t)}</b><span>Record</span></div><div><b>${(t.pf / Math.max(1, played.length)).toFixed(1)}</b><span>Pts for/g</span></div><div><b>${(t.pa / Math.max(1, played.length)).toFixed(1)}</b><span>Pts vs/g</span></div><div><b>${t.pf - t.pa > 0 ? '+' : ''}${t.pf - t.pa}</b><span>Diff</span></div></div>
      <div class="ec-strip" aria-label="Last five games">${played.slice(-5).map(g => `<span class="${g.res}">${g.res} ${g.home ? 'vs' : '@'} ${esc(g.opp)} ${g.pf}-${g.pa}</span>`).join('')}</div>
      ${nx ? `<div class="ec-st">Next: week ${nx.wk} ${nx.home ? 'vs' : '@'} ${esc(nx.opp)}, ${date(nx.date)}</div>` : ''}${foot('t-' + t.id, 'Team page')}`;
  }

  const p = q.get('p'), g = q.get('g'), t = q.get('t');
  (p && /^[\w-]{3,24}$/.test(p) ? player(p) : g && /^\d{4}_\d{2}_[A-Z]{2,3}_[A-Z]{2,3}$/.test(g) ? game(g) : t && /^[A-Z]{2,3}$/.test(t) ? team(t) : Promise.resolve(fail('Pick a player, game, or team on fumbull.com/#embed.')))
    .catch(() => fail('Couldn\'t load this card.'));
})();
