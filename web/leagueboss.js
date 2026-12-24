/* Commissioner fixes and the commissioner log (#league-<code>-log) in full fantasy leagues, for leagues.js, which calls this BOSS.
   - The server's side is accounts/league_boss.py. The rest of the commissioner's tools are in settings() in leagues.js.
   - The log has only what the commissioner changed. Everyone who can see the league can read it. An entry looks like one in the
     league's activity, and said() in leagues.js turns both into words, with line() here for the kinds that are only in this file.
   - Fixing a lineup from a week that's over: X.fix is the lineup being put together, a list of [spot, player id or ''], and nothing
     changes until it's saved. */
{
const F = window.Fumbull, { esc } = F;
F.leagueBoss = ({ S, R, T, nm, link, f2, lab, slots, redraw, send, load, said, when }) => {
const FITS = { FLEX: ['RB', 'WR', 'TE'], SFLEX: ['QB', 'RB', 'WR', 'TE'] }, fits = (r, s) => (FITS[s] || [s]).includes(r[2]);
const X = { log: null, v: '', fix: null, open: false };
const names = xs => xs.map(x => `<b>${esc(x)}</b>`).join(', ').replace(/, ([^,]*)$/, xs.length > 2 ? ', and $1' : ' and $1');

/* ---------- the log ---------- */
const stamp = () => S.code + S.H.v;
async function loadLog() { const v = stamp(); try { X.log = (await F.account.api('full/log?code=' + S.code)).log; } catch { X.log = null; } X.v = v; }
const need = tab => tab === 'log' && X.v !== stamp() ? loadLog : null;
const swapped = d => [d.on?.length ? `${names(d.on)} started` : '', d.sat?.length ? `${names(d.sat)} sat` : ''].filter(Boolean).join(', and ');
const line = (kind, i, d) => ({
  lineup: () => `The commissioner changed <b>${nm(i)}</b>'s lineup${swapped(d) && `: ${swapped(d)}`}`,
  fixed: () => `The commissioner fixed <b>${nm(i)}</b>'s week ${d.at} lineup${swapped(d) && `: ${swapped(d)}`}. ${d.was === d.pts ? 'The score stayed the same' : `The score went from ${f2(d.was)} to ${f2(d.pts)}`}`,
  heir: () => `<b>${nm(i)}</b> took over as commissioner`, restart: () => 'The commissioner started the season over',
  approve: () => `The commissioner approved a trade between <b>${nm(i)}</b> and <b>${nm(d.to)}</b> early`,
  answer: () => `The commissioner ${d.yes ? 'accepted' : 'declined'} <b>${nm(d.to)}</b>'s trade offer for <b>${nm(i)}</b>, which has no manager`,
}[kind]?.() || '');
// Only the rules that changed, from what to what. Entries from before the log kept the old ones have no d.old.
const hours = n => n ? `${n} hours` : 'none', week = n => n ? `week ${n}` : 'none', BID = { faab: 'secret bids', order: 'taking turns', none: 'none' };
const RULES = { waivers: ['waivers', x => BID[x]], review: ['trade review', hours], deadline: ['trade deadline', week], rivalry: ['rivalry week', week], losers: ['loser\'s bracket', x => x ? 'on' : 'off'] };
const rules = d => { const ks = Object.keys(d.old || {}).filter(k => RULES[k]); return ks.length ? `The commissioner changed the rules: ${ks.map(k => `${RULES[k][0]} from ${RULES[k][1](d.old[k])} to ${RULES[k][1](d[k])}`).join('; ')}` : ''; };
function log() {
  if (!X.log) return F.empty('The log didn\'t load', 'Check your connection and reload the page.');
  return `<div class="card"><h2>Commissioner log</h2><p class="small mute">Every change the commissioner makes to a lineup, roster, score, trade, or rule this season. Everyone in the league can see it, and nobody can edit it.</p>${X.log.length ? `<ul class="fl-log">${X.log.map(x => `<li><span>${said(x)}</span><small class="mute">${x[1] ? `Week ${x[1]}` : 'Offseason'}, ${when(x[2])}</small></li>`).join('')}</ul>` : '<p>Nothing yet. The commissioner hasn\'t changed anything.</p>'}</div>`;
}

/* ---------- fixing a week that's over ---------- */
const reason = (v = '') => `<label class="small grow">Reason (optional, everyone sees it) <input name="why" maxlength="140" value="${esc(v)}" placeholder="The site was down"></label>`;
const weeks = () => { const h = S.H; return h.owner && !h.over && !h.off && h.wk < h.pstart ? Array.from({ length: h.wk - h.start }, (_, k) => h.wk - 1 - k) : []; };
const key = i => `${S.code} ${S.H.at} ${T(i).id}`;
function start(i) {
  const left = S.H.lines[i].filter(r => r[4] && r[4] !== 'IR');
  X.fix = { k: key(i), why: '', rows: R.SPOTS.flatMap(s => Array.from({ length: slots()[s] || 0 }, () => { const k = left.findIndex(r => r[4] === s); return [s, k < 0 ? '' : left.splice(k, 1)[0][0]]; })) };
}
const ptsOf = (i, p) => S.H.lines[i].find(r => r[0] === p)?.[5] || 0;
const total = i => Math.round((X.fix.rows.reduce((t, [, p]) => t + ptsOf(i, p), 0) + (S.H.adj[i] || 0)) * 100) / 100;
const how = (p, q) => p > q ? 'win' : p < q ? 'loss' : 'tie';
function change(i) {
  const h = S.H, was = h.score[i], now = total(i), g = h.games.find(g => g[0] === h.at && (g[1] === i || g[2] === i)), foe = g && (g[1] === i ? g[2] : g[1]), them = foe == null ? null : h.score[foe];
  const a = how(was, them), b = how(now, them);
  return `<b>${f2(was)}</b> now, <b>${f2(now)}</b> after the fix.${them == null || a === b ? '' : ` That turns ${nm(i)}'s ${a} against ${nm(foe)} into a ${b}, and changes the standings.`}`;
}
function fixCard(i) {
  const h = S.H; if (!weeks().includes(h.at) || !h.lines[i].length) return '';
  if (X.open) { X.open = false; start(i); }
  if (X.fix?.k !== key(i)) return `<div class="card fl-note fl-row"><p>Was this lineup wrong? You can change who started in week ${h.at}, and the score follows.</p><button class="btn" data-lbfix="${i}">Fix this lineup</button></div>`;
  const pool = [...h.lines[i]].sort((a, b) => (b[5] || 0) - (a[5] || 0));
  const row = ([s, p], k) => `<label><span class="fl-spot bbd-${s}">${lab(s)}</span><select data-lbspot="${k}" data-team="${i}" id="lb-${k}" aria-label="${lab(s)}, spot ${k + 1}"><option value="">Empty</option>${pool.filter(r => fits(r, s)).map(r => `<option value="${esc(r[0])}" ${r[0] === p ? 'selected' : ''}>${esc(r[1])}, ${r[5] == null ? 'didn\'t play' : f2(r[5])}${r[4] === 'IR' ? ' (injured reserve)' : ''}</option>`).join('')}</select></label>`;
  return `<div class="card" id="lb-fix"><h2>Fix ${nm(i)}'s week ${h.at} lineup</h2><p class="small mute">Pick who should have started. Someone who's already in another spot trades places. Only players who were on the team that week are here.</p>
    <form id="fl-fix" data-team="${i}"><div class="lb-spots">${X.fix.rows.map(row).join('')}</div><p role="status">${change(i)}</p><div class="ac-form">${reason(X.fix.why)}</div>
    <div class="controls bb-acts nofilt"><button class="btn on" type="submit">Save the fix</button><button type="button" class="btn" data-lbcancel="1">Cancel</button></div></form></div>`;
}
const fixing = i => X.fix?.k === key(i) && weeks().includes(S.H.at);
const pastForm = () => { const ws = weeks(); return ws.length ? `<h3>Fix a past lineup</h3><form id="fl-past" class="ac-form">${F.select('id="fl-p-team" name="team"', 'Team', S.H.teams.map((t, i) => [i, t.name]), 0)}${F.select('id="fl-p-wk" name="wk"', 'Week', ws.map(w => [w, w]), ws[0])}<button class="btn" type="submit">Open the lineup</button></form><p class="note">Change who started in a week that's over. The score, the result, and the standings follow. Past weeks are final once the playoffs start.</p>` : ''; };

document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-lbfix],[data-lbcancel]'); if (!b || !S.H) return;
  if (b.dataset.lbfix) start(+b.dataset.lbfix); else X.fix = null;
  S.msg = ''; redraw(); if (X.fix) document.getElementById('lb-0')?.focus({ preventScroll: true });
});
document.addEventListener('change', e => {
  const k = e.target.dataset?.lbspot; if (k == null || !X.fix) return;
  const rows = X.fix.rows, me = rows[+k], p = e.target.value, other = p && rows.find(r => r !== me && r[1] === p), out = S.H.lines[+e.target.dataset.team].find(r => r[0] === me[1]);
  if (other) other[1] = out && fits(out, other[0]) ? out[0] : '';
  me[1] = p; redraw();
});
document.addEventListener('input', e => { if (X.fix && e.target.form?.id === 'fl-fix' && e.target.name === 'why') X.fix.why = e.target.value; });
document.addEventListener('submit', async e => {
  const f = e.target; if (!S.H || !/^fl-(fix|past)$/.test(f.id)) return;
  e.preventDefault();
  if (f.id === 'fl-past') { S.see = +f.elements.team.value; S.as = null; S.wk = +f.elements.wk.value; X.open = true; await load(S.code); location.hash = link('team').slice(1); return; }
  const wk = S.H.at;
  if (await send('boss', { do: 'lineup', team: T(+f.dataset.team).id, wk, spots: Object.fromEntries(X.fix.rows.filter(r => r[1]).map(([s, p]) => [p, s])), why: X.fix.why }, `Week ${wk} is fixed, and it's in the commissioner log.`)) { X.fix = null; redraw(); }
});
return { need, log, line, rules, reason, fixCard, fixing, pastForm };
};
}
