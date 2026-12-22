/* Football bingo (#bingo, and #bingo-<game id with dashes> for one game): a 5 by 5 card for any NFL game this week.
   - The squares are in data/bingo-bank.json. "auto" squares mark themselves from data/bingo/<game id>.json, which the
     server works out from the play by play about every 45 seconds (scripts/bingo.py has the bank and the rules).
     "tap" squares are things to spot on the broadcast, tapped by hand.
   - Party card: dealt here, kept in this browser (fumbull.bingo), no account needed. Any square can be tapped, so it
     still works if the feed is slow. A new one can be dealt at any time.
   - Leaderboard card: dealt and scored by the accounts server (/api/bingo), one per person per game, squares that mark
     themselves only.
   Card squares are ids: "int", "sack.a" or "sack.h" (away or home team's copy), "~headset" (tap), "" (the free space). */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const LINES = [0, 1, 2, 3, 4].flatMap(i => [[0, 1, 2, 3, 4].map(k => i * 5 + k), [0, 1, 2, 3, 4].map(k => k * 5 + i)]).concat([[0, 6, 12, 18, 24], [4, 8, 12, 16, 20]]);
const MIX = { tv: [10, 5, 3, 6], auto: [14, 7, 3, 0] }; // easy, medium, hard, and broadcast squares on a party card
const S = { bank: null, by: {}, marks: {}, at: {}, srv: {}, board: {}, msg: '', sel: null, lg: F.store.get('acctLg', ''), busy: {} };
const DB = () => F.store.get('bingo', null) || { kind: 'party', tv: true, g: {} };
const put = d => { // the newest 40 games are kept
  const keys = Object.keys(d.g).sort((a, b) => (d.g[b].t || 0) - (d.g[a].t || 0));
  keys.slice(40).forEach(k => delete d.g[k]); F.store.set('bingo', d); };
const route = () => location.hash.slice(1).split('?')[0];
const RE = /^bingo-\d{4}-\d{2}-[A-Z]{2,3}-[A-Z]{2,3}$/;
const gidNow = () => RE.test(route()) ? route().slice(6).replace(/-/g, '_') : null;
const href = gid => '#bingo-' + gid.replace(/_/g, '-');
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();
const redraw = () => { if (/^bingo/.test(route())) F.route(true); };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const find = gid => F.allGames().find(g => g.gid === gid);
const started = g => !!F.liveOf(g) || g.res != null || !!g.ko && new Date(g.ko) <= new Date();
const isFinal = g => g.res != null || F.LIVE[g.gid]?.st === 'final';
const open = g => !isFinal(g) && (!g.ko || new Date(g.ko) - Date.now() < 8 * 864e5);

/* ---------- squares ---------- */
function text(id, g) {
  if (!id) return 'Free space';
  const [k, side] = id.split('.'), x = S.by[k]; if (!x) return 'Retired square';
  return x.t.replace('{T}', nick(side === 'a' ? g.awayT : g.homeT));
}
// Where the longest words may break, for narrow phone squares (browsers don't hyphenate capitalized words)
const SHY = new RegExp('(?<=\\b(?:touch(?=downs?)|quarter(?=backs?)|inter(?=cep|ference)|intercep(?=tion)|comple(?=tion|ment)|complemen(?=tary)|unneces(?=sary)|unsports(?=manlike)|cheer(?=leaders)|micro(?=phone)|measure(?=ment)|play(?=maker)|momen(?=tum)|announ(?=cers?)|commer(?=cial)|comman(?=ders)|bucca(?=neers)))', 'gi');
const soft = t => esc(t).replace(SHY, '&shy;');
function deal(tv) {
  const pool = shuffle(S.bank.auto.filter(x => x.o > 0).flatMap(x => x.team ? [{ id: x.id + '.a', f: x.f + 'a', k: x.k }, { id: x.id + '.h', f: x.f + 'h', k: x.k }] : [x]));
  const need = [...MIX[tv ? 'tv' : 'auto']], seen = new Set(), out = [];
  for (const x of pool) if (need[x.k] && !seen.has(x.f)) { seen.add(x.f); need[x.k]--; out.push(x.id); }
  shuffle([...S.bank.tap]).slice(0, need[3]).forEach(x => out.push('~' + x.id));
  shuffle(out); out.splice(12, 0, ''); return out;
}
// The party card for a game, dealt on the first look at a game that isn't over
function party(g) {
  const d = DB(); let c = d.g[g.gid];
  if (!c?.c && open(g)) { c = d.g[g.gid] = { ...c, c: deal(d.tv), m: [], t: Date.now() }; put(d); }
  return c?.c ? c : null;
}
const setParty = (gid, fn) => { const d = DB(); if (d.g[gid]) { fn(d.g[gid]); put(d); } };
// What a card looks like now: which squares are marked, when, and the finished lines
function state(card, gid, taps = []) {
  const hit = S.marks[gid]?.hit || DB().g[gid]?.h || {}, auto = card.map(id => id && hit[id] || null);
  const on = card.map((id, i) => !id || !!auto[i] || taps.includes(i)), lines = LINES.filter(l => l.every(i => on[i]));
  return { auto, on, lines, win: new Set(lines.flat()), n: on.filter(Boolean).length - 1 };
}
const toGo = st => Math.min(...LINES.map(l => l.filter(i => !st.on[i]).length)); // squares left on the closest line

/* ---------- loading ---------- */
const loadBank = () => S.busy.bank ||= F.getJSON('bingo-bank.json').then(b => { S.bank = b; if (b) { b.auto.forEach(x => { S.by[x.id] = x; }); b.tap.forEach(x => { S.by['~' + x.id] = x; }); } else S.busy.bank = null; });
async function loadMarks(gid) {
  S.at[gid] = Date.now();
  const j = await fetch(`data/bingo/${gid}.json`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!j) { S.marks[gid] ??= null; return false; }
  const was = S.marks[gid], ch = JSON.stringify(was?.hit) !== JSON.stringify(j.hit) || was?.st !== j.st;
  S.marks[gid] = j;
  if (j.st === 'final') setParty(gid, c => { if (c.c && !c.h) c.h = Object.fromEntries(c.c.filter(id => j.hit[id]).map(id => [id, j.hit[id]])); }); // the server drops old games' files
  return ch;
}
async function loadSrv(gid) {
  if (!A.named()) { S.srv[gid] = { who: '', card: null }; return; }
  try { S.srv[gid] = { who: A.me.user.name, card: (await A.api('bingo/card?gid=' + gid)).card, on: true }; }
  catch (e) { S.srv[gid] = { who: A.me.user.name, card: null, err: e.code === 404 ? 'Leaderboard cards aren\'t on yet. Party cards work now.' : e.message }; }
}
const bKey = gid => `${gid}|${S.lg}`;
async function loadBoard(gid) {
  if (!A.me?.leagues?.some(l => String(l.id) === S.lg)) S.lg = '';
  const q = [gid && 'gid=' + gid, S.lg && 'league=' + S.lg].filter(Boolean).join('&');
  try { S.board[bKey(gid)] = { at: Date.now(), ...await A.api('bingo/board' + (q ? '?' + q : '')) }; }
  catch (e) { S.board[bKey(gid)] = { at: Date.now(), err: e.code === 404 ? 'The leaderboard isn\'t on yet.' : 'The leaderboard didn\'t load. Reload the page to try again.' }; }
}
function need() {
  const gid = gidNow() || '', w = [];
  if (!S.bank) w.push(loadBank());
  if (gid && !(gid in S.marks)) w.push(loadMarks(gid));
  const srvOld = () => gid && S.srv[gid]?.who !== (A.me?.user?.name || ''), boardOld = () => !(Date.now() - (S.board[bKey(gid)]?.at || 0) < 60000);
  if (A.me === undefined || srvOld() || boardOld()) w.push(S.busy.srv ||= Promise.resolve(A.ensure()).then(() => Promise.all([srvOld() && loadSrv(gid), boardOld() && loadBoard(gid)])).finally(() => { S.busy.srv = null; }));
  return w.length ? Promise.all(w) : null;
}

/* ---------- the card ---------- */
const when = h => `${h[1] > 4 ? 'OT' : 'Q' + h[1]} ${h[2]}`;
const plain = t => t.length > 170 ? t.slice(0, 168).trimEnd() + '…' : t;
function grid(card, st, g, kind) {
  const cell = (id, i) => {
    const t = text(id, g), on = st.on[i], a = st.auto[i], tv = id[0] === '~';
    const cls = `bg-c${on ? ' on' : ''}${st.win.has(i) ? ' win' : ''}${id ? '' : ' free'}${tv ? ' tv' : ''}${S.sel === i ? ' sel' : ''}`;
    const how = !id ? 'free' : a ? `marked, ${when(a)}` : on ? 'marked by you' : 'not yet';
    return `<button type="button" class="${cls}" data-bgsq="${i}"${kind === 'party' && id && !a ? ` aria-pressed="${on}"` : ''} aria-label="${esc(`${t}, ${how}${st.win.has(i) ? ', part of a bingo' : ''}`)}">${id ? `<span>${soft(t)}</span>` : '<span class="bg-bull" aria-hidden="true">🐂</span><span>FREE</span>'}${on && id ? '<i aria-hidden="true">✓</i>' : tv ? '<i aria-hidden="true">👀</i>' : ''}</button>`; };
  return `<div class="bg-grid" role="group" aria-label="Bingo card, five rows of five">${card.map(cell).join('')}</div>`;
}
function detail(card, st, g, kind) {
  const i = S.sel; if (i == null) return kind === 'party' ? 'Tap a square to mark it yourself. Squares without 👀 also mark themselves.' : 'Every square marks itself. Tap a marked one to see the play.';
  const id = card[i], a = st.auto[i], t = `<b>${esc(text(id, g))}</b>`;
  if (!id) return `${t}: everyone gets this one.`;
  if (a) return `${t}, ${when(a)}. ${esc(plain(a[3]))}`;
  if (st.on[i]) return `${t}: marked by you. Tap again to clear it.`;
  const o = S.by[id.split('.')[0]]?.o;
  return `${t}: ${id[0] === '~' ? 'watch the broadcast for it.' : `not yet. It happens in about ${Math.round(o * 100)}% of games.`}`;
}
function log(card, st, g) {
  const rows = card.map((id, i) => st.auto[i] && [id, st.auto[i]]).filter(Boolean).sort((a, b) => b[1][0] - a[1][0]);
  if (!rows.length) return '';
  return `<div class="card"><h2>What marked your squares</h2><ol class="bg-log">${rows.map(([id, h]) => `<li><span class="mute small nw">${when(h)}</span><div><b>${esc(text(id, g))}</b><span class="mute small">${esc(plain(h[3]))}</span></div></li>`).join('')}</ol></div>`;
}
function cheer(gid, kind, n) { // once per new bingo
  const d = DB(), k = `${kind}n`, c = d.g[gid] ||= { c: null, m: [], t: Date.now() }, was = c[k] || 0;
  if (n === was) return; c[k] = n; put(d);
  if (n > was) { S.party = true; setTimeout(confetti); }
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'bg-conf'; box.setAttribute('aria-hidden', 'true');
  const col = ['#C9533A', '#1E6C7B', '#F4F2EC', '#E0B23C', '#5FB8C6'];
  document.body.append(box);
  for (let i = 0; i < 70; i++) {
    const s = document.createElement('i'), x = Math.random() * 100; s.style.left = x + '%'; s.style.background = col[i % 5];
    box.append(s);
    s.animate([{ transform: 'translateY(-10vh) rotate(0)' }, { transform: `translate(${(Math.random() - .5) * 160}px, 108vh) rotate(${360 + Math.random() * 720}deg)` }], { duration: 1800 + Math.random() * 1600, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.3,.7,1)', fill: 'both' });
  }
  setTimeout(() => box.remove(), 4200);
}

/* ---------- leaderboards ---------- */
function board(gid) {
  const B = S.board[bKey(gid)]; if (!B) return '';
  const lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg), title = `${lg ? esc(lg.name) + ': ' : ''}${gid ? 'this game' : 'the season'}`;
  if (B.err) return `<div class="card"><h2>Leaderboard</h2><p class="mute">${esc(B.err)}</p></div>`;
  const clock = s => s >= 3600 ? 'Overtime' : `Q${Math.min(4, Math.floor(Math.max(0, s - 1) / 900) + 1)} ${(l => `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')}`)(s ? 900 - (s - 1) % 900 - 1 : 900)}`;
  const rows = B.rows.map(r => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td class="l">${A.who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td>${gid
    ? `<td>${r.first == null ? '–' : clock(r.first)}</td><td>${r.lines}</td><td>${r.squares}</td>` : `<td><b>${r.won}</b></td><td>${r.games}</td><td>${r.lines}</td><td>${r.squares}</td>`}</tr>`).join('');
  return `<div class="card flush scroll"><h2>Leaderboard, ${title}</h2>${rows ? `<table><thead><tr><th>Rank</th><th class="l">Player</th>${gid ? '<th>First bingo</th><th>Bingos</th><th>Squares</th>' : '<th>Games won</th><th>Cards</th><th>Bingos</th><th>Squares</th>'}</tr></thead><tbody>${rows}</tbody></table>` : `<p class="mute">${gid ? 'No leaderboard cards for this game yet.' : 'No finished leaderboard cards yet.'}</p>`}
    ${B.you && !B.rows.some(r => r.me) ? `<p class="mute small">You: ${B.you.rank} of ${B.players}</p>` : ''}
    <p class="note">${gid ? 'The earliest bingo on the game clock ranks first, then the most squares.' : 'Ranked by games with a bingo, then total squares.'} Only leaderboard cards count, not party cards.</p></div>`;
}
const lgPick = () => A.named() && A.me.leagues.length ? `<label class="small">Leaderboard <select id="bg-lg">${A.leagueOpts(S.lg)}</select></label>` : '';

/* ---------- share card ---------- */
function shareCard(card, st, g) {
  const K = F.cardKit, L = F.liveOf(g), won = st.lines.length;
  return { title: 'My football bingo card', file: `fumbull-bingo-${g.awayT}-${g.homeT}.png`.toLowerCase(), draw(ctx, logo) {
    K.frame(ctx, logo, 'Football bingo');
    ctx.textAlign = 'left'; ctx.fillStyle = won ? K.SC.amberT : K.SC.cream;
    const head = won ? won > 1 ? `${won} bingos!` : 'BINGO!' : `${toGo(st)} square${toGo(st) === 1 ? '' : 's'} to go`;
    K.fit(ctx, head, 800, 92, K.RUB, 560, 40); ctx.fillText(head, 60, 250);
    const w = K.badge(ctx, g.awayT, 60, 296, 64); ctx.font = `700 26px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText('at', 60 + w + 16, 337); K.badge(ctx, g.homeT, 60 + w + 58, 296, 64);
    ctx.font = `600 28px ${K.INT}`; ctx.fillStyle = K.SC.cream;
    ctx.fillText(L ? `${nick(g.awayT)} ${L.as}, ${nick(g.homeT)} ${L.hs}` : F.wkName(g.wk, 1), 60, 412); ctx.fillText(`${st.n} of 24 squares marked`, 60, 452);
    ctx.font = `700 26px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText('Get a card: fumbull.com/#bingo', 60, 516);
    card.forEach((id, i) => { const x = 700 + i % 5 * 88, y = 130 + Math.floor(i / 5) * 84, win = st.win.has(i);
      ctx.beginPath(); ctx.roundRect(x, y, 80, 76, 12); ctx.fillStyle = win ? K.SC.amber : st.on[i] ? K.SC.teal : K.SC.card; ctx.fill();
      if (!st.on[i]) { ctx.strokeStyle = K.SC.line; ctx.lineWidth = 2; ctx.stroke(); }
      if (st.on[i]) { ctx.font = `800 36px ${K.INT}`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(id ? '✓' : '🐂', x + 40, y + 51); ctx.textAlign = 'left'; } });
  } };
}

/* ---------- pages ---------- */
const score = g => { const L = F.liveOf(g); return L ? `${F.liveTxt(L)}: ${nick(g.awayT)} ${L.as}, ${nick(g.homeT)} ${L.hs}` : g.res != null ? `Final: ${nick(g.awayT)} ${g.pa}, ${nick(g.homeT)} ${g.pf}` : g.ko ? F.koTxt(g) : F.dateTxt(g.date); };
function gameView() {
  const gid = gidNow(), g = find(gid); if (!g) return F.notFound();
  const d = DB(), kind = d.kind, srv = S.srv[gid], T = `${esc(nick(g.awayT))} ${g.wk === 22 ? 'vs.' : 'at'} ${esc(nick(g.homeT))}`, live = F.LIVE[gid]?.st === 'in_progress';
  const hero = `<section class="hero ink" data-jnall><div class="wrap"><a class="crumb" href="#bingo">← Football bingo</a><h1>${F.tmb(g.awayT)}${F.tmb(g.homeT)} ${T} bingo</h1><p>${live ? '<span class="live">●</span> ' : ''}${esc(score(g))}. <a href="${F.gHash(gid)}">Game page</a></p></div></section>`;
  if (!S.bank) return `${hero}<section class="sec"><div class="wrap">${F.empty('The squares didn\'t load', 'Check your connection and reload the page.')}</div></section>`;
  const mine = party(g), card = kind === 'party' ? mine?.c : srv?.card;
  const st = card && state(card, gid, kind === 'party' ? mine.m : []);
  if (st) cheer(gid, kind, st.lines.length);
  const canNew = kind === 'party' ? open(g) : srv?.card && !started(g);
  const controls = `<div class="controls">${F.seg('bgkind', [['party', 'Party card'], ['board', 'Leaderboard card']], kind, 'Card')}${kind === 'party' && open(g) ? `<label class="small"><input type="checkbox" id="bg-tv"${d.tv ? ' checked' : ''}> Broadcast squares</label>` : ''}${lgPick()}</div>`;
  let body;
  if (card) {
    const go = toGo(st), n = st.lines.length;
    const head = n ? `<p class="bg-win"><b>${n > 1 ? `${n} bingos!` : 'BINGO!'}</b> ${st.n} of 24 squares marked.</p>` : `<p class="bg-stat"><b>${st.n} of 24</b> squares marked${isFinal(g) ? '. No bingo this time.' : `, ${go} to go for a bingo.`}</p>`;
    body = `<div class="card bg-card"><div class="head"><h2>${kind === 'party' ? 'Your party card' : 'Your leaderboard card'}</h2></div><div role="status">${head}</div>${grid(card, st, g, kind)}
      <p class="bg-d small" aria-live="polite">${detail(card, st, g, kind)}</p>
      <div class="bc-acts"><button class="btn" data-bgshare="1">Share card</button><button class="btn" data-bginvite="1">Invite friends</button>${canNew ? '<button class="btn ghost" data-bgnew="1">Deal a new card</button>' : ''}</div>
      <p class="note">${kind === 'party' ? 'This card stays in this browser, and friends who open the same link get their own.' : 'One card per game. You can swap it until kickoff.'} ${!started(g) ? 'Squares start marking at kickoff.' : 'Squares mark themselves within about a minute of the play, and can clear if the play is overturned.'}</p></div>${log(card, st, g)}`;
  } else if (kind === 'party') body = F.empty('This game is over', 'Pick another game to get a card.');
  else body = A.gate('Sign in to get a leaderboard card. Party cards don\'t need an account.') || (srv?.err ? `<div class="card"><h2>Leaderboard card</h2><p>${esc(srv.err)}</p></div>`
    : open(g) ? `<div class="card"><h2>Get your leaderboard card</h2><p>24 random squares, all of them marked by the play by play, so everyone is scored the same way. ${started(g) ? 'The game is on, so your card counts everything since kickoff, and you get one deal.' : 'You can swap it for a new one until kickoff.'}</p><button class="btn on" data-bgdeal="1">Deal my card</button></div>`
    : isFinal(g) ? F.empty('This game is over', 'Pick another game to get a card.') : F.empty('Not open yet', 'Cards open about a week before kickoff.'));
  return `${hero}<section class="sec"><div class="wrap">${controls}<div class="stack">${S.msg ? `<p class="ac-ok" role="status">${esc(S.msg)}</p>` : ''}${body}${kind === 'board' ? board(gid) : ''}</div></div></section>`;
}
function hubView() {
  const day = F.etDay(new Date(Date.now() - 5 * 864e5)), d = DB();
  // every game a card can be had for, plus the last few days' games with a card
  const all = F.allGames().filter(g => g.date >= day && (open(g) || d.g[g.gid]?.c)).sort((a, b) => (a.ko || a.date).localeCompare(b.ko || b.date));
  const rank = g => F.LIVE[g.gid]?.st === 'in_progress' ? 0 : isFinal(g) ? 2 : 1, games = all.sort((a, b) => rank(a) - rank(b));
  const card = g => { const c = d.g[g.gid]?.c; 
    return `<a class="card bg-game" href="${href(g.gid)}"><div>${F.tmb(g.awayT)}${F.tmb(g.homeT)}</div><b>${esc(nick(g.awayT))} ${g.wk === 22 ? 'vs.' : 'at'} ${esc(nick(g.homeT))}</b><span class="mute">${rank(g) === 0 ? '<span class="live">●</span> ' : ''}${esc(score(g))}</span><span class="bg-go">${c ? 'Your card' : 'Get a card'}</span></a>`; };
  const list = games.map(card).join(''), n = S.bank ? S.bank.auto.length + S.bank.tap.length : 0;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#minigames">← Mini games</a><h1>Football bingo</h1><p>Pick a game, get a random card, and watch the squares fill in as it happens. Five in a row wins.${n ? ` ${n} different squares, so everyone gets a different card.` : ''}</p></div></section>
  <section class="sec"><div class="wrap">${lgPick() ? `<div class="controls">${lgPick()}</div>` : ''}<div class="stack"><h2>Pick a game</h2>${list ? `<div class="mg-hub">${list}</div>` : F.empty('No games to play right now', 'Cards open about a week before the next kickoff.')}
    <div class="card"><h2>Two kinds of cards</h2><ul><li><b>Party card:</b> no account needed. It mixes squares that mark themselves with things to spot on the broadcast, like a coach throwing a headset. You tap those yourself, or turn them off.</li><li><b>Leaderboard card:</b> every square marks itself from the play by play, so everyone is scored the same way. Needs a free account, and works with your private leagues.</li></ul>
    <p class="note">Just for fun: no entry fee and no prizes. <a href="/how-it-works/">How the squares are marked</a></p></div>${board('')}</div></div></section>`;
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-bgsq],[data-bgkind],[data-bgshare],[data-bginvite],[data-bgnew],[data-bgdeal]'), gid = gidNow(); if (!b || !gid) return;
  const x = b.dataset, g = find(gid), kind = DB().kind; S.msg = '';
  if (x.bgkind) { const d = DB(); d.kind = x.bgkind; put(d); S.sel = null; redraw(); return; }
  if (x.bgsq != null) {
    const i = +x.bgsq; S.sel = i;
    if (kind === 'party') { const c = DB().g[gid], id = c.c[i];
      if (id && !state(c.c, gid).auto[i]) setParty(gid, p => { p.m = p.m.includes(i) ? p.m.filter(k => k !== i) : [...p.m, i]; }); }
    redraw(); document.querySelector(`[data-bgsq="${i}"]`)?.focus({ preventScroll: true }); return;
  }
  if (x.bgshare) { const c = kind === 'party' ? DB().g[gid] : { c: S.srv[gid].card, m: [] }; F.share(shareCard(c.c, state(c.c, gid, kind === 'party' ? c.m : []), g)); return; }
  if (x.bginvite) {
    const url = 'https://fumbull.com/' + href(gid), t = `Play ${nick(g.awayT)} at ${nick(g.homeT)} bingo with me on Fumbull`;
    if (navigator.share) { navigator.share({ title: 'Football bingo', text: t, url }).catch(() => {}); return; }
    S.msg = await (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => 'Link copied. Everyone who opens it gets their own card.', () => url); redraw(); return;
  }
  if (kind === 'party') { // a second press when marks would be lost
    const c = DB().g[gid];
    if (state(c.c, gid, c.m).n && S.sure !== gid) { S.sure = gid; S.msg = 'A new card clears the marks you tapped. Press Deal a new card again to go ahead.'; redraw(); return; }
    S.sure = null; S.sel = null; newParty(gid); redraw(); return;
  }
  b.disabled = true;
  try { S.srv[gid].card = (await A.api('bingo/deal', { gid, again: !!x.bgnew })).card; S.sel = null; await loadBoard(gid); } catch (err) { S.msg = err.message; }
  redraw();
});
const newParty = gid => { const d = DB(); d.g[gid] = { ...d.g[gid], c: deal(d.tv), m: [], partyn: 0, t: Date.now() }; put(d); };
document.addEventListener('change', e => {
  if (e.target.id === 'bg-lg') { S.lg = e.target.value; F.store.set('acctLg', S.lg); loadBoard(gidNow() || '').then(redraw); }
  if (e.target.id !== 'bg-tv') return;
  const d = DB(), gid = gidNow(), c = d.g[gid]; d.tv = e.target.checked; put(d);
  if (c && !state(c.c, gid, c.m).n) { newParty(gid); S.msg = `New card dealt, ${d.tv ? 'with' : 'without'} broadcast squares.`; }
  else S.msg = `Your next card will come ${d.tv ? 'with' : 'without'} broadcast squares. Deal a new card to switch now.`;
  redraw();
});
addEventListener('hashchange', () => { S.sel = null; S.msg = ''; S.sure = null; });
// New marks every 20 seconds while a game's card is on screen, and the board every minute
setInterval(async () => {
  const gid = gidNow(), g = gid && F.D && find(gid); if (!g || document.hidden || !started(g) || S.marks[gid]?.st === 'final') return;
  const ch = await loadMarks(gid), old = DB().kind === 'board' && Date.now() - (S.board[bKey(gid)]?.at || 0) > 60000;
  if (old || ch && S.marks[gid].st === 'final') await loadBoard(gid);
  if (ch || old) redraw();
}, 20000);

F.pages.push({ id: 'bingo', match: h => h === 'bingo' || RE.test(h), nav: 'play', need, view: () => gidNow() ? gameView() : hubView() });
(F.slots.gameActs ||= []).push(gid => { const g = find(gid); return g && open(g) ? `<a class="btn" href="${href(gid)}">Bingo card</a>` : ''; });
(F.slots.home ||= []).push(() => { const n = (F.todayGames?.() || []).filter(x => !isFinal(x.g)); if (!n.length) return '';
  return `<a class="card tv-home" href="${n.length === 1 ? href(n[0].g.gid) : '#bingo'}"><b>Football bingo</b><span>Get a random card for ${n.length === 1 ? `${esc(nick(n[0].g.awayT))} at ${esc(nick(n[0].g.homeT))}` : 'any game today'} and watch the squares fill in live.</span><span class="tv-go">Get a card</span></a>`; });
F.search.push(q => /bingo|party|watch party/.test(q) ? [{ href: '#bingo', l: 'Football bingo', s: 'A random card for any game, with squares that mark themselves live' }] : []);
}
