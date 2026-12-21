/* Draft day trade value chart (#pickvalue, #pickvalue-<side A>~<side B> to share a trade): what every pick in
   next year's NFL Draft is worth, from what picks in each slot actually gave their teams (data/pickvalue.json from
   scripts/build_pickvalue.py: Approximate Value for the drafting team, 2000 to 2021 drafts, smoothed, pick 1 =
   1,000 points). Trade calculator: add picks to each side and see who comes out ahead. The order is projected
   from the current standings (worst record first) until the draft starts, then follows the real picks
   (data/nfldraft.json), which include traded picks. A pick in the draft after next counts as the middle of the
   next round down, the usual rule of thumb for future picks. */
{
const F = window.Fumbull, { esc } = F;
const S = { a: [], b: [], fmt: 'pts' };
let PV = null, DR = null, busy = null;
const YEAR = () => F.D.meta.season + 1;
const tot = a => a.reduce((s, v) => s + (v || 0), 0);
const load = () => busy ||= Promise.all([F.getJSON('pickvalue.json'), F.getJSON('nfldraft.json')]).then(([v, d]) => { PV = v; DR = d; if (location.hash.startsWith('#pickvalue')) F.route(true); });
// Projected order: worst record first, point differential as a rough tiebreaker; real picks once the draft starts.
function order() {
  if (DR?.picks?.length >= 32) return DR.picks.map(p => ({ n: p[0], rd: p[1], team: p[3] }));
  const ts = [...F.D.teams].sort((a, b) => (a.w + a.t / 2) / Math.max(1, a.w + a.l + a.t) - (b.w + b.t / 2) / Math.max(1, b.w + b.l + b.t) || (a.pf - a.pa) - (b.pf - b.pa));
  const out = []; for (let rd = 1; rd <= 7; rd++) ts.forEach((t, i) => out.push({ n: (rd - 1) * 32 + i + 1, rd, team: t.id }));
  return out;
}
const val = n => PV.v[Math.min(PV.v.length, Math.max(1, n)) - 1] || 0;
const futVal = rd => val(rd < 7 ? rd * 32 + 16 : 250);
const OD = () => order();
const pickOf = (tok, od) => {
  if (/^n[1-7]$/.test(tok)) { const rd = +tok[1]; return { tok, lab: `${YEAR() + 1} round ${rd}`, sub: 'Future pick', v: futVal(rd) }; }
  const p = od.find(x => x.n === +tok); if (!p) return null;
  const inRd = p.n - (p.rd - 1) * 32;
  return { tok, lab: `Pick ${p.n} (${p.rd}.${String(inRd).padStart(2, '0')})`, sub: p.team, v: val(p.n) };
};
const parse = h => { const m = h.match(/^pickvalue-([\w.]*)~([\w.]*)$/); if (m) { S.a = m[1] ? m[1].split('.') : []; S.b = m[2] ? m[2].split('.') : []; } };
const link = () => `#pickvalue-${S.a.join('.')}~${S.b.join('.')}`;

function view(h) {
  if (!PV) { load(); return F.loadingHTML('Loading the pick value chart…'); }
  parse(h);
  const od = OD(), live = DR?.picks?.length >= 32;
  const A = S.a.map(t => pickOf(t, od)).filter(Boolean), B = S.b.map(t => pickOf(t, od)).filter(Boolean);
  const ta = tot(A.map(x => x.v)), tb = tot(B.map(x => x.v));
  const opts = `<option value="">Add a pick…</option>${[1, 2, 3, 4, 5, 6, 7].map(rd => `<optgroup label="Round ${rd}">${od.filter(p => p.rd === rd).map(p => `<option value="${p.n}">Pick ${p.n}: ${esc(p.team)} (${Math.round(val(p.n))})</option>`).join('')}</optgroup>`).join('')}<optgroup label="${YEAR() + 1} picks">${[1, 2, 3, 4, 5, 6, 7].map(rd => `<option value="n${rd}">${YEAR() + 1} round ${rd} (${Math.round(futVal(rd))})</option>`).join('')}</optgroup>`;
  const side = (k, list, tot, title) => `<div class="card"><h2>${title}</h2><ul class="pv-list">${list.length ? list.map((x, i) => `<li><span><b>${esc(x.lab)}</b> <span class="mute small">${esc(x.sub)}</span></span><span><b>${Math.round(x.v)}</b> <button class="linkbtn" data-pvrm="${k}.${i}" aria-label="Remove ${esc(x.lab)}">✕</button></span></li>`).join('') : '<li class="mute">No picks yet</li>'}</ul>
    <label class="pv-add"><span class="vh">Add a pick to ${title}</span><select data-pvadd="${k}">${opts}</select></label><p class="pv-tot">Total <b>${Math.round(tot)}</b> points</p></div>`;
  let verdict = '<p class="verdict">Add picks to both sides to value a trade.</p>';
  if (A.length && B.length) {
    const diff = ta - tb, rel = Math.abs(diff) / Math.max(ta, tb);
    // the pick closest in value to the gap, from the side that's short
    const gap = Math.abs(diff), fix = od.reduce((best, p) => Math.abs(val(p.n) - gap) < Math.abs(val(best.n) - gap) ? p : best, od[0]);
    verdict = rel < 0.05 ? `<p class="verdict">Fair trade: the two sides are within ${Math.round(rel * 100)}% of each other (${Math.round(ta)} against ${Math.round(tb)}).</p>`
      : `<p class="verdict"><b>${diff > 0 ? 'Side B' : 'Side A'}</b> wins this trade by ${Math.round(gap)} points (${Math.round(rel * 100)}%). To even it out, ${diff > 0 ? 'side B' : 'side A'} could add about pick ${fix.n} (${Math.round(val(fix.n))} points).</p>`;
  }
  // chart: value by pick, with the picks in this trade called out in the table below it
  const xs = PV.v.map((_, i) => String(i + 1));
  const chart = F.lineChart({ aria: 'Draft pick value by pick number', xName: 'Pick', x: xs, labelW: 34, noDots: true, zero: true, fmt: v => String(Math.round(v)),
    series: [{ name: 'Value', vals: PV.v }], tipX: i => `Pick ${i + 1}, round ${Math.min(7, Math.floor(i / 32) + 1)}` });
  const rounds = [1, 2, 3, 4, 5, 6, 7].map(rd => { const f = (rd - 1) * 32 + 1, l = rd * 32; return [rd, val(f), val(f + 15), val(l), tot(Array.from({ length: 32 }, (_, i) => val(f + i)))]; });
  const allRd = tot(rounds.map(r => r[4]));
  const eq = [[1, 'No. 1 pick'], [10, 'Pick 10'], [32, 'Last pick of round 1']].map(([n, l]) => {
    // two picks that add up to about the same value, both later than n
    let best = null; for (let i = n + 1; i <= 120; i++) for (let j = i + 1; j <= 160; j++) { const d = Math.abs(val(i) + val(j) - val(n)); if (!best || d < best.d) best = { i, j, d }; }
    return `<div><span>${l}</span><b>${Math.round(val(n))}</b><small>about picks ${best.i} + ${best.j}</small></div>`;
  }).join('');
  return `<section class="hero ink"><div class="wrap"><a class="crumb" href="#nfldraft">← ${YEAR()} NFL Draft</a><h1>Draft pick trade value chart</h1><p>What every pick in the ${YEAR()} NFL Draft is worth, from what each draft slot has actually given teams since 2000, and a calculator for draft day trades.</p></div></section>
  <section class="sec"><div class="wrap">
    <div class="stack">
      <div class="card">${verdict}<p class="mute small">${live ? 'Order: the real draft so far, traded picks included.' : 'Order: projected from the current standings (worst record first); traded picks and compensatory picks aren\'t included, so add the slot you mean.'} ${A.length || B.length ? `<a href="${link()}" data-pvshare>Link to this trade</a> · <button class="linkbtn" data-pvclear="1">Clear</button>` : ''}</p></div>
      <div class="grid2">${side('a', A, ta, 'Side A gives')}${side('b', B, tb, 'Side B gives')}</div>
      <div class="card"><h2>Value by pick</h2>${chart}<div class="kv">${eq}</div></div>
      <div class="card flush scroll"><h2>Round by round</h2><table><thead><tr><th>Round</th><th>First pick</th><th>Middle pick</th><th>Last pick</th><th>Share of the draft's value</th></tr></thead><tbody>${rounds.map(r => `<tr><td>${r[0]}</td><td>${Math.round(r[1])}</td><td>${Math.round(r[2])}</td><td>${Math.round(r[3])}</td><td>${Math.round(r[4] / allRd * 100)}%</td></tr>`).join('')}</tbody></table></div>
    </div>
    <p class="note">Each pick's value is what players taken in that slot gave the team that drafted them, measured by Approximate Value (AV) from nflverse's draft data while on that team, averaged over the 2000 to 2021 drafts and smoothed into one curve. What a late pick gives (about what an undrafted player gives) is taken off, and pick 1 is set to 1,000 points. It doesn't count what the rookie contract costs, so top picks may be worth a little less than this to a team. ${YEAR() + 1} picks count as the middle of the next round down. Draft data from nflverse. <a href="/how-it-works/#history-and-draft-charts">How it works</a>.</p>
  </div></section>`;
}
document.addEventListener('change', e => {
  const s = e.target.closest('[data-pvadd]'); if (!s || !s.value) return;
  S[s.dataset.pvadd].push(s.value); location.hash = link();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pvrm],[data-pvclear]'); if (!b) return;
  if (b.dataset.pvclear) { S.a = []; S.b = []; } else { const [k, i] = b.dataset.pvrm.split('.'); S[k].splice(+i, 1); }
  location.hash = link();
});
F.pages.push({ id: 'pickvalue', match: h => h === 'pickvalue' || h.startsWith('pickvalue-'), nav: 'teams', view });
F.search.push(q => /pick value|trade value chart|draft trade|jimmy johnson|draft chart/.test(q) ? [{ href: '#pickvalue', l: 'Draft pick trade value chart', s: 'What every NFL Draft pick is worth' }] : []);
}
