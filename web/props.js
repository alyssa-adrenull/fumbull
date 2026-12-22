/* Super Bowl prop sheet (#props): one set of picks per person, a point for each right answer, and a leaderboard.
   - Questions, answers, and how often each has been right since 1999: data/superbowl-props.json (scripts/superbowl.py).
   - Opens once both teams are known and locks at kickoff, by the accounts server (/api/props), which also grades it.
     Before that the page shows the questions to look over.
   - Signed out, picks are kept in this browser and saved to the account on signing in. */
{
const F = window.Fumbull, { esc } = F, A = F.account;
const S = { bank: null, d: null, p: {}, tb: null, save: '', msg: '', err: '', board: null, view: null, loaded: false, who: null, busy: null, savP: null, dirty: false, lg: F.store.get('acctLg', '') };
const here = () => location.hash.slice(1).split('?')[0] === 'props';
const redraw = () => { if (here()) F.route(true); };
const sb = () => S.d?.sb || { set: false, res: {}, q: [] };
const open = () => sb().set && !sb().locked;
const nick = id => (F.D.T[id]?.name || id).split(' ').pop();
const label = t => { const s = sb(); return t.replace(/\{(AFC|NFC)\}/g, (m, c) => { const id = s[c.toLowerCase()]; return id ? nick(id) : t === m ? `${c} champion` : c; }); };
const total = () => S.bank?.props.length || 0;
const settled = () => Object.keys(sb().res).length;
const lockTxt = () => sb().ko ? F.koTxt({ ko: new Date(sb().ko * 1000).toISOString() }) : 'kickoff';

/* ---------- loading and saving ---------- */
async function load() {
  if (S.savP) await S.savP;
  S.bank ||= await F.getJSON('superbowl-props.json');
  await A.ensure(); S.err = '';
  try { S.d = await A.api('props'); } catch (e) { S.d = null; if (e.code !== 404) S.err = e.message; }
  const k = sb().season, mine = F.store.get('sbprops', null);
  if (S.d?.mine) { S.p = S.d.mine.picks; S.tb = S.d.mine.tb; S.save = 'Saved'; }
  else { S.p = mine?.k === k && k ? mine.p : {}; S.tb = mine?.k === k && k ? mine.tb : null; S.save = ''; }
  S.who = A.me?.user?.name || ''; S.loaded = true;
  if (S.d && !S.d.mine && Object.keys(S.p).length && A.named() && open()) save(); // picked while signed out
  await loadBoard();
}
async function loadBoard() {
  if (!S.d || !sb().set) { S.board = null; return; }
  if (!A.me?.leagues?.some(l => String(l.id) === S.lg)) S.lg = '';
  try { S.board = await A.api('props/board' + (S.lg ? `?league=${S.lg}` : '')); } catch { S.board = null; }
}
const status = t => { S.save = t; const el = document.getElementById('pr-save'); if (el) el.textContent = t; };
function save() { // one save at a time; a pick made meanwhile goes out right after
  F.store.set('sbprops', { k: sb().season, p: S.p, tb: S.tb });
  if (!A.named()) return;
  if (S.savP) S.dirty = true; else S.savP = send();
}
async function send() {
  let bad = null;
  do { S.dirty = false; status('Saving…'); try { await A.api('props/save', { picks: S.p, tb: S.tb }); bad = null; } catch (e) { bad = e; } } while (S.dirty);
  S.savP = null; status(bad ? `Not saved: ${bad.message === 'Failed to fetch' ? 'couldn\'t reach Fumbull. Check your connection and pick again.' : bad.message}` : 'Saved');
  if (bad?.code === 409) { await load(); S.msg = bad.message; redraw(); }
  else if (!bad) { await loadBoard(); redraw(); }
}
const need = () => !S.loaded || S.who !== (A.me?.user?.name || '') ? S.busy ||= load().finally(() => { S.busy = null; }) : null;

/* ---------- the sheet ---------- */
function question(x, i, p, can) {
  const res = sb().res[x.id], split = S.d?.split?.[x.id], picked = split ? Object.values(split).reduce((a, b) => a + b, 0) : 0;
  const ans = x.a.map(o => { const on = p[x.id] === o.id, right = res?.includes(o.id), t = esc(label(o.t));
    const sub = picked ? `${Math.round((split[o.id] || 0) / picked * 100)}% picked` : o.n != null ? `${(o.t.match(/\{([AN]FC)\}/) || ['', ''])[1]} ${o.n} of ${S.bank.games}`.trim() : '';
    const cls = `pr-a${on ? ' on' : ''}${right ? ' good' : ''}${res && on && !right ? ' bad' : ''}`, mark = right ? '✓' : res && on ? '✗' : on ? '●' : '';
    const inner = `<b>${t}</b>${sub ? `<small>${sub}</small>` : ''}<i aria-hidden="true">${mark}</i>`, say = right ? on ? ', your pick, right' : ', the right answer' : res && on ? ', your pick, wrong' : on ? ', your pick' : '';
    return can ? `<button type="button" class="${cls}" data-prq="${esc(x.id)}" data-pra="${esc(o.id)}" aria-pressed="${on}">${inner}</button>` : `<div class="${cls}">${inner}${say ? `<span class="vh">${say}</span>` : ''}</div>`; }).join('');
  return `<fieldset class="pr-q"><legend><span class="mute">${i + 1}.</span> ${esc(x.q)}</legend><div class="pr-as">${ans}</div>${res && !res.length ? '<p class="note">It didn\'t happen, so nobody gets this one.</p>' : ''}</fieldset>`;
}
function sheet(p, can) {
  const secs = [...new Set(S.bank.props.map(x => x.sec))]; let i = 0;
  return secs.map(s => `<div class="card"><h2>${esc(s)}</h2><div class="pr-list">${S.bank.props.filter(x => x.sec === s).map(x => question(x, i++, p, can)).join('')}</div></div>`).join('');
}
const right = p => Object.entries(p).filter(([k, v]) => sb().res[k]?.includes(v)).length;
function board() {
  const B = S.board; if (!sb().set) return '';
  if (!B) return `<div class="card"><h2>Leaderboard</h2><p class="mute">${S.d ? 'The leaderboard didn\'t load. Reload the page to try again.' : 'The leaderboard isn\'t on yet.'}</p></div>`;
  const L = B.locked, lg = S.lg && A.me?.leagues.find(l => String(l.id) === S.lg), n = total();
  const rows = B.rows.map(r => `<tr class="${r.me ? 'me' : ''}">${L ? `<td>${r.rank}</td>` : ''}<td class="l">${A.who(r)}${r.me ? ' <span class="mute small">(you)</span>' : ''}</td>${L ? `<td><b>${r.pts}</b></td><td>${r.tb ?? '–'}</td><td class="l"><button class="btn sm ghost" data-prview="${esc(r.name)}" aria-label="See ${esc(r.name)}'s sheet">See sheet</button></td>` : `<td>${r.done === n ? '<span class="good">✓ Finished</span>' : `${r.done} of ${n}`}</td>`}</tr>`).join('');
  return `<div class="card flush scroll"><h2>${lg ? esc(lg.name) : 'Leaderboard'}</h2>${rows ? `<table><thead><tr>${L ? '<th>Rank</th><th class="l">Player</th><th>Right</th><th>Tiebreaker</th><th class="l"><span class="vh">Sheet</span></th>' : '<th class="l">Player</th><th>Picks in</th>'}</tr></thead><tbody>${rows}</tbody></table>` : '<p class="mute">No sheets yet. Be the first.</p>'}${B.you && !B.rows.some(r => r.me) ? `<p class="mute small">You: ${L ? `${B.you.rank} of ${B.players}, ${B.you.pts} right` : `${B.you.done} of ${n} picks in`}</p>` : ''}
    <p class="note">${L ? `Ranked by right answers${B.total != null ? `, then the closest tiebreaker to the ${B.total} points scored` : '. Once the game ends, ties go to the closest tiebreaker'}.` : 'Everyone\'s picks stay hidden until kickoff. Then you can open any sheet on the board.'}</p></div>`;
}
function shareCard() {
  const K = F.cardKit, s = sb(), done = s.locked && settled(), n = right(S.p), find = k => { const x = S.bank.props.find(y => y.id === k); return label(x.a.find(o => o.id === S.p[k])?.t || 'No pick'); };
  return { title: 'My Super Bowl prop sheet', file: `fumbull-super-bowl-props-${s.season}.png`, draw(ctx, logo) {
    K.frame(ctx, logo, 'Super Bowl prop sheet');
    const head = done ? `${n} of ${settled()} right` : `${nick(s.afc)} vs. ${nick(s.nfc)}`;
    ctx.textAlign = 'left'; ctx.fillStyle = K.SC.cream; K.fit(ctx, head, 800, 84, K.RUB, 1080, 40); ctx.fillText(head, 60, 230);
    [['win', 'Winner'], ['mvp', 'MVP'], ['first', 'First score'], ['longtd', 'Longest touchdown'], ['total', 'Total points'], ['gatorade', 'Gatorade bath']].forEach(([k, l], i) => {
      const x = 60 + i % 3 * 366, y = 280 + Math.floor(i / 3) * 116; ctx.fillStyle = K.SC.card; ctx.beginPath(); ctx.roundRect(x, y, 348, 100, 18); ctx.fill();
      ctx.font = `600 20px ${K.INT}`; ctx.fillStyle = K.SC.mute; ctx.fillText(l, x + 22, y + 36);
      const t = find(k); K.fit(ctx, t, 700, 28, K.INT, 304, 16); ctx.fillStyle = K.SC.cream; ctx.fillText(t, x + 22, y + 74); });
    ctx.font = `700 26px ${K.INT}`; ctx.fillStyle = K.SC.amberT; ctx.fillText('Make yours: fumbull.com/#props', 60, 548);
  } };
}
function view() {
  const s = sb(), n = Object.keys(S.p).length, can = open(), N = total();
  const hero = `<section class="hero ink" data-jnall><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>Super Bowl prop sheet</h1><p>${N || 23} quick questions about the game, from the first score to the MVP. One point for each right answer. Free, with no entry fee and no prizes.</p></div></section>`;
  if (!S.loaded) return hero + F.loadingHTML('Loading the prop sheet…');
  if (!S.bank) return `${hero}<section class="sec"><div class="wrap">${F.empty('The questions didn\'t load', 'Check your connection and reload the page.')}</div></section>`;
  if (S.view) return `${hero}<section class="sec"><div class="wrap stack"><div class="card"><div class="head"><h2>${esc(S.view.name)}'s sheet</h2><button class="btn sm" data-prback="1">Back to the leaderboard</button></div><div class="kv pk-sum"><div><span>Right so far</span><b>${S.view.pts} of ${settled()}</b></div><div><span>Tiebreaker</span><b>${S.view.tb ?? '–'}</b></div></div></div>${sheet(S.view.picks, false)}</div></section>`;
  const controls = s.set && A.named() ? `<div class="controls"><label class="small">Leaderboard <select id="pr-lg">${A.leagueOpts(S.lg)}</select></label><a class="btn sm" href="#account">${A.me.leagues.length ? 'Your leagues' : 'Start a private league'}</a></div>` : '';
  const intro = !s.set && !s.locked ? `<div class="card"><h2>Opens when the teams are set</h2><p>${S.err ? esc(S.err) : 'Picks open as soon as both conference champions are known, and lock at kickoff. Look the questions over until then.'} Meanwhile, you can start a <a href="#squares">Super Bowl squares</a> grid.</p></div>`
    : can ? A.gate('Sign in to enter your sheet and join the leaderboard. Picks you make before signing in stay in this browser and are saved to your account once you do.')
    : !S.d?.mine ? '<div class="card"><h2>Sheets are locked</h2><p>The game has started, so it\'s too late to enter this year. You can still follow the answers and the leaderboard.</p></div>' : '';
  const me = S.board?.you;
  const stat = can ? `<div class="card"><p class="bc-stat"><b>${n} of ${N} picked</b> <span class="mute small" id="pr-save" role="status">${esc(S.save)}</span></p><p>You can change any pick until <b>${esc(lockTxt())}</b>.</p>
      <label class="bc-tb">Tiebreaker: total points in the game <input id="pr-tb" type="number" inputmode="numeric" min="0" max="200" value="${S.tb ?? ''}" placeholder="47"></label><div class="bc-acts">${n ? '<button class="btn" data-prshare="1">Share sheet</button><button class="btn ghost" data-prclear="1">Clear picks</button>' : ''}</div></div>`
    : s.locked && S.d?.mine ? `<div class="card"><div class="kv pk-sum"><div><span>Right so far</span><b>${right(S.p)} of ${settled()}</b></div><div><span>Still to come</span><b>${N - settled()}</b></div>${me ? `<div><span>Rank</span><b>${me.rank} of ${S.board.players}</b></div>` : ''}<div><span>Tiebreaker</span><b>${S.tb ?? '–'}</b></div></div><div class="bc-acts"><button class="btn" data-prshare="1">Share sheet</button></div></div>` : '';
  const note = `<p class="note">${S.d?.sheets ? '"% picked" counts every sheet on Fumbull.' : `The small numbers show how many of the ${S.bank.games} Super Bowls since the ${S.bank.from} season each answer was right for. For a team, that counts every team from its conference. When two quarters tie for the most points, both count.`} Most answers are marked during the game or right after it. The MVP, coin toss, and Gatorade color are added by hand once the game is over.</p>`;
  return `${hero}<section class="sec"><div class="wrap">${controls}<div class="stack">${S.msg ? `<p class="ac-ok" role="status">${esc(S.msg)}</p>` : ''}${intro}${stat}${s.locked ? board() : ''}${sheet(S.p, can)}${note}${s.locked ? '' : board()}</div></div></section>`;
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest?.('[data-prq],[data-prshare],[data-prclear],[data-prview],[data-prback]'); if (!b) return;
  const d = b.dataset; S.msg = '';
  if (d.prq) {
    if (!open()) return;
    if (S.p[d.prq] === d.pra) { const { [d.prq]: _, ...rest } = S.p; S.p = rest; } else S.p = { ...S.p, [d.prq]: d.pra };
    save(); redraw(); document.querySelector(`[data-prq="${d.prq}"][data-pra="${d.pra}"]`)?.focus({ preventScroll: true });
  } else if (d.prshare) F.share(shareCard());
  else if (d.prback) { S.view = null; redraw(); }
  else if (d.prclear) { if (S.sure) { S.sure = false; S.p = {}; save(); } else { S.sure = true; S.msg = 'This clears every pick. Press Clear picks again to go ahead.'; } redraw(); }
  else if (d.prview) { try { S.view = await A.api('props/view?name=' + encodeURIComponent(d.prview)); } catch (err) { S.msg = err.message; } redraw(); scrollTo(0, 0); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'pr-lg') { S.lg = e.target.value; F.store.set('acctLg', S.lg); loadBoard().then(redraw); }
  else if (e.target.id === 'pr-tb') { const v = e.target.value.trim(); S.tb = v === '' ? null : Math.max(0, Math.min(200, Math.round(+v) || 0)); e.target.value = S.tb ?? ''; save(); }
});
addEventListener('hashchange', () => { S.view = null; S.msg = ''; S.sure = false; if (!here()) S.loaded = false; });
// Answers as they settle, every minute from kickoff until the last one is in
setInterval(() => { const s = sb(); if (here() && !document.hidden && !S.view && s.set && (s.locked || s.ko && s.ko * 1000 <= Date.now()) && settled() < total()) load().then(redraw); }, 60000);

F.pages.push({ id: 'props', match: h => h === 'props', nav: 'play', need, view });
F.search.push(q => /prop|super ?bowl|mvp|gatorade|coin toss/.test(q) ? [{ href: '#props', l: 'Super Bowl prop sheet', s: 'Pick the first score, longest touchdown, MVP, and more, with a leaderboard' }] : []);

/* ---------- ways in, for this page and squares ---------- */
const promo = txt => `<a class="card tv-home" href="#props"><b>🏈 Super Bowl prop sheet</b><span>${txt}</span><span class="tv-go">Prop sheet</span></a><a class="card tv-home" href="#squares"><b>🔢 Super Bowl squares</b><span>Start a free 10 by 10 grid, share the link with friends, and see how often each square hits.</span><span class="tv-go">Squares</span></a>`;
const ASK = 'Call the first score, the longest touchdown, the MVP, and more, then see how you rank.';
(F.slots.playoffsTop ||= []).push(() => `<section class="sec"><div class="wrap stack">${promo(ASK)}</div></section>`);
if (F.brSeason()) {
  let game = null; const w = F.brField().then(f => { game = f?.games?.find(g => g.rd === 'SB') || null; });
  if (!location.hash || location.hash === '#home') F.homeWait.push(w);
  const soon = () => game && game.st !== 'final'; // from the conference title games to the final whistle
  (F.slots.gamesTop ||= []).push(() => soon() ? promo(ASK) : '');
  (F.slots.home ||= []).push(() => soon() ? `<section class="sec"><div class="wrap stack">${promo(ASK)}</div></section>` : '');
}
}
