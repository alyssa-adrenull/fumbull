/* Market values from Dynasty Dealer (data/values.json and values-hist.json, scripts/build_values.py, daily).
   Values are kept here on a 0-100 scale (Dynasty Dealer's 0-10,000 divided by 100) and always shown on their own
   scale with F.mvTxt. Shown as Dynasty Dealer assigns them: their dynasty list is superflex-based and not adjusted.
   Redraft values come per scoring format, 1QB or superflex. Their terms ask for a visible "Values by Dynasty Dealer"
   link wherever the values show: use F.mvCredit(). */
{
const F = window.Fumbull;
let V = null, Hh = null, busy = null;
F.mvLoad = () => busy ||= Promise.all(['values.json', 'values-hist.json'].map(n => fetch('data/' + n).then(r => r.ok ? r.json() : null).catch(() => null)))
  .then(([v, h]) => { V = v || { dyn: {}, red: {}, picks: [], who: {} }; Hh = h || { days: [], v: {} }; });
F.mvReady = () => !!V;
const pos = k => F.D.P[k]?.pos || V?.who[k]?.[1];
// dynasty market value 0-100 for our id or "sl:<id>"; picks by their id
F.mvDyn = k => {
  if (!V) return null;
  let v = V.dyn[k]; if (v == null) { const p = V.picks.find(x => x[0] === k); v = p?.[2]; }
  if (v == null) return null;
  return v / 100;
};
F.mvRed = k => { if (!V) return null; const f = ['ppr', 'half', 'std'].includes(F.fmt) ? F.fmt : 'ppr', v = V.red[f + (F.sf() ? '_sf' : '')]?.[k]; return v == null ? null : v / 100; };
// change in dynasty value over the last n days (null until there's history)
F.mvChange = (k, n) => {
  if (!Hh?.days.length) return null; const a = Hh.v[k]; if (!a) return null;
  const i = Math.max(0, a.length - 1 - n), then = a[i], now = a[a.length - 1];
  if (then == null || now == null || a.length - 1 - i < Math.min(n, 1)) return null;
  return (now - then) / 100;
};
F.mvDays = () => Hh?.days.length || 0;
// redraft (PPR, 1QB) value change over the last n days, from the "r" history
F.mvRedChange = (k, n) => {
  const a = Hh?.r?.[k]; if (!a || a.length < 2) return null;
  const i = Math.max(0, a.length - 1 - n), then = a[i], now = a[a.length - 1];
  return then == null || now == null ? null : (now - then) / 100;
};
// everyone and everything with a dynasty value: our players, incoming rookies and other unmatched players, and picks
F.mvAssets = () => {
  if (!V) return [];
  const out = [];
  for (const k of Object.keys(V.dyn)) {
    const p = F.D.P[k], w = V.who[k];
    if (!p && !w) continue;
    out.push({ k, name: p ? p.name : w[0], pos: p ? p.pos : w[1], team: p ? p.team : w[2], age: +(p ? p.age : w[3]) || null, rookie: p ? false : !!w[4], p, v: F.mvDyn(k) });
  }
  for (const [k, name] of V.picks) out.push({ k, name, pos: 'PICK', team: '', age: null, pick: true, v: F.mvDyn(k) });
  return out.sort((a, b) => b.v - a.v);
};
F.mvLink = a => a.p ? F.pLink(a.p) : F.esc(a.name);
// Dynasty Dealer's own number (0 to 10,000) from our 0-100 scale; signed for changes
F.mvTxt = (v, signed) => v == null ? '–' : (signed && v > 0 ? '+' : '') + Math.round(v * 100).toLocaleString('en-US');
F.mvCredit = () => V ? `Market values by <a href="${V.url || 'https://www.dynastydealer.com'}" rel="noopener">Dynasty Dealer</a>, updated ${F.esc((V.updated || '').slice(0, 10))}.` : '';
// player pages: both market values and the recent dynasty move
let asked = false;
(F.slots.player ||= []).push(p => {
  if (!['QB', 'RB', 'WR', 'TE', 'K'].includes(p.pos)) return '';
  if (!V) { if (!asked) { asked = true; F.mvLoad().then(() => { if (location.hash.startsWith('#p-')) F.route(true); }); } return ''; }
  const d = F.mvDyn(p.id), r = F.mvRed(p.id), c = F.mvChange(p.id, Math.min(7, Math.max(1, F.mvDays() - 1)));
  if (d == null && r == null) return '';
  return `<div class="card"><h2>Trade market value</h2><div class="kv"><div><span>Redraft</span><b>${F.mvTxt(r)}</b><small>${F.FMT[F.fmt] || ''}${F.sf() ? ', superflex' : ''}</small></div><div><span>Dynasty</span><b>${F.mvTxt(d)}</b><small>Superflex-based</small></div><div><span>Dynasty change</span><b>${F.mvTxt(c, true)}</b><small>Last week</small></div></div>
    <p class="note">Dynasty Dealer's values, 0 to 10,000, from real fantasy trades. ${F.mvCredit()}</p></div>`;
});
}
