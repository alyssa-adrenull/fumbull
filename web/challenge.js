/* Playoff bracket challenge (#bracket): pick every NFL playoff game, reseeding included, and compete on a leaderboard.
   - The field, kickoff times, and results come from data/bracket.json and bracket-live.json (scripts/build_bracket.py),
     through F.brField in bracket.js. Accounts, leagues, and saving are the ones pick'em uses (account.js, /api/bracket).
   - Before all 14 teams are set it's a practice bracket on today's projected seeds, kept in this browser only.
   - Signed out, a real bracket is kept in this browser and saved to the account on signing in.
   - The server checks every bracket with the same matchup rules (br_matchups in accounts/fumbull_accounts.py) and
     locks them at the first wild card kickoff. */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const RDS = ['WC', 'DIV', 'CON', 'SB'], PTS = { WC: 1, DIV: 2, CON: 4, SB: 8 }, TOTAL = 13;
const NAME = { WC: 'Wild card', DIV: 'Divisional', CON: 'Conference title', SB: 'Super Bowl' };
const S = { f: null, api: false, err: '', p: null, tb: null, key: '', msg: '', save: '', savP: null, loaded: false, entered: false, dirty: false, board: null, boardKey: '', view: null, busy: null, lg: F.store.get('acctLg', '') };
const here = () => location.hash.slice(1).split('?')[0] === 'bracket';
const redraw = () => { if (here()) F.route(true); };
const none = () => ({ WC: [], DIV: [], CON: [], SB: [] });
const count = p => RDS.reduce((n, r) => n + p[r].length, 0);
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();

/* ---------- bracket rules ---------- */
// Each round's games for the picks so far: { WC: [{ c, t: [team, team] }], ... }, with null for a team not known yet.
function matchups(seeds, p) {
  const out = none(), champs = [];
  for (const c of ['AFC', 'NFC']) {
    const s = seeds[c], add = (r, a, b) => out[r].push({ c, t: [a || null, b || null] });
    add('WC', s[1], s[6]); add('WC', s[2], s[5]); add('WC', s[3], s[4]);
    const left = s.slice(1).filter(t => p.WC.includes(t)), full = left.length === 3; // in seed order
    const div = full ? [[s[0], left[2]], [left[0], left[1]]] : [[s[0], null], [null, null]]; // the 1 seed gets the lowest seed left
    div.forEach(([a, b]) => add('DIV', a, b));
    const won = full ? s.filter(t => p.DIV.includes(t)) : [];
    add('CON', won.length === 2 ? won[0] : null, won.length === 2 ? won[1] : null);
    champs.push(won.length === 2 ? won.find(t => p.CON.includes(t)) : null);
  }
  const both = champs[0] && champs[1];
  out.SB.push({ c: '', t: [champs[0] || null, champs[1] || null], open: !!both });
  return out;
}
// Drops picks that no longer fit after an earlier pick changed (or, in practice, after the projected seeds changed).
function clean(seeds, p) {
  const q = none();
  for (const r of RDS) for (const m of matchups(seeds, q)[r]) {
    if (!m.t[0] || !m.t[1]) continue;
    const w = m.t.filter(t => p[r].includes(t));
    if (w.length === 1) q[r].push(w[0]);
  }
  return q;
}
const field = () => S.f?.set ? S.f : null;
const seedsNow = () => { if (field()) return S.f.seeds; const n = F.poRun().now; return { AFC: n.AFC.slice(0, 7), NFC: n.NFC.slice(0, 7) }; };
const locked = () => !!field() && (S.locked || (S.f.lock && new Date(S.f.lock) <= new Date()) || S.f.games.some(g => g.st !== 'scheduled'));
const wins = () => Object.fromEntries(RDS.map(r => [r, (S.f?.games || []).filter(g => g.rd === r && g.win).map(g => g.win)]));
const outTeams = () => new Set((S.f?.games || []).filter(g => g.win).map(g => g.win === g.a ? g.h : g.a));
const lockTxt = () => { const f = S.f; if (!f?.lock) return 'the first wild card kickoff'; const d = new Date(f.lock);
  return f.tba ? `the first wild card kickoff on ${F.dtf(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(d)}` : F.koTxt({ ko: f.lock }); };

/* ---------- loading and saving ---------- */
const store = () => F.store.set('bracket', { k: S.key, p: S.p, tb: S.tb });
async function load() {
  if (S.savP) await S.savP; // never read the server's copy while a pick is still on its way
  await A.ensure();
  let r = null; S.err = '';
  if (A.up !== false) try { r = await A.api('bracket'); } catch (e) { r = null; if (e.code !== 404) S.err = e.message; } // 404: the server hasn't been restarted with brackets yet
  S.api = !!r; S.f = r ? r.field : await F.brField(true);
  S.locked = !!r?.locked; S.champs = r?.champs || {}; S.brackets = r?.brackets || 0;
  S.key = `${S.f?.season || F.D.meta.season}-${field() ? 'real' : 'practice'}`;
  const d = F.store.get('bracket', null), mineHere = d?.k === S.key ? d : null;
  if (field() && r?.mine) { S.p = r.mine.picks; S.tb = r.mine.tb; S.save = 'Saved'; }
  else { S.p = mineHere?.p || none(); S.tb = mineHere?.tb ?? null; S.save = ''; }
  S.p = clean(seedsNow(), S.p);
  S.who = A.me?.user?.name || ''; S.loaded = true; S.entered = !!r?.mine;
  if (field() && !r?.mine && r && count(S.p) && A.named() && !locked()) save(); // picked while signed out: save it now
  await loadBoard();
}
async function loadBoard() {
  if (!S.api || !field()) { S.board = null; return; }
  if (!A.me?.leagues?.some(l => String(l.id) === S.lg)) S.lg = '';
  try { S.board = await A.api('bracket/board' + (S.lg ? `?league=${S.lg}` : '')); } catch (e) { S.board = null; }
}
// One save at a time; a pick made while one is on its way goes out right after it.
function save() {
  store();
  if (!field() || !S.api || !A.named()) return;
  if (S.savP) S.dirty = true; else S.savP = send();
}
async function send() {
  let bad = null;
  do { S.dirty = false; status('Saving…');
    try { await A.api('bracket/save', { picks: S.p, tb: S.tb }); bad = null; } catch (e) { bad = e; }
  } while (S.dirty);
  S.savP = null; if (!bad) S.entered = true;
  status(bad ? `Not saved: ${bad.message === 'Failed to fetch' ? 'couldn\'t reach Fumbull. Check your connection and pick again.' : bad.message}` : 'Saved');
  if (bad?.code === 409) { await load(); S.msg = bad.message; redraw(); return; }
  if (!bad) { await loadBoard(); redraw(); }
}
const status = t => { S.save = t; const el = document.getElementById('bc-save'); if (el) el.textContent = t; };
function need() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  if (q.get('join')) F.store.set('acctJoin', q.get('join'));
  const waits = [];
  if (!F.PR) waits.push(F.prLoad()); // ratings, for the projected seeds
  if (!S.loaded || S.who !== (A.me?.user?.name || '')) waits.push(S.busy ||= load().finally(() => { S.busy = null; }));
  if (waits.length) return Promise.all(waits);
  if (F.store.get('acctJoin', '') && A.named()) return A.join().then(lg => { if (lg) S.lg = lg; return loadBoard(); });
  return null;
}

/* ---------- the bracket ---------- */
function row(r, m, i, ctx) {
  const t = m.t[i], other = m.t[1 - i];
  if (!t) return `<div class="bk-r tbd"><b></b><span>${m.c || r === 'SB' ? 'Your pick' : 'TBD'}</span><i></i></div>`;
  const c = F.D.T[t]?.conf, seed = ctx.seeds[c].indexOf(t) + 1, on = ctx.p[r].includes(t), name = F.D.T[t]?.name || t;
  const right = on && ctx.W[r].includes(t), wrong = on && !right && ctx.out.has(t);
  const mark = right ? '✓' : wrong ? '✗' : on ? '●' : '';
  const inner = `<b>${seed}</b><span>${F.tmb(t)}<span class="bk-nm">${esc(nick(t))}</span></span><i aria-hidden="true">${mark}</i>`;
  const cls = `bk-r bc-r${on ? ' on' : ''}${right ? ' good' : ''}${wrong ? ' bad' : ''}`;
  if (!ctx.open || !other) return `<div class="${cls}" title="${esc(name)}">${inner}${on ? `<span class="vh">${right ? 'picked, right' : wrong ? 'picked, wrong' : 'picked'}</span>` : ''}</div>`;
  return `<button type="button" class="${cls}" data-bcpick="${r}|${esc(t)}" aria-pressed="${on}" aria-label="${esc(`${NAME[r]}: ${name}, ${seed} seed`)}" title="${esc(name)}">${inner}</button>`;
}
const box = (r, m, ctx) => `<div class="bk-m">${row(r, m, 0, ctx)}${row(r, m, 1, ctx)}</div>`;
function bracket(p, open) {
  const seeds = seedsNow(), M = matchups(seeds, p), ctx = { seeds, p, open, W: wins(), out: outTeams() };
  const col = (r, c, extra = '') => `<div class="bk-col"><h4>${r === 'CON' ? `${c} title` : NAME[r]} <span class="mute">${PTS[r]} pt${PTS[r] > 1 ? 's' : ''}</span></h4><div class="bk-body">${extra}${M[r].filter(m => m.c === c).map(m => box(r, m, ctx)).join('')}</div></div>`;
  const conf = c => { const one = seeds[c][0];
    return `<div class="bk-conf"><h3>${c}</h3><div class="bk-cols">${col('WC', c, `<div class="bk-m bye"><div class="bk-r" title="${esc(F.D.T[one].name)}"><b>1</b><span>${F.tmb(one)}<span class="bk-nm">${esc(nick(one))}</span></span><i></i></div><div class="bk-meta">First-round bye</div></div>`)}${col('DIV', c)}${col('CON', c)}</div></div>`; };
  const champ = p.SB[0];
  return `<div class="bk-wrap bc">${conf('AFC')}<div class="bk-sb"><h4>${NAME.SB} <span class="mute">${PTS.SB} pts</span></h4>${box('SB', M.SB[0], ctx)}${champ ? `<p class="bk-champ">🏆 ${esc(F.D.T[champ].name)}</p>` : ''}</div>${conf('NFC')}</div>`;
}

/* ---------- leaderboard ---------- */
function board() {
  const B = S.board; if (!field()) return '';
  if (!B) return `<section class="sec"><div class="wrap"><div class="card"><h2>Leaderboard</h2><p class="mute">${S.api ? 'The leaderboard didn\'t load. Reload the page to try again.' : 'The leaderboard isn\'t on yet.'}</p></div></div></section>`;
  const lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg);
  const controls = A.named() ? `<div class="controls"><label class="small">Leaderboard <select id="bc-lg">${A.leagueOpts(S.lg)}</select></label>${lg ? `<button class="btn sm" data-bcinvite="${esc(lg.code)}">Copy invite link</button>` : ''}<a class="btn sm" href="#account">${A.me.leagues.length ? 'Your leagues' : 'Start a private league'}</a></div>` : '';
  const L = B.locked, rows = B.rows.map(r => `<tr class="${r.me ? 'me' : ''}">${L ? `<td>${r.rank}</td>` : ''}<td class="l">${A.who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td>${L
    ? `<td><b>${r.pts}</b></td><td>${r.best}</td>${RDS.slice(0, 3).map(k => `<td>${r.right[k]}</td>`).join('')}<td class="l">${r.champ ? `${F.tmb(r.champ)}${esc(nick(r.champ))}` : '<span class="mute">None</span>'}</td><td>${r.tb ?? '–'}</td><td class="l">${r.done ? `<button class="btn sm ghost" data-bcview="${esc(r.name)}" aria-label="See ${esc(r.name)}'s bracket">See bracket</button>` : ''}</td>`
    : `<td>${r.done === TOTAL ? '<span class="good">✓ Finished</span>' : `${r.done} of ${TOTAL}`}</td>`}</tr>`).join('');
  const head = L ? `<th>Rank</th><th class="l">Player</th><th>Points</th><th title="The most points this bracket can still finish with">Best possible</th><th>Wild card</th><th>Divisional</th><th>Conf. titles</th><th class="l">Champion</th><th>Tiebreaker</th><th class="l"><span class="vh">Bracket</span></th>` : '<th class="l">Player</th><th>Picks in</th>';
  const you = B.you && !B.rows.some(r => r.me) ? `<p class="mute small">You: ${L ? `${B.you.rank} of ${B.players}, ${B.you.pts} points` : `${B.you.done} of ${TOTAL} picks in`}</p>` : '';
  const top = L && S.brackets ? Object.entries(S.champs).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => `${F.tmb(t)}${esc(nick(t))} ${Math.round(n / S.brackets * 100)}%`).join(' · ') : '';
  return `<section class="sec"><div class="wrap">${controls}<div class="stack"><div class="head"><h2>${lg ? esc(lg.name) : 'Leaderboard'}</h2><span class="mute small">${B.players} player${B.players === 1 ? '' : 's'}</span></div>
    ${top ? `<p class="small"><b>Most picked champions on Fumbull:</b> ${top}</p>` : ''}
    ${B.rows.length ? `<div class="card flush scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="mute">No brackets yet. Be the first.</p>'}${you}
    <p class="note">${L ? `Ranked by points${B.total != null ? `, then closest tiebreaker to the Super Bowl's ${B.total} total points` : '. Once the Super Bowl ends, ties go to the closest tiebreaker'}. Best possible is the most a bracket can still finish with.` : 'Everyone\'s picks stay hidden until brackets lock. Then you can open any bracket on the board.'}</p></div></div></section>`;
}

/* ---------- share card ---------- */
function shareCard(p) {
  const K = F.cardKit, seeds = seedsNow(), champ = p.SB[0], M = matchups(seeds, p), year = S.f?.season || F.D.meta.season;
  return { title: 'My NFL playoff bracket', file: `fumbull-bracket-${year}.png`, draw(ctx, logo) {
    K.frame(ctx, logo, field() ? `${year} playoff bracket` : `${year} practice bracket`);
    ctx.textAlign = 'left';
    ctx.font = `700 26px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText('My Super Bowl champion', 60, 176);
    const w = K.badge(ctx, champ, 60, 200, 84); K.fit(ctx, F.D.T[champ].name, 800, 68, K.RUB, 1040 - w);
    ctx.fillStyle = K.SC.cream; ctx.fillText(F.D.T[champ].name, 60 + w + 28, 266);
    [['Super Bowl', M.SB[0].t], ['AFC title game', M.CON[0].t], ['NFC title game', M.CON[1].t]].forEach(([l, t], i) => {
      const x = 60 + i * 366; ctx.fillStyle = K.SC.card; ctx.beginPath(); ctx.roundRect(x, 330, 348, 150, 18); ctx.fill();
      ctx.font = `600 22px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.textAlign = 'left'; ctx.fillText(l, x + 24, 370);
      const bw = K.badge(ctx, t[0], x + 24, 396, 56);
      ctx.font = `700 24px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.textAlign = 'center'; ctx.fillText('v', x + 174, 432);
      if (bw) K.badge(ctx, t[1], x + 324, 396, 56, true);
    });
    ctx.textAlign = 'left'; ctx.font = `700 28px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText('Make yours: fumbull.com/#bracket', 60, 536);
  } };
}

/* ---------- page ---------- */
const seasonEnd = () => { const [y, m, d] = F.allGames().filter(g => g.wk <= 18).map(g => g.date).sort().pop().split('-').map(Number); return F.dtf(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(y, m - 1, d)); };
function view() {
  const real = field(), lk = locked(), year = S.f?.season || F.D.meta.season;
  const hero = `<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>Playoff bracket challenge</h1><p>Pick every NFL playoff game, all the way to the Super Bowl champion, and see who knows January best. Free, with private leagues for friends.</p></div></section>`;
  if (!S.loaded || !S.p) return hero + F.loadingHTML('Loading the bracket…');
  if (S.view) { const v = S.view;
    return `${hero}<section class="sec"><div class="wrap stack"><div class="card bk"><div class="head"><h2>${esc(v.name)}'s bracket</h2><button class="btn sm" data-bcback="1">Back to the leaderboard</button></div>
      <div class="kv pk-sum"><div><span>Points</span><b>${v.pts}</b></div><div><span>Best possible</span><b>${v.best}</b></div><div><span>Tiebreaker</span><b>${v.tb ?? '–'}</b></div></div>${bracket(v.picks, false)}</div></div></section>`; }
  const n = count(S.p), me = S.board?.you, open = !lk;
  const intro = !real
    ? `<div class="card"><h2>Practice for now</h2><p>The 14 playoff teams aren't set yet, so this bracket uses today's projected seeds and stays in this browser. Real brackets open once the regular season ends on ${esc(seasonEnd())}, and lock at ${esc(lockTxt())}.</p></div>`
    : lk ? (S.entered ? '' : '<div class="card"><h2>Brackets are locked</h2><p>The playoffs have started, so it\'s too late to enter this year. The leaderboard below is still fun to follow.</p></div>')
    : `<div class="card"><h2>Brackets are open</h2><p>Tap a team to send it through. You can change any pick until brackets lock: <b>${esc(lockTxt())}</b>.</p></div>`;
  const gate = real && !lk ? (S.api ? (A.named() ? '' : A.gate('Sign in to enter your bracket and join the leaderboard. Picks you make before signing in stay in this browser and are saved to your account once you do.')) : `<div class="card"><h2>Saving isn't on yet</h2><p>${S.err ? esc(S.err) : 'Your picks stay in this browser for now. Check back soon to enter them.'}</p></div>`) : '';
  const stat = lk ? (me && n ? `<div class="kv pk-sum"><div><span>Points</span><b>${me.pts}</b></div><div><span>Best possible</span><b>${me.best}</b></div><div><span>Rank</span><b>${me.rank} of ${S.board.players}</b></div><div><span>Tiebreaker</span><b>${S.tb ?? '–'}</b></div></div>` : '')
    : `<p class="bc-stat"><b>${n} of ${TOTAL} picked</b> <span class="mute small" id="bc-save" role="status">${esc(real ? S.save : 'Practice, kept in this browser')}</span></p>`;
  const tb = real && open ? `<label class="bc-tb">Tiebreaker: total points in the Super Bowl <input id="bc-tb" type="number" inputmode="numeric" min="0" max="200" value="${S.tb ?? ''}" placeholder="47"></label>` : '';
  const acts = `<div class="bc-acts">${S.p.SB[0] ? '<button class="btn" data-bcshare="1">Share bracket</button>' : ''}${open && n ? '<button class="btn ghost" data-bcclear="1">Clear picks</button>' : ''}</div>`;
  const msg = S.msg || (/^Saved|^$/.test(A.msg) ? '' : A.msg);
  const mine = lk && !S.entered ? '' : `<div class="card bk"><div class="head"><h2>${real ? `Your ${year} bracket` : `${year} practice bracket`}</h2></div>${stat}${bracket(S.p, open)}${tb}${acts}
    <p class="note">Points for each right pick: ${RDS.map(r => `${NAME[r].toLowerCase().replace('super bowl', 'Super Bowl')} ${PTS[r]}`).join(', ')}, so a perfect bracket is 30. A pick is right if that team wins in that round, whoever it plays. The NFL reseeds after the wild card round: the 1 seed hosts the lowest seed left, so changing an early pick can change later games.${!real ? ' Projected seeds use simplified tiebreakers.' : ''}</p></div>`;
  return `${hero}<section class="sec"><div class="wrap stack">${msg ? `<p class="ac-ok" role="status">${esc(msg)}</p>` : ''}${intro}${gate}${mine}</div></section>${board()}`;
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-bcpick],[data-bcclear],[data-bcshare],[data-bcview],[data-bcback],[data-bcinvite]'); if (!b) return;
  const d = b.dataset; S.msg = '';
  if (d.bcpick) {
    if (locked()) { S.msg = 'The playoffs have started, so brackets are locked.'; redraw(); return; }
    const [r, t] = d.bcpick.split('|'), seeds = seedsNow(), m = matchups(seeds, S.p)[r].find(x => x.t.includes(t)); if (!m) return;
    const on = S.p[r].includes(t), q = { ...S.p, [r]: S.p[r].filter(x => !m.t.includes(x)).concat(on ? [] : [t]) }, before = count(q);
    S.p = clean(seeds, q);
    const lost = before - count(S.p);
    if (lost) S.msg = `That changed later matchups, so ${lost} later pick${lost > 1 ? 's were' : ' was'} cleared.`;
    save(); redraw();
    document.querySelector(`[data-bcpick="${CSS.escape(d.bcpick)}"]`)?.focus({ preventScroll: true });
  } else if (d.bcclear) { S.p = none(); save(); redraw(); }
  else if (d.bcshare) F.share(shareCard(S.p));
  else if (d.bcback) { S.view = null; redraw(); }
  else if (d.bcinvite) { const link = `https://fumbull.com/#bracket?join=${d.bcinvite}`; await navigator.clipboard?.writeText(link).then(() => { S.msg = 'Invite link copied.'; }, () => { S.msg = link; }); redraw(); }
  else if (d.bcview) { try { S.view = await A.api('bracket/view?name=' + encodeURIComponent(d.bcview)); } catch (err) { S.msg = err.message; } redraw(); scrollTo(0, 0); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'bc-lg') { S.lg = e.target.value; F.store.set('acctLg', S.lg); loadBoard().then(redraw); }
  else if (e.target.id === 'bc-tb') { const v = e.target.value.trim(); S.tb = v === '' ? null : Math.max(0, Math.min(200, Math.round(+v) || 0)); e.target.value = S.tb ?? ''; save(); }
});
addEventListener('hashchange', () => { S.view = null; S.msg = ''; if (!here()) S.loaded = false; }); // fresh numbers on the next visit
// During games, new results every minute while the page is open
setInterval(() => { if (here() && !document.hidden && locked() && !S.view && S.f.games.some(g => g.st !== 'final' && g.ko && new Date(g.ko) <= new Date())) load().then(redraw); }, 60000);

F.pages.push({ id: 'bracket', match: h => h === 'bracket', nav: 'games', need, view });
const promo = () => `<a class="card tv-home" href="#bracket"><b>🏆 Playoff bracket challenge</b><span>${field() ? `Pick every playoff game before ${esc(lockTxt())}.` : 'Pick the whole NFL playoff bracket. Practice on today\'s projected seeds until the field is set.'} Free, with private leagues for friends.</span><span class="tv-go">${field() ? 'Fill in your bracket' : 'Practice'}</span></a>`;
// Games page from now on, and the home page while brackets are open
(F.slots.gamesTop ||= []).push(() => locked() ? '' : promo());
(F.slots.playoffsTop ||= []).unshift(() => `<section class="sec"><div class="wrap">${locked() ? '<a class="btn" href="#bracket">🏆 Bracket challenge leaderboard</a>' : promo()}</div></section>`);
if (F.brSeason()) {
  const w = F.brField().then(f => { S.f ||= f; }); if (!location.hash || location.hash === '#home') F.homeWait.push(w);
  (F.slots.home ||= []).push(() => { if (!field() || locked()) return '';
    return `<section class="sec"><div class="wrap"><a class="card tv-home" href="#bracket"><b>🏆 Playoff bracket challenge</b><span>The field is set. Pick every game before the first wild card kickoff and compete with friends.</span><span class="tv-go">Fill in your bracket</span></a></div></section>`; });
}
F.search.push(q => /bracket|challenge|playoff pool|reseed/.test(q) ? [{ href: '#bracket', l: 'Playoff bracket challenge', s: 'Pick the whole NFL playoff bracket, with leaderboards and private leagues' }] : []);
}
