/* "What if?" season simulator (#whatif, or #whatif-<scenario> to share one): flip the result of any game this
   season, including games already played, or pick the winner of a game still to come, and see every team's
   playoff odds, seeds, and division chances change. Reuses the playoff simulator in app.js (F.poKit: the same
   ratings, schedule, NFL seeding, and simplified tiebreakers), run against the real season and the flipped one
   with the same random numbers, so the change column shows only what the flips did.
   A scenario is a list of "week + winner" pairs (a team plays once a week), e.g. #whatif-3KC.12BUF, and is also
   kept in this browser (fumbull.whatif). */
{
const F = window.Fumbull, { esc } = F;
const N = 2000;
const S = { wk: null, team: '', flips: F.store.get('whatif', {}) || {}, cache: {}, copied: 0 };
const key = g => g.wk + ':' + g.h; // one game per home team per week
const enc = fl => Object.entries(fl).map(([k, w]) => k.split(':')[0] + w).join('.');
function dec(s, games) {
  const out = {};
  for (const tok of String(s).split('.')) {
    const m = /^(\d{1,2})([A-Z]{2,3})$/.exec(tok); if (!m) continue;
    const g = games.find(x => x.wk === +m[1] && (x.h === m[2] || x.a === m[2])); if (g) out[key(g)] = m[2];
  }
  return out;
}
const save = () => F.store.set('whatif', S.flips);

// Simulate the rest of the season N times with these flips. Returns counts per team plus "if it ended today" seeds.
function run(games, flips) {
  const ck = JSON.stringify(flips) + (F.PR?.built || '');
  if (S.cache[ck]) return S.cache[ck];
  const K = F.poKit, Sx = K.setup(games), ix = Sx.ix;
  let s = 24680; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const res = (g, w) => g.hs === g.as && !w ? [ix[g.h], ix[g.a], true] : (w ? w === g.h : g.hs > g.as) ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]];
  const played = games.filter(g => g.done), left = games.filter(g => !g.done);
  const base = K.records(Sx, played.map(g => res(g, flips[key(g)])));
  const C = Object.fromEntries(F.D.teams.map(t => [t.id, { po: 0, div: 0, top: 0, w: 0 }]));
  for (let i = 0; i < N; i++) {
    const r = left.map(g => { const x = rnd(), f = flips[key(g)]; return (f ? f === g.h : x < g.ph) ? [ix[g.h], ix[g.a]] : [ix[g.a], ix[g.h]]; });
    const Q = K.records(Sx, r, base), seeds = K.seed(Sx, Q, rnd);
    Object.values(seeds).forEach(list => list.forEach((id, k) => { if (k < 7) C[id].po++; if (k < 4) C[id].div++; if (!k) C[id].top++; }));
    Sx.ids.forEach((id, j) => { C[id].w += Q.R[9 * j] + Q.R[9 * j + 2] / 2; });
  }
  const rec = Object.fromEntries(Sx.ids.map((id, j) => [id, [base.R[9 * j], base.R[9 * j + 1], base.R[9 * j + 2]]]));
  const now = K.seed(Sx, base, () => 0.5, 5);
  // keep only the last few scenarios
  const ks = Object.keys(S.cache); if (ks.length > 6) delete S.cache[ks[1]];
  return (S.cache[ck] = { C, rec, now });
}
const pc = (x) => F.poPct(x, N);
const recTxt = r => `${r[0]}-${r[1]}${r[2] ? '-' + r[2] : ''}`;
function delta(a, b) {
  const d = Math.round((b - a) / N * 100);
  return d ? `<span class="${d > 0 ? 'good' : 'bad'}">${d > 0 ? '+' : ''}${d}</span>` : '<span class="mute">–</span>';
}

function gameBox(g) {
  const f = S.flips[key(g)], tie = g.done && g.hs === g.as;
  const real = g.done ? (tie ? null : g.hs > g.as ? g.h : g.a) : null;
  const winner = f || real;
  const btn = id => { const on = winner === id, flipped = f === id && g.done;
    return `<button class="${on ? 'on' : ''}${flipped ? ' wiflip' : ''}" data-wipick="${esc(key(g))}|${esc(id)}" aria-pressed="${on}">${esc(id)}${on ? ' ✓' : ''}</button>`; };
  const info = g.done ? `${esc(g.a)} ${g.as}, ${esc(g.h)} ${g.hs}${tie ? ' <span class="tie">(tie)</span>' : ''}` : `${F.dateTxt(g.date)} · ${esc(g.h)} ${Math.round(g.ph * 100)}%`;
  const tag = g.done ? (f ? `<span class="pill q">Flipped</span>` : '<span class="mute small">Final</span>') : (f ? '<span class="pill">Picked</span>' : '');
  return `<div class="wf${f ? ' wion' : ''}"><span class="small">${info} ${tag}</span><div class="seg">${btn(g.a)}<span class="mute">at</span>${btn(g.h)}</div></div>`;
}

function view() {
  const D = F.D, games = F.poKit.games();
  const h = location.hash.slice(1);
  if (h.startsWith('whatif-')) { S.flips = dec(h.slice(7), games); save(); history.replaceState(null, '', '#whatif'); }
  const weeks = [...new Set(games.map(g => g.wk))].sort((a, b) => a - b);
  if (!weeks.includes(S.wk)) S.wk = D.meta.nextWeek <= 18 ? D.meta.nextWeek : weeks[weeks.length - 1];
  const real = run(games, {}), what = run(games, S.flips), nf = Object.keys(S.flips).length;
  const list = games.filter(g => g.wk === S.wk && (!S.team || g.h === S.team || g.a === S.team)).sort((a, b) => a.date.localeCompare(b.date) || a.h.localeCompare(b.h));
  const teams = [...D.teams].sort((a, b) => a.name.localeCompare(b.name));
  const swings = D.teams.map(t => ({ t, a: real.C[t.id].po, b: what.C[t.id].po })).filter(x => Math.round(Math.abs(x.b - x.a) / N * 100) >= 1).sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a)).slice(0, 10);
  const seeds = c => `<div class="card"><h3>${c} if the season ended today</h3><ol class="seeds">${what.now[c].slice(0, 7).map((id, k) => { const was = real.now[c].indexOf(id);
    return `<li><b>${k + 1}</b> <a href="#t-${esc(id)}">${F.tmb(id)}${esc(D.T[id].name)}</a> <span class="mute small">${recTxt(what.rec[id])}${k < 4 ? ', division leader' : ', wild card'}${was !== k ? (was >= 0 && was < 7 ? `, was No. ${was + 1}` : ', was out') : ''}</span></li>`; }).join('')}</ol>
    <p class="note">First out: ${what.now[c].slice(7, 9).map(id => `<a href="#t-${esc(id)}">${F.tmb(id)}${esc(id)}</a>`).join(', ')}</p></div>`;
  const conf = c => {
    const ts = D.teams.filter(t => t.conf === c).sort((a, b) => what.C[b.id].po - what.C[a.id].po || what.C[b.id].w - what.C[a.id].w);
    return `<div class="card flush scroll"><h2>${c}</h2><table><thead><tr><th class="l stk">Team</th><th>Record</th><th>Real odds</th><th>What-if odds</th><th>Change</th><th>Division</th><th>No. 1 seed</th><th>Proj. wins</th></tr></thead><tbody>${ts.map(t => {
      const a = real.C[t.id], b = what.C[t.id], r = what.rec[t.id], r0 = real.rec[t.id], ch = r.join() !== r0.join();
      return `<tr class="${ch ? 'me' : ''}"><td class="l stk"><a href="#t-${esc(t.id)}">${F.tmb(t.id)}${esc(t.name)}</a></td><td>${recTxt(r)}${ch ? ` <span class="mute small">(${recTxt(r0)})</span>` : ''}</td><td>${pc(a.po)}</td><td><span class="pobar"><i data-s="width:${b.po / N * 100}%"></i></span><b>${pc(b.po)}</b></td><td>${delta(a.po, b.po)}</td><td>${pc(b.div)}</td><td>${pc(b.top)}</td><td>${F.f1(b.w / N)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  };
  const shareUrl = `${location.origin}${location.pathname}#whatif-${enc(S.flips)}`;
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#playoffs">← Playoff picture</a><h1>What if? Season simulator</h1>
    <p>Flip the result of any game this season, even ones already played, or pick winners of games still to come. Every remaining game is then played out ${N.toLocaleString()} times to show how the playoff race would look.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="controls"><label class="sidesel"><span>Team</span><select id="wi-team"><option value="">Any team</option>${teams.map(t => `<option value="${esc(t.id)}"${S.team === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label></div>
    <div class="tabs" aria-label="Week">${weeks.map(w => `<button data-wiwk="${w}" class="${w === S.wk ? 'on' : ''}">Week ${w}</button>`).join('')}</div>
    <div class="stack">
    <div class="card"><div class="head"><h2>Week ${S.wk}${S.team ? `: ${esc(D.T[S.team].name)}` : ''}</h2><span>${nf ? `<button class="btn" data-wiclear="1">Clear ${nf} change${nf > 1 ? 's' : ''}</button> <button class="btn ghost" data-wicopy="${esc(shareUrl)}">${S.copied && Date.now() - S.copied < 4000 ? 'Link copied' : 'Copy link to this scenario'}</button>` : ''}</span></div>
      <p class="mute small">Tap a team to make it win. Played games show the real final; tapping the loser flips the result. Tap the real winner (or the same pick) again to undo.</p>
      ${list.length ? `<div class="wfgrid">${list.map(gameBox).join('')}</div>` : `<p class="mute">${S.team ? 'Bye week.' : 'No games this week.'}</p>`}</div>
    ${nf ? `<div class="card"><h2>Your changes</h2><ul class="yir-l">${Object.entries(S.flips).map(([k, w]) => { const g = games.find(x => key(x) === k); if (!g) return ''; const l = w === g.h ? g.a : g.h;
      return `<li>Week ${g.wk}: <b>${esc(D.T[w].name)}</b> beat the ${esc(D.T[l].name)}${g.done ? (g.hs === g.as ? ' (really a tie)' : ' (flipped)') : ''} <button class="linkbtn" data-wiundo="${esc(k)}">Undo</button></li>`; }).join('')}</ul></div>
    <div class="card"><h2>Biggest swings</h2>${swings.length ? F.divBars(swings.map(x => ({ label: x.t.name, href: '#t-' + x.t.id, v: Math.round((x.b - x.a) / N * 100), tip: `${x.t.name}: ${pc(x.a)} really, ${pc(x.b)} in this scenario` })), { fmt: v => (v > 0 ? '+' : '') + v + ' pts', legend: ['Odds fall', 'Odds rise'] }) : '<p class="mute">No team\'s playoff odds move by a full point yet.</p>'}</div>` : ''}
    <div class="grid2">${seeds('AFC')}${seeds('NFC')}</div>
    ${conf('AFC')}${conf('NFC')}
    <p class="note">Real odds: this season as it happened, the same numbers as the <a href="#playoffs">playoff picture</a> (small differences come from running ${N.toLocaleString()} seasons here instead of 5,000). What-if odds: the same simulation with your changes. Change is in percentage points. Records in brackets are the real ones. Games you leave alone use the Fumbull rating model's win chance. Tiebreakers follow the NFL's order in simplified form, so a coin toss can stand in for the deeper steps.</p>
    </div></div></section>`;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-wipick],[data-wiwk],[data-wiclear],[data-wiundo],[data-wicopy]'); if (!t) return;
  const d = t.dataset;
  if (d.wipick) {
    const [k, w] = d.wipick.split('|'), g = F.poKit.games().find(x => key(x) === k); if (!g) return;
    const real = g.done && g.hs !== g.as ? (g.hs > g.as ? g.h : g.a) : null;
    if (S.flips[k] === w || real === w) delete S.flips[k]; else S.flips[k] = w;
    save();
  } else if (d.wiwk) S.wk = +d.wiwk;
  else if (d.wiclear) S.flips = {}, save();
  else if (d.wiundo) delete S.flips[d.wiundo], save();
  else if (d.wicopy) { navigator.clipboard?.writeText(d.wicopy).then(() => { S.copied = Date.now(); F.route(true); }).catch(() => {}); return; }
  F.route(true);
});
document.addEventListener('change', e => { if (e.target.id === 'wi-team') { S.team = e.target.value; F.route(true); } });
F.pages.push({ id: 'whatif', match: h => h === 'whatif' || h.startsWith('whatif-'), nav: 'teams', need: () => F.PR ? null : F.prLoad(), view });
F.slots.playoffsTop ||= [];
F.slots.playoffsTop.push(() => `<section class="sec"><div class="wrap"><p class="pl-links"><a class="btn" href="#whatif"><span class="bi" aria-hidden="true">🔄</span>What if? Flip any game this season</a></p></div></section>`);
F.search.push(q => /what ?if|flip|simulat|scenario/.test(q) ? [{ href: '#whatif', l: 'What if? Season simulator', s: 'Flip any game and see the playoff odds change' }] : []);
}
