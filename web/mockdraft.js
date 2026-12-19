/* Fantasy mock draft against bots (#mockdraft): pick your league size, draft slot, and rounds, then draft a
   snake draft against bot managers who pick from Fumbull's draft kit rankings (draftkit.js board: next season's
   projection and value over replacement). Each bot has a style (balanced, RB-heavy, WR-heavy, early QB, young
   players, or tight end first), fills its starting lineup before its bench, and takes a kicker and a defense in
   the last rounds, with a little randomness so no two drafts are the same. When the draft ends, every team is
   graded on its projected starting lineup. Scoring and superflex come from the top bar and mode switch.
   Saved in this browser: fumbull.mock (settings and the draft in progress). */
{
const F = window.Fumbull, { esc } = F;
const S = Object.assign({ n: 12, slot: 0, rounds: 15, picks: [], styles: [], mine: 1, pos: 'ALL', q: '', on: false }, F.store.get('mock', {}));
const save = () => F.store.set('mock', { ...S, q: '' });
const re = () => F.route(true);
const NEXT = () => F.D.meta.season + 1;
const STYLES = [
  ['Balanced', () => 1],
  ['RB-heavy', r => r.pos === 'RB' ? 1.22 : 1],
  ['WR-heavy', r => r.pos === 'WR' ? 1.22 : 1],
  ['Early QB', r => r.pos === 'QB' ? 1.4 : 1],
  ['Young players', r => +r.p.age ? (+r.p.age <= 25 ? 1.15 : +r.p.age >= 30 ? 0.85 : 1) : 1],
  ['Tight end first', r => r.pos === 'TE' ? 1.35 : 1]
];
// starting lineup: 1 QB, 2 RB, 2 WR, 1 TE, 1 flex, 1 K, 1 DEF, plus a superflex spot in superflex leagues
const SLOTS = () => ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', ...(F.sf() ? ['SF'] : []), 'K', 'DEF'];
const FITS = { FLEX: ['RB', 'WR', 'TE'], SF: ['QB', 'RB', 'WR', 'TE'] };
const CAP = () => ({ QB: F.sf() ? 3 : 2, TE: 2, K: 1, DEF: 1, RB: 7, WR: 7 });
const teamOf = i => { const rd = Math.floor(i / S.n), k = i % S.n; return rd % 2 ? S.n - k : k + 1; };
const B = () => F.draftBoard(S.n);
const byId = () => { const m = {}; for (const r of B()) m[r.p.id] = r; return m; };

function roster(t, M = byId()) { return S.picks.map((id, i) => [id, i]).filter(([, i]) => teamOf(i) === t).map(([id, i]) => ({ ...M[id], at: i })).filter(r => r.p); }
// best lineup from a roster, strictest slots first, by projection
function lineup(rs) {
  const left = [...rs].sort((a, b) => b.proj - a.proj), out = [];
  const order = SLOTS().map((s, i) => [s, i]).sort((a, b) => (FITS[a[0]] ? FITS[a[0]].length : 0) - (FITS[b[0]] ? FITS[b[0]].length : 0));
  for (const [s, i] of order) { const j = left.findIndex(r => (FITS[s] || [s]).includes(r.pos)); out[i] = [s, j >= 0 ? left.splice(j, 1)[0] : null]; }
  return { start: out, bench: left, pts: out.reduce((t, [, r]) => t + (r ? r.proj : 0), 0) };
}
function botPick() {
  const i = S.picks.length, t = teamOf(i), rd = Math.floor(i / S.n) + 1, M = byId(), mine = roster(t, M), cap = CAP();
  const have = {}; mine.forEach(r => { have[r.pos] = (have[r.pos] || 0) + 1; });
  const style = STYLES[S.styles[t - 1] || 0][1], left = S.rounds - rd + 1;
  const needKD = ['K', 'DEF'].filter(p => !have[p]);
  const taken = new Set(S.picks), avail = B().filter(r => !taken.has(r.p.id));
  // last picks go to the kicker and defense if still missing
  if (needKD.length && left <= needKD.length) { const r = avail.find(x => x.pos === needKD[0]); if (r) return S.picks.push(r.p.id); }
  const starters = { QB: 1 + (F.sf() ? 1 : 0), RB: 2, WR: 2, TE: 1 };
  const score = r => {
    if ((have[r.pos] || 0) >= cap[r.pos]) return -1;
    if (['K', 'DEF'].includes(r.pos)) return left <= 3 ? 1 : -1;
    let need = (have[r.pos] || 0) < starters[r.pos] ? 1.12 : 1;
    if ((r.pos === 'QB' && have.QB >= starters.QB) || (r.pos === 'TE' && have.TE >= 1)) need = rd > 9 ? 0.7 : 0.35;
    return Math.max(1, r.vor + 40) * need * style(r) * (0.88 + Math.random() * 0.24);
  };
  const pool = avail.slice(0, 24).filter(r => !['K', 'DEF'].includes(r.pos)).concat(avail.filter(r => ['K', 'DEF'].includes(r.pos)).slice(0, 4));
  const best = pool.map(r => [score(r), r]).sort((a, b) => b[0] - a[0])[0];
  S.picks.push((best && best[0] > 0 ? best[1] : avail[0]).p.id);
}
const total = () => S.n * S.rounds;
const myTurn = () => S.picks.length < total() && teamOf(S.picks.length) === S.mine;
function runBots() { let g = 0; while (S.picks.length < total() && !myTurn() && g++ < 1000) botPick(); save(); }

function start() {
  S.picks = []; S.on = true;
  S.mine = S.slot || 1 + Math.floor(Math.random() * S.n);
  S.styles = Array.from({ length: S.n }, (_, i) => i + 1 === S.mine ? 0 : Math.floor(Math.random() * STYLES.length));
  runBots();
}
const sel = (id, lab, opts, v) => `<label class="small">${lab} <select data-md="${id}">${opts.map(([x, l]) => `<option value="${x}" ${String(x) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
const settings = () => `<div class="controls">${sel('n', 'League size', [8, 10, 12, 14].map(x => [x, `${x} teams`]), S.n)}${sel('slot', 'Your pick', [[0, 'Random'], ...Array.from({ length: S.n }, (_, i) => [i + 1, `Pick ${i + 1}`])], S.slot)}${sel('rounds', 'Rounds', [12, 13, 14, 15, 16, 17, 18].map(x => [x, `${x} rounds`]), S.rounds)}
  <p class="small mute">Scoring: <b>${F.FMT[F.fmt]}</b>${F.sf() ? ', superflex' : ''} (change it in the top bar).</p>${S.on ? '<button class="btn" data-mdrestart>Start over</button>' : ''}</div>`;
const posCls = p => `md-${p}`;
function boardGrid(M) {
  const rows = Array.from({ length: S.rounds }, (_, rd) => `<tr><th>${rd + 1}</th>${Array.from({ length: S.n }, (_, k) => { const i = rd * S.n + (rd % 2 ? S.n - 1 - k : k), id = S.picks[i], r = id && M[id];
    return `<td class="${r ? posCls(r.pos) : ''}${k + 1 === S.mine ? ' md-me' : ''}">${r ? `<b>${esc(F.shortName(r.p.name))}</b><small>${esc(r.pos)} · ${esc(r.p.team || '')}</small>` : i === S.picks.length ? '<small>On the clock</small>' : ''}</td>`; }).join('')}</tr>`).join('');
  return `<div class="card flush scroll md-board"><h2>Draft board</h2><table><thead><tr><th>Rd</th>${Array.from({ length: S.n }, (_, k) => `<th class="${k + 1 === S.mine ? 'md-me' : ''}">${k + 1 === S.mine ? 'You' : `Team ${k + 1}`}<small>${k + 1 === S.mine ? '' : esc(STYLES[S.styles[k] || 0][0])}</small></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
const lineupCard = (title, L) => `<div class="card"><h2>${title}</h2><table class="md-lu"><tbody>${L.start.map(([s, r]) => `<tr><th>${s}</th><td class="l">${r ? `${F.pLink(r.p)} <span class="mute small">${esc(r.p.team || '')}</span>` : '<span class="mute">Empty</span>'}</td><td>${r ? Math.round(r.proj) : ''}</td></tr>`).join('')}
  ${L.bench.map(r => `<tr class="mute"><th>BN</th><td class="l">${F.pLink(r.p)} <span class="small">${esc(r.pos)}</span></td><td>${Math.round(r.proj)}</td></tr>`).join('')}</tbody></table><p class="small mute">Projected starters: <b>${Math.round(L.pts)}</b> points</p></div>`;

function draftScreen() {
  const M = byId(), i = S.picks.length, rd = Math.floor(i / S.n) + 1, me = roster(S.mine, M), L = lineup(me);
  // picks since my last one
  let last = -1; for (let j = i - 1; j >= 0; j--) if (teamOf(j) === S.mine) { last = j; break; }
  const recent = S.picks.slice(last + 1).map((id, k) => [last + 1 + k, M[id]]).filter(x => x[1]);
  const taken = new Set(S.picks);
  const q = S.q.trim().toLowerCase();
  const avail = B().filter(r => !taken.has(r.p.id) && (S.pos === 'ALL' || r.pos === S.pos) && (!q || r.p.name.toLowerCase().includes(q) || (r.p.team || '').toLowerCase() === q)).slice(0, 60);
  return `${settings().replace('</div>', `<label class="small md-find">Find a player <input type="search" data-mdq value="${esc(S.q)}" placeholder="Name or team"></label>${F.seg('mdpos', ['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF'], S.pos, 'Position')}</div>`)}
  <div class="stack">
    <div class="grid2"><div class="card md-clock"><h2>Round ${rd}, pick ${i % S.n + 1} (${i + 1} overall): <span class="dk-you">you're on the clock</span></h2>
      ${recent.length ? `<p class="small mute">Since your last pick:</p><ol class="md-recent">${recent.map(([j, r]) => `<li><span class="mute small">${j + 1}. Team ${teamOf(j)}</span> ${F.pLink(r.p)} <span class="mute small">${esc(r.pos)}${r.prank}</span></li>`).join('')}</ol>` : '<p class="mute">You pick first. Good luck.</p>'}
      <p class="acts"><button class="btn" data-mdauto>Auto-pick for me</button><button class="btn" data-mdsim>Auto-draft the rest</button></p></div>
    ${lineupCard('Your team', L)}</div>
    <div class="card flush scroll"><h2>Best available</h2><table><thead><tr><th>Rank</th><th class="l stk">Player</th><th>Pos</th><th>Tier</th><th>Age</th><th>${NEXT()} proj</th><th>Value</th><th></th></tr></thead><tbody>${avail.map(r => `<tr><td>${r.rank}</td><td class="l stk">${F.pLink(r.p)} <span class="mute small">${esc(r.p.team || '')}</span></td><td>${esc(r.pos)}${r.prank}</td><td>${r.tier || ''}</td><td>${r.p.age ? +r.p.age + 1 : '–'}</td><td>${Math.round(r.proj)}</td><td>${Math.round(r.vor)}</td><td><button class="btn sm on" data-mdpick="${esc(r.p.id)}">Draft</button></td></tr>`).join('') || '<tr><td colspan="8" class="mute">No one left who matches.</td></tr>'}</tbody></table></div>
    <details class="card md-bd"><summary>Draft board so far</summary>${boardGrid(M)}</details>
  </div>`;
}

function resultScreen() {
  const M = byId(), teams = Array.from({ length: S.n }, (_, k) => { const rs = roster(k + 1, M); return { t: k + 1, rs, L: lineup(rs) }; }).sort((a, b) => b.L.pts - a.L.pts);
  const gradeOf = k => k === 0 ? 'A+' : k < S.n * 0.25 ? 'A' : k < S.n * 0.5 ? 'B' : k < S.n * 0.75 ? 'C' : 'D';
  const myK = teams.findIndex(x => x.t === S.mine), mine = teams[myK];
  const val = mine.rs.filter(r => !['K', 'DEF'].includes(r.pos)).map(r => ({ r, d: r.at + 1 - r.rank })).sort((a, b) => b.d - a.d);
  const steal = val[0], reach = val[val.length - 1];
  return `${settings()}<div class="stack">
    <div class="card md-grade"><h2>Your draft: <span class="fd-g fd-${gradeOf(myK)[0]}">${gradeOf(myK)}</span></h2><p>Your projected starting lineup scores <b>${Math.round(mine.L.pts)}</b> points in ${NEXT()}, ${F.ord(myK + 1)} of ${S.n} teams.${steal && steal.d > 0 ? ` Best value: ${F.pLink(steal.r.p)}, ranked ${steal.r.rank} and taken ${steal.r.at + 1}.` : ''}${reach && reach.d < -8 ? ` Biggest reach: ${F.pLink(reach.r.p)}, ranked ${reach.r.rank} and taken ${reach.r.at + 1}.` : ''}</p><p class="acts"><button class="btn on" data-mdstart>Draft again</button></p></div>
    <div class="card flush scroll"><h2>Every team, by projected starters</h2><table><thead><tr><th>Grade</th><th class="l">Team</th><th class="l">Style</th><th>Projected starters</th><th class="l">First three picks</th></tr></thead><tbody>${teams.map((x, k) => `<tr class="${x.t === S.mine ? 'me' : ''}"><td><span class="fd-g fd-${gradeOf(k)[0]}">${gradeOf(k)}</span></td><td class="l">${x.t === S.mine ? '<b>You</b>' : `Team ${x.t}`} <span class="mute small">pick ${x.t}</span></td><td class="l small">${x.t === S.mine ? '' : esc(STYLES[S.styles[x.t - 1] || 0][0])}</td><td><b>${Math.round(x.L.pts)}</b></td><td class="l small">${x.rs.slice(0, 3).map(r => esc(F.shortName(r.p.name))).join(', ')}</td></tr>`).join('')}</tbody></table></div>
    ${lineupCard('Your team', mine.L)}
    ${boardGrid(M)}
  </div>`;
}

function view() {
  const body = !S.on ? `${settings()}<div class="stack"><div class="card"><h2>How it works</h2><p>You draft against ${S.n - 1} bot managers in a ${S.rounds}-round snake draft. The bots draft from Fumbull's ${NEXT()} rankings, each with its own style (balanced, RB-heavy, WR-heavy, early QB, young players, or tight end first), and they fill their starting lineups first and take a kicker and a defense near the end. When the draft is done, every team is graded on its projected starting lineup.</p><p class="acts"><button class="btn on" data-mdstart>Start the mock draft</button></p></div></div>`
    : S.picks.length >= total() ? resultScreen() : draftScreen();
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#draft">← ${NEXT()} draft kit</a>${F.modeBar('redraft')}<h1>Mock draft</h1><p>Practise for your ${NEXT()} fantasy draft against bots that draft from Fumbull's rankings, in ${F.FMT[F.fmt]} scoring. Your draft is saved in this browser, so you can come back to it.</p></div></section>
  <section class="sec"><div class="wrap">${body}
  <p class="note">Rankings and projections from the <a href="#draft">${NEXT()} draft kit</a>: this season and last, adjusted for age, with value over a replacement starter in a ${S.n}-team league. Rookies and offseason moves aren't in yet. Grades: A+ for the top team, then A, B, C, and D by quarters of the league.</p></div></section>`;
}

document.addEventListener('click', e => {
  if (!location.hash.startsWith('#mockdraft')) return;
  const b = e.target.closest('[data-mdstart],[data-mdrestart],[data-mdpick],[data-mdauto],[data-mdsim],[data-mdpos]'); if (!b) return;
  const d = b.dataset;
  if (d.mdpos) S.pos = d.mdpos;
  else if (d.mdstart !== undefined) start();
  else if (d.mdrestart !== undefined) { S.on = false; S.picks = []; }
  else if (d.mdpick && myTurn() && !S.picks.includes(d.mdpick)) { S.picks.push(d.mdpick); S.q = ''; runBots(); }
  else if (d.mdauto !== undefined && myTurn()) { botPick(); runBots(); }
  else if (d.mdsim !== undefined) { let g = 0; while (S.picks.length < total() && g++ < 2000) botPick(); }
  save(); re();
  if (d.mdpick || d.mdauto !== undefined) document.querySelector('.md-clock')?.scrollIntoView({ block: 'nearest' });
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.md; if (!k) return;
  S[k] = +e.target.value; if (k === 'n') S.slot = Math.min(S.slot, S.n);
  if (S.on) { S.on = false; S.picks = []; } // new settings mean a new draft
  save(); re();
});
let qt = null;
document.addEventListener('input', e => {
  if (!e.target.matches('[data-mdq]')) return;
  clearTimeout(qt);
  qt = setTimeout(() => { S.q = e.target.value.slice(0, 40); re(); const q = document.querySelector('[data-mdq]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 150);
});
F.pages.push({ id: 'mockdraft', match: h => h === 'mockdraft', nav: 'fantasy', need: () => F.draftLoad?.(), view });
F.search.push(q => /mock|draft bot|practice draft|practise/.test(q) ? [{ href: '#mockdraft', l: 'Mock draft', s: 'Draft against bots using Fumbull\'s rankings' }] : []);
}
