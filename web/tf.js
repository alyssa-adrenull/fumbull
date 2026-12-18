/* Team (and, on /players/, position) filter for the static directory pages (/players/, /teams/).
   Same picker as the app: a team dropdown plus AFC/NFC, division, and team chips.
   Items carry data-team="BUF"; boxes with data-tfbox hide when none of their items show.
   The choice lives in the link (?div=afc-west&team=kc) so a filtered page can be shared. */
(function () {
  var mount = document.getElementById('tf');
  if (!mount) return;
  var teams = JSON.parse(mount.getAttribute('data-teams')).map(function (t) { return { id: t[0], name: t[1], conf: t[2], div: t[2] + ' ' + t[3] }; });
  var T = {}; teams.forEach(function (t) { T[t.id] = t; });
  var divs = teams.map(function (t) { return t.div; }).filter(function (d, i, a) { return a.indexOf(d) === i; }).sort();
  var slug = function (x) { return x.toLowerCase().replace(/\s+/g, '-'); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var POS = JSON.parse(mount.getAttribute('data-pos') || '[]');
  var POS_NAME = { QB: 'Quarterbacks', RB: 'Running backs', WR: 'Wide receivers', TE: 'Tight ends', OL: 'Offensive line', DL: 'Defensive line', LB: 'Linebackers', DB: 'Defensive backs', K: 'Kickers', P: 'Punters', LS: 'Long snappers', Other: 'Other' };
  var TF = { div: '', team: '', pos: '' };
  var q = new URLSearchParams(location.search), d = (q.get('div') || '').toLowerCase(), tm = (q.get('team') || '').toUpperCase();
  TF.div = (d === 'afc' || d === 'nfc') ? d.toUpperCase() : (divs.filter(function (x) { return slug(x) === d; })[0] || '');
  TF.team = T[tm] ? tm : '';
  if (TF.team && !TF.div) TF.div = T[TF.team].div;
  var qp = (q.get('pos') || '').toLowerCase();
  TF.pos = POS.filter(function (x) { return x.toLowerCase() === qp; })[0] || '';
  var norm = function (x) { return String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim(); };
  var box = document.getElementById('tf-q');
  // college picker: built once from the rows (data-col, several schools split by ';')
  var colBox = document.getElementById('tf-col'), colCount = {};
  [].forEach.call(document.querySelectorAll('[data-col]'), function (el) { el.getAttribute('data-col').split(';').forEach(function (c) { if (c) colCount[c] = (colCount[c] || 0) + 1; }); });
  TF.col = q.get('college') || '';
  if (colBox) {
    colBox.innerHTML = '<select id="tf-colsel" aria-label="Filter by college"><option value="">Any college</option>' + Object.keys(colCount).sort().map(function (c) {
      return '<option value="' + esc(c) + '"' + (TF.col === c ? ' selected' : '') + '>' + esc(c) + ' (' + colCount[c] + ')</option>'; }).join('') + '</select>';
    colBox.addEventListener('change', function (e) { TF.col = e.target.value; draw(); });
  }
  TF.q = norm(q.get('q') || '');
  if (box) box.value = q.get('q') || '';
  var items = [].slice.call(document.querySelectorAll('[data-team]'));
  items.forEach(function (el) { var a = el.querySelector('a'); el._n = el.hasAttribute('data-pos') && a ? norm(a.textContent) : ''; });

  function inDiv(t) { return TF.div.indexOf(' ') > -1 ? t.div === TF.div : t.conf === TF.div; }
  function ok(id) { var t = T[id]; if (!t || (!TF.div && !TF.team)) return true; return TF.team ? id === TF.team : inDiv(t); }
  function chip(attr, val, label, on, title) {
    return '<button type="button" data-' + attr + '="' + esc(val) + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</button>';
  }
  function draw() {
    var conf = TF.div.split(' ')[0];
    var dv = conf ? divs.filter(function (x) { return x.indexOf(conf) === 0; }) : [];
    var ts = TF.div ? teams.filter(inDiv).sort(function (a, b) { return a.id < b.id ? -1 : 1; }) : [];
    var pick = '<label class="tfpick"><select id="tf-team" aria-label="Pick a team"><option value="">Pick a team…</option>' + divs.map(function (x) {
      return '<optgroup label="' + esc(x) + '">' + teams.filter(function (t) { return t.div === x; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; }).map(function (t) {
        return '<option value="' + t.id + '"' + (TF.team === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('') + '</select></label>';
    mount.innerHTML = pick
      + '<div class="seg">' + chip('tfdiv', '', 'All teams', !TF.div) + chip('tfdiv', 'AFC', 'AFC', conf === 'AFC') + chip('tfdiv', 'NFC', 'NFC', conf === 'NFC') + '</div>'
      + (dv.length ? '<div class="seg">' + dv.map(function (x) { return chip('tfdiv', x, x.split(' ')[1], TF.div === x, x); }).join('') + '</div>' : '')
      + (ts.length ? '<div class="seg tfteams">' + ts.map(function (t) { return chip('tfteam', t.id, t.id, TF.team === t.id, t.name); }).join('') + '</div>' : '')
      + (POS.length ? '<div class="tfpos" role="group" aria-label="Filter by position"><div class="seg">' + chip('tfpos', '', 'All positions', !TF.pos) + POS.map(function (x) { return chip('tfpos', x, x, TF.pos === x, POS_NAME[x] || x); }).join('') + '</div></div>' : '');
    var n = 0;
    items.forEach(function (el) { var on = ok(el.getAttribute('data-team')) && (!TF.pos || !el.hasAttribute('data-pos') || el.getAttribute('data-pos') === TF.pos) && (!TF.q || !el._n || el._n.indexOf(TF.q) > -1) && (!TF.col || !el.hasAttribute('data-col') || el.getAttribute('data-col').split(';').indexOf(TF.col) > -1); el.hidden = !on; if (on && el.hasAttribute('data-count')) n += +el.getAttribute('data-count'); });
    document.querySelectorAll('[data-tfbox]').forEach(function (b) { b.hidden = !b.querySelector('[data-team]:not([hidden])'); });
    var out = document.getElementById('tf-count'), unit = mount.getAttribute('data-unit') || 'players';
    if (out) {
      var word = n === 1 ? unit.replace(/s$/, '') : unit;
      out.textContent = !(TF.div || TF.team || TF.pos || TF.q || TF.col) ? ''
        : n ? 'Showing ' + n.toLocaleString() + ' ' + word + '.'
        : 'No ' + unit + ' match' + (TF.q ? ' \u201c' + box.value.trim() + '\u201d' : '') + '. Try another name or clear a filter.';
    }
    var p = new URLSearchParams();
    if (TF.div) p.set('div', slug(TF.div)); if (TF.team) p.set('team', TF.team.toLowerCase()); if (TF.pos) p.set('pos', TF.pos.toLowerCase()); if (TF.q && box) p.set('q', box.value.trim()); if (TF.col) p.set('college', TF.col);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }
  mount.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-tfdiv')) { TF.div = b.getAttribute('data-tfdiv'); TF.team = ''; }
    else if (b.hasAttribute('data-tfpos')) TF.pos = b.getAttribute('data-tfpos');
    else if (b.hasAttribute('data-tfteam')) { var id = b.getAttribute('data-tfteam'); TF.team = TF.team === id ? '' : id; }
    draw();
  });
  if (box) box.addEventListener('input', function () { TF.q = norm(box.value); draw(); });
  mount.addEventListener('change', function (e) {
    if (e.target.id !== 'tf-team') return;
    TF.team = e.target.value; if (TF.team) TF.div = T[TF.team].div; draw();
  });
  draw();
})();
