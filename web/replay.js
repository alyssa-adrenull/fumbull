/* Game replay (game centre, 'gameReplay' slot): step through every play of a finished game on a field diagram:
   line of scrimmage, first-down line, the yards gained, down and distance, score, and win probability.
   Built from the play-by-play already in data/games/week-NN.json (nflverse). Buttons, a slider, the arrow keys,
   "Next score" and autoplay. The away team defends the left end zone, the home team the right one, all game.
   Live games ('gameLive' slot) get the same field with the ball where it is now, from data/live.json: BALLDONTLIE
   play by play when there is any, else ESPN's public scoreboard ("sit"), redrawn every 15 seconds with the page. */
{
const F = window.Fumbull, { esc } = F;
const G = {}, POSI = {};
let timer = null;
const col = id => F.teamColor ? F.teamColor(id) : '#1E6C7B';
const ink = id => F.teamInk ? F.teamInk(id) : '#fff';
const plays = g => g._rp ||= g.plays.filter(x => x[6] && x[10]);
const scoring = x => /touchdown|field goal is good|safety/i.test(x[10]) && !/no good|nullified|reversed/i.test(x[10]);
const spot = (yl, pos, opp) => yl == null ? '' : yl === 50 ? 'midfield' : yl > 50 ? `${pos} ${100 - yl}` : `${opp} ${yl}`;
const dd = (d, t) => d ? `${['', '1st', '2nd', '3rd', '4th'][d]} & ${t}` : '';
const X = y => 100 + Math.max(-9, Math.min(109, y)) * 10; // yards from the left goal line to SVG x

function field(g, x, rz) {
  const A = g.away, H = g.home, P = x[2], home = P === H, dir = home ? -1 : 1;
  const los = x[5] == null ? null : home ? x[5] : 100 - x[5];
  const fd = los != null && x[3] && x[4] ? los + dir * x[4] : null;
  const end = los != null && x[7] ? los + dir * x[7] : null;
  const lines = Array.from({ length: 9 }, (_, i) => (i + 1) * 10).map(y => `<line x1="${X(y)}" y1="8" x2="${X(y)}" y2="152" class="yl"/><text x="${X(y)}" y="146" class="yn">${y <= 50 ? y : 100 - y}</text>`).join('');
  const hash = Array.from({ length: 99 }, (_, i) => i + 1).filter(y => y % 10).map(y => `<line x1="${X(y)}" y1="58" x2="${X(y)}" y2="64" class="hm"/><line x1="${X(y)}" y1="96" x2="${X(y)}" y2="102" class="hm"/>`).join('');
  return `<svg class="rp-field" viewBox="0 0 1200 160" role="img" aria-label="${esc(P || '')} ball${los != null ? ' at ' + spot(x[5], P, P === H ? A : H) : ''}">
    <rect x="0" y="0" width="1200" height="160" rx="8" class="turf"/>
    <rect x="0" y="0" width="100" height="160" rx="8" fill="${col(A)}"/><rect x="1100" y="0" width="100" height="160" rx="8" fill="${col(H)}"/>
    <text x="50" y="86" class="ez" fill="${ink(A)}" transform="rotate(-90 50 80)">${esc(A)}</text><text x="1150" y="86" class="ez" fill="${ink(H)}" transform="rotate(90 1150 80)">${esc(H)}</text>
    ${rz ? `<rect x="${home ? X(0) : X(80)}" y="0" width="200" height="160" class="rzone"/>` : ''}${lines}${hash}<line x1="${X(0)}" y1="0" x2="${X(0)}" y2="160" class="gl"/><line x1="${X(100)}" y1="0" x2="${X(100)}" y2="160" class="gl"/>
    ${fd != null && fd > 0 && fd < 100 ? `<line x1="${X(fd)}" y1="8" x2="${X(fd)}" y2="152" class="fdl"/>` : ''}
    ${los != null ? `<line x1="${X(los)}" y1="8" x2="${X(los)}" y2="152" class="los"/>` : ''}
    ${end != null && end !== los ? `<line x1="${X(los)}" y1="80" x2="${X(end)}" y2="80" class="gain ${x[7] < 0 ? 'neg' : ''}" marker-end="url(#rp-arrow)"/>` : ''}
    <defs><marker id="rp-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="arrowhead"/></marker></defs>
    ${los != null ? `<ellipse cx="${X(los)}" cy="80" rx="13" ry="8" class="ball"/><line x1="${X(los) - 5}" y1="80" x2="${X(los) + 5}" y2="80" class="lace"/>` : ''}
  </svg>`;
}

function inner(gid) {
  const g = G[gid], ps = plays(g), i = Math.max(0, Math.min(ps.length - 1, POSI[gid] || 0)), x = ps[i], A = g.away, H = g.home;
  const opp = x[2] === H ? A : H, q = x[0] > 4 ? 'OT' : 'Q' + x[0];
  const wp = x[9] != null ? Math.round(x[9] * 100) : null;
  const sit = [dd(x[3], x[4]), x[5] != null && x[3] ? 'at ' + spot(x[5], x[2], opp) : ''].filter(Boolean).join(' ');
  return `<div class="rp-board"><div class="rp-team"><i data-s="background:${col(A)}"></i>${esc(A)} <b>${x[12]}</b></div>
      <div class="rp-mid"><b>${q} ${esc(x[1])}</b><span>${esc(x[2] || '')} ball${sit ? ' · ' + esc(sit) : ''}</span></div>
      <div class="rp-team r"><b>${x[11]}</b> ${esc(H)}<i data-s="background:${col(H)}"></i></div></div>
    ${field(g, x)}
    <p class="rp-desc${scoring(x) ? ' sc' : ''}" aria-live="polite">${scoring(x) ? '<span class="pill good">Score</span> ' : ''}${esc(x[10])}</p>
    <p class="small mute">Play ${i + 1} of ${ps.length}${x[7] ? ` · ${x[7] > 0 ? '+' : ''}${x[7]} yards` : ''}${x[8] ? ` · EPA ${F.sgn(x[8], 1)}` : ''}${wp != null ? ` · ${esc(H)} win chance ${wp}%` : ''}</p>
    <div class="rp-ctl"><button class="btn sm" data-rp="first" aria-label="First play">⏮</button><button class="btn sm" data-rp="prev">◀ Prev</button>
      <button class="btn sm" data-rp="play" aria-pressed="${!!timer}">${timer ? '⏸ Pause' : '▶ Play'}</button><button class="btn sm" data-rp="next">Next ▶</button>
      <button class="btn sm" data-rp="score">Next score ⏭</button>
      <label class="rp-range"><span class="vh">Jump to play</span><input type="range" min="1" max="${ps.length}" value="${i + 1}" data-rpr></label></div>`;
}
const draw = gid => { const el = document.querySelector(`[data-rpgid="${gid}"] .rp-in`); if (el) el.innerHTML = inner(gid); return !!el; };
const stop = () => { clearInterval(timer); timer = null; };

F.slots.gameReplay = [(g, A, H) => {
  if (!g?.plays?.length) return '';
  G[g.id] = g; if (POSI[g.id] == null) POSI[g.id] = 0; stop();
  return `<section class="sec"><div class="wrap"><div class="card rp" data-rpgid="${esc(g.id)}" tabindex="-1"><div class="head"><h2>Replay the game</h2><span class="mute small">Arrow keys work too</span></div><div class="rp-in">${inner(g.id)}</div>
    <p class="note">Every play from the nflverse play-by-play. ${esc(A)} defends the left end zone and ${esc(H)} the right one all game. Solid line: line of scrimmage. Yellow line: first down. Arrow: yards gained.</p></div></div></section>`;
}];

// Live: the current line of scrimmage, first-down line, and latest play. Down and distance come from the "2nd & 6"
// text both live sources send; "& Goal" means the distance is the yards left to the end zone.
// Breaks: halftime is about 13 minutes and the break between quarters about 2, counted from when the server first saw it.
const BRK = { half: 780, end1: 120, end2: 780, end3: 120, end4: 120 };
const brkTxt = (k, since) => {
  const left = Math.round((BRK[k] || 120) - (Date.now() - Date.parse(since)) / 1000), next = k === 'half' || k === 'end2' ? 'Second half' : k === 'end4' ? 'Overtime' : `${F.ord ? F.ord(+k.slice(3) + 1) : ''} quarter`;
  return left > 0 ? `${next} in about ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : `${next} starting soon`;
};
setInterval(() => document.querySelectorAll('[data-brk]').forEach(el => { el.textContent = brkTxt(el.dataset.brk, el.dataset.since); }), 1000);
function breakCard(L, A, H, o = {}) {
  const k = L.brk.k, title = k === 'half' || k === 'end2' ? 'Halftime' : k === 'end4' ? 'End of regulation' : `End of the ${F.ord ? F.ord(+k.slice(3)) : ''} quarter`;
  const cd = L.brk.since && !isNaN(Date.parse(L.brk.since)) ? `<span class="rp-cd" data-brk="${esc(k)}" data-since="${esc(L.brk.since)}">${esc(brkTxt(k, L.brk.since))}</span>` : '';
  return `<div class="card rp rp-live"><div class="head">${o.head || '<h2>On the field</h2>'}<span class="live small">● ${esc(title)}</span></div>
    <div class="rp-board"><div class="rp-team"><i data-s="background:${col(A)}"></i>${esc(A)} <b>${L.as ?? ''}</b></div>
      <div class="rp-mid"><div class="rp-clock"><b>0:00</b><span>${k === 'half' || k === 'end2' ? 'Half' : k === 'end4' ? '4th' : esc(F.ord ? F.ord(+k.slice(3)) : '')}</span></div><b>${esc(title)}</b></div>
      <div class="rp-team r"><b>${L.hs ?? ''}</b> ${esc(H)}<i data-s="background:${col(H)}"></i></div></div>
    <div class="rp-wrap">${field({ away: A, home: H }, [L.q, '', null, null, null, null, null, null])}<div class="rp-over"><b>${esc(title)}</b>${cd}</div></div>
    <p class="note">The countdown is an estimate: halftime usually lasts about 13 minutes and the break between quarters about 2.</p></div>`;
}
// Scoreboard-style game clock from live.json (q, left); falls back to the status text. A snapshot, redrawn every 15 seconds.
const clock = L => {
  const q = L.q, t = L.left != null ? `${Math.floor(L.left / 60)}:${String(L.left % 60).padStart(2, '0')}` : null;
  if (!q || t == null) return `<div class="rp-clock"><b class="sm">${esc(F.liveTxt(L))}</b></div>`;
  return `<div class="rp-clock" aria-label="${esc(F.liveTxt(L))}"><b>${t}</b><span>${q > 4 ? 'OT' : esc(F.ord ? F.ord(q) : q)}</span></div>`;
};
// The live field card on its own (o.head replaces the "On the field" title, as on the Red Zone page), or ''.
function liveCard(gid, L, A, H, o = {}) {
  if (L.st === 'in_progress' && L.brk?.k) return breakCard(L, A, H, o);
  const d = L.st === 'in_progress' && (L.drive || L.sit);
  if (!d?.pos || (d.pos !== A && d.pos !== H)) return ''; // no spot (kickoffs, extra points): the field shows without the ball
  const m = /^\s*(\d)(?:st|nd|rd|th)\s*&\s*(goal|\d+)/i.exec(d.dd || ''), dn = m ? +m[1] : null, dist = m ? (/goal/i.test(m[2]) ? d.ytg : +m[2]) : null;
  const rz = F.redZone?.(L), last = d.plays?.[0], x = [L.q, '', d.pos, dn, dist, d.ytg, null, null];
  const ball = '<span class="rp-ball" title="Has the ball" aria-label="has the ball">🏈</span>';
  const to = i => d.to ? `<span class="rp-to" aria-label="${d.to[i]} timeouts left">${F.pips(d.to[i])}</span>` : '';
  return `<div class="card rp rp-live${rz ? ' rz' : ''}"><div class="head">${o.head || '<h2>On the field</h2>'}<span class="live small">● Live</span></div>
    <div class="rp-board"><div class="rp-team"><i data-s="background:${col(A)}"></i>${esc(A)} <b>${L.as ?? ''}</b>${to(0)}${d.pos === A ? ball : ''}</div>
      <div class="rp-mid">${clock(L)}<b>${esc(d.dd || `${d.pos} ball`)}</b>${d.dd ? `<span>${esc(d.pos)} ball${rz ? ' · <span class="rz-tag">red zone</span>' : ''}</span>` : ''}</div>
      <div class="rp-team r">${d.pos === H ? ball : ''}${to(1)}<b>${L.hs ?? ''}</b> ${esc(H)}<i data-s="background:${col(H)}"></i></div></div>
    ${field({ away: A, home: H }, x, rz)}
    ${last?.t ? `<p class="rp-desc${last.sc ? ' sc' : ''}">${last.sc ? '<span class="pill good">Score</span> ' : ''}<span class="mute small">Last play</span> ${esc(last.t)}</p>` : ''}
    <p class="note">The clock and field update every 15 seconds. ${esc(A)} defends the left end zone and ${esc(H)} the right one all game. Solid line: line of scrimmage. Yellow line: first down.${L.drive ? '' : ' Ball position from ESPN’s public scoreboard.'}</p></div>`;
}
const sec = c => c ? `<section class="sec"><div class="wrap">${c}</div></section>` : '';
F.slots.gameLive ||= [];
F.slots.gameLive.push((gid, L, A, H) => sec(liveCard(gid, L, A, H)));
F.liveField = F.slots.gameLive[F.slots.gameLive.length - 1]; // the college game page (cfb.js) draws the same live field
F.liveCard = liveCard; // the Red Zone page (redzone.js) lays several out side by side

const move = (gid, how) => {
  const ps = plays(G[gid]), i = POSI[gid] || 0;
  if (how === 'first') POSI[gid] = 0;
  else if (how === 'prev') POSI[gid] = Math.max(0, i - 1);
  else if (how === 'next') POSI[gid] = Math.min(ps.length - 1, i + 1);
  else if (how === 'score') { const j = ps.findIndex((x, k) => k > i && scoring(x)); POSI[gid] = j < 0 ? ps.length - 1 : j; }
  else if (how === 'play') {
    if (timer) stop();
    else timer = setInterval(() => { if ((POSI[gid] || 0) >= ps.length - 1 || !document.querySelector(`[data-rpgid="${gid}"]`)) { stop(); draw(gid); return; } POSI[gid]++; draw(gid); }, 1600);
  }
  draw(gid);
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-rp]'); if (!b) return;
  const gid = b.closest('[data-rpgid]').dataset.rpgid;
  if (b.dataset.rp !== 'play') stop();
  move(gid, b.dataset.rp);
  document.querySelector(`[data-rpgid="${gid}"] [data-rp="${b.dataset.rp}"]`)?.focus();
});
document.addEventListener('input', e => {
  if (!e.target.matches('[data-rpr]')) return;
  const gid = e.target.closest('[data-rpgid]').dataset.rpgid; stop(); POSI[gid] = +e.target.value - 1; draw(gid);
  document.querySelector(`[data-rpgid="${gid}"] [data-rpr]`)?.focus();
});
document.addEventListener('keydown', e => {
  const c = e.target.closest?.('[data-rpgid]'); if (!c || e.target.matches('[data-rpr]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault(); stop(); move(c.dataset.rpgid, e.key === 'ArrowLeft' ? 'prev' : 'next');
  c.querySelector(`[data-rp="${e.key === 'ArrowLeft' ? 'prev' : 'next'}"]`)?.focus();
});
window.addEventListener('hashchange', stop);
F.search.push(q => /replay|play by play|rewatch/.test(q) ? [{ href: '#games', l: 'Game replays', s: 'Open any finished game and step through every play' }] : []);
}
