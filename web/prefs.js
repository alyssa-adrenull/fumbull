/* Display settings: text size (standard, large, larger) and a high-contrast theme, saved in this browser
   (localStorage fumbull.a11y). Loaded in each page's <head>, so the settings apply before the page draws;
   it also adds the "Aa" button beside the colour theme button, which opens the settings. Also opened by any
   element with data-a11y. CSS: :root[data-text] and :root[data-contrast] in app.css. Also remembers which footer
   link groups are folded shut. And it spots the Android app (android/), which shows these same pages: there it marks
   <html data-app> and loads appmode.js, which leaves out what the app can't have. */
(function () {
  if (window.FumbullPrefs) return;
  // The app opens /?app=android, and any link it opens names the app as the referrer. Kept for this tab only
  // (sessionStorage), because the app shares its other storage with Chrome, where the full site should stay.
  var app = /^android-app:\/\/com\.fumbull\.app(\/|$)/.test(document.referrer) || /[?&]app=android(&|$)/.test(location.search);
  try { if (app) sessionStorage.setItem('fumbull.app', '1'); else app = sessionStorage.getItem('fumbull.app') === '1'; } catch { /* no storage: the check above still works */ }
  if (app) {
    document.documentElement.dataset.app = 'android';
    // written into the page so it runs before the page's own scripts
    if (document.readyState === 'loading') document.write('<script src="/appmode.js"><\/script>');
  }
  var d = document.documentElement, KEY = 'fumbull.a11y';
  var get = function () { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  var apply = function (p) {
    if (p.text === 'lg' || p.text === 'xl') d.dataset.text = p.text; else delete d.dataset.text;
    if (p.contrast === 'high') d.dataset.contrast = 'high'; else delete d.dataset.contrast;
  };
  var set = function (k, v) {
    var p = get(); if (v) p[k] = v; else delete p[k];
    try { localStorage.setItem(KEY, Object.keys(p).length ? JSON.stringify(p) : 'null'); } catch { /* private mode: still applies for this page */ }
    apply(p);
    window.dispatchEvent(new Event('resize')); // charts and pinned table headers measure again
  };
  apply(get());
  var OPTS = [['text', 'Text size', [['', 'Standard'], ['lg', 'Large'], ['xl', 'Larger']]], ['contrast', 'Contrast', [['', 'Standard'], ['high', 'High contrast']]]];
  var dlg = null;
  function render() {
    var p = get();
    dlg.querySelector('.a11y-body').innerHTML = OPTS.map(function (o) {
      return '<fieldset><legend>' + o[1] + '</legend><div class="seg">' + o[2].map(function (x) {
        var on = (p[o[0]] || '') === x[0];
        return '<button type="button" data-a11yset="' + o[0] + '" data-v="' + x[0] + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + x[1] + '</button>';
      }).join('') + '</div></fieldset>';
    }).join('');
  }
  function open() {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'a11y-dlg'; dlg.setAttribute('aria-labelledby', 'a11y-h');
      dlg.innerHTML = '<div class="a11y-top"><h2 id="a11y-h">Display settings</h2><button type="button" class="linkbtn" data-a11yclose aria-label="Close display settings">✕</button></div><div class="a11y-body"></div>' +
        '<p class="small mute">Saved in this browser only. Your device\'s own text size and contrast settings work too, and the colour theme button beside this one switches light and dark.</p>';
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function (e) {
        var b = e.target.closest('[data-a11yset]');
        if (b) { set(b.dataset.a11yset, b.dataset.v); render(); var nb = dlg.querySelector('[data-a11yset="' + b.dataset.a11yset + '"][data-v="' + b.dataset.v + '"]'); if (nb) nb.focus(); return; }
        if (e.target.closest('[data-a11yclose]') || e.target === dlg) dlg.close();
      });
    }
    render();
    dlg.showModal();
  }
  function addButton() {
    var t = document.getElementById('theme');
    if (t && !document.getElementById('a11y')) {
      var b = document.createElement('button');
      b.type = 'button'; b.id = 'a11y'; b.className = 'theme a11y-btn'; b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-label', 'Display settings: text size and contrast'); b.title = 'Text size and contrast';
      b.innerHTML = '<span aria-hidden="true">Aa</span>';
      t.parentNode.insertBefore(b, t);
    }
  }
  document.addEventListener('click', function (e) { if (e.target.closest('#a11y,[data-a11y]')) { e.preventDefault(); open(); } });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
  // Footer link groups are <details>; remember the ones a visitor folds shut (localStorage fumbull.footshut,
  // a list of header names) so they stay shut on every page.
  var FK = 'fumbull.footshut';
  var shut = function () { try { return JSON.parse(localStorage.getItem(FK)) || []; } catch { return []; } };
  // On phones the groups start folded, so the list holds the ones opened instead (fumbull.footopen).
  var phone = window.matchMedia('(max-width:700px)').matches;
  if (phone) FK = 'fumbull.footopen';
  function foldFoot() {
    var s = shut();
    document.querySelectorAll('.foot-nav details').forEach(function (x) { if ((s.indexOf(x.querySelector('summary').textContent) >= 0) !== phone) x.open = false; });
  }
  // Save on the visitor's own click (Enter and Space on a summary click too), not on 'toggle', which also fires
  // as the page parses each <details open>.
  document.addEventListener('click', function (e) {
    var sm = e.target.closest && e.target.closest('.foot-nav summary'); if (!sm) return;
    setTimeout(function () {
      var h = sm.textContent, s = shut().filter(function (n) { return n !== h; });
      if (sm.parentNode.open === phone) s.push(h);
      try { localStorage.setItem(FK, JSON.stringify(s)); } catch { /* private mode: folds for this page only */ }
    });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', foldFoot); else foldFoot();
  window.FumbullPrefs = { open: open, set: set, get: get };
})();
