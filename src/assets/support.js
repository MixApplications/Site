/* Support page: pick an app, pick a topic, or search. Without JavaScript every
   answer is already on the page and openable; this only narrows the list.
   Every control sets state, so a repeated or late tap just re-applies the same
   state and can never do work twice. */
(function () {
  'use strict';
  var input = document.getElementById('kbsearch');
  var apps = document.getElementById('kbapps');
  var filters = document.getElementById('kbfilters');
  var count = document.getElementById('kbcount');
  var none = document.getElementById('noresult');
  if (!input || !apps || !filters) return;

  var items = [].slice.call(document.querySelectorAll('details.q'));
  var groups = [].slice.call(document.querySelectorAll('.group'));
  var appButtons = [].slice.call(apps.querySelectorAll('button[data-app]'));
  var catButtons = [].slice.call(filters.querySelectorAll('button[data-cat]'));
  var known = appButtons.map(function (b) { return b.dataset.app; });
  var state = { app: 'all', cat: 'all' };

  function appsOf(d) { return (d.dataset.app || '').split(/\s+/); }
  function index() {
    items.forEach(function (d) { d.dataset.text = d.textContent.toLowerCase().replace(/\s+/g, ' '); });
  }

  function fromUrl() {
    var m = /[?&]app=([a-z0-9-]+)/.exec(location.search);
    return m && known.indexOf(m[1]) !== -1 ? m[1] : 'all';
  }

  function render() {
    var q = input.value.trim().toLowerCase();
    var shown = 0;
    var catsForApp = {};

    items.forEach(function (d) {
      var okApp = state.app === 'all' || appsOf(d).indexOf(state.app) !== -1;
      if (okApp) catsForApp[d.dataset.cat] = true;
    });
    // a topic with no answers for this app is hidden, and cannot stay selected
    if (state.cat !== 'all' && !catsForApp[state.cat]) state.cat = 'all';
    catButtons.forEach(function (b) {
      var c = b.dataset.cat;
      b.hidden = c !== 'all' && !catsForApp[c];
      b.setAttribute('aria-pressed', String(c === state.cat));
    });
    appButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.app === state.app)); });

    items.forEach(function (d) {
      var show = (state.app === 'all' || appsOf(d).indexOf(state.app) !== -1) &&
                 (state.cat === 'all' || d.dataset.cat === state.cat) &&
                 (!q || d.dataset.text.indexOf(q) !== -1);
      d.classList.toggle('hidden', !show);
      if (!show) d.open = false;
      if (show) shown++;
    });
    groups.forEach(function (g) { g.classList.toggle('hidden', !g.querySelector('details.q:not(.hidden)')); });
    none.classList.toggle('hidden', shown !== 0);
    var tpl = count.dataset.tpl || '{n} answers';
    count.textContent = tpl.replace('{n}', String(shown));
  }

  function setApp(app, push) {
    if (known.indexOf(app) === -1) app = 'all';
    if (app === state.app) { render(); return; }
    state.app = app;
    if (push !== false && window.history && history.replaceState) {
      var url = location.pathname + (app === 'all' ? '' : '?app=' + app) + location.hash;
      try { history.replaceState(null, '', url); } catch (e) {}
    }
    render();
  }

  apps.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-app]');
    if (b) setApp(b.dataset.app);
  });
  filters.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-cat]');
    if (!b) return;
    state.cat = b.dataset.cat;
    render();
  });
  input.addEventListener('input', render);
  document.addEventListener('i18n:applied', function () { index(); render(); });

  index();
  state.app = fromUrl();
  render();

  // keep the chosen app's chip in view on narrow screens
  var active = apps.querySelector('button[aria-pressed=true]');
  if (active && active.scrollIntoView && state.app !== 'all') {
    try { active.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {}
  }
})();

/* Email form: the browser's own required check stops an empty field, and the message
   needs a few real letters; then the user's email app opens with the subject and body
   filled in. Labels are read from the page, so the email uses the page's language.
   After a send the form is cleared and the button waits 1 minute (countdown on the
   button, kept across reloads), so coming back to the site does not send the same email again. */
(function () {
  'use strict';
  var form = document.getElementById('mailform');
  if (!form) return;
  var to = form.getAttribute('action').replace(/^mailto:/, '');
  var app = document.getElementById('mf-app');
  var what = document.getElementById('mf-what');
  var phone = document.getElementById('mf-phone');
  var tooShort = document.getElementById('mf-short');
  var send = form.querySelector('button[type=submit]');
  var busy = false;
  var WAIT_MS = 60000, KEY = 'mixapp.mailWait', end = 0, timer = 0;
  try { end = +localStorage.getItem(KEY) || 0; } catch (e) {}
  // shows the time left as m:ss after the button's text (CSS reads data-wait, so the translated label is untouched)
  function countdown() {
    clearTimeout(timer);
    var ms = end - Date.now();
    if (ms > WAIT_MS) ms = 0;   // the phone's clock went back: do not lock the button for longer than the wait
    var s = Math.ceil(ms / 1000);
    busy = s > 0; send.disabled = busy;
    if (busy) {
      send.setAttribute('data-wait', Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2));
      timer = setTimeout(countdown, 1000);
    } else {
      send.removeAttribute('data-wait');
      try { localStorage.removeItem(KEY); } catch (e) {}
    }
  }
  countdown();
  var MIN_WORDS = 3;   // "الاعلانات لا تعمل" / "ads not working" pass; "not working", "ok" or nothing do not
  function label(el) { var l = form.querySelector('label[for="' + el.id + '"]'); return l ? l.textContent.trim() : ''; }
  // Intl.Segmenter also finds words in Chinese, Japanese and Thai, which use no spaces;
  // without it, words are runs of letters/digits between spaces and punctuation
  function words(s) {
    if (window.Intl && Intl.Segmenter) {
      var n = 0, it = new Intl.Segmenter(document.documentElement.lang || undefined, { granularity: 'word' }).segment(s);
      for (var seg of it) if (seg.isWordLike) n++;
      return n;
    }
    return (s.match(/[\p{L}\p{N}]+/gu) || []).length;
  }
  // too few words: block the send and ask for more details (the message names the minimum).
  // After a blocked send the reason also stays under the box, since the browser's own
  // bubble fades after a few seconds on phones.
  var tried = false;
  // the browser would block an invalid send before 'submit' fires, so the reason below
  // would never show; this script runs the same checks itself (reportValidity below)
  form.noValidate = true;
  function checkWhat() {
    var bad = words(what.value) < MIN_WORDS;
    what.setCustomValidity(bad ? tooShort.textContent.trim() : '');
    tooShort.hidden = !(tried && bad);
    what.setAttribute('aria-invalid', String(tried && bad));
  }
  what.addEventListener('input', checkWhat);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    // spaces alone count as empty
    phone.value = phone.value.trim(); what.value = what.value.trim();
    tried = true;
    checkWhat();
    if (!form.reportValidity()) return;
    var lines = ['mf-app', 'mf-phone', 'mf-ver', 'mf-usb'].map(function (id) {
      var el = document.getElementById(id), v = el.value.trim();
      return v ? label(el) + ': ' + v : '';
    }).filter(Boolean);
    var body = lines.join('\n') + '\n\n' + label(what) + '\n' + what.value.trim() + '\n';
    // a fresh reference per send keeps each request in its own email thread (same subject would merge them)
    var ref = '#' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0');
    var subject = app.value + ' - ' + phone.value.trim() + ' ' + ref;
    end = Date.now() + WAIT_MS;
    try { localStorage.setItem(KEY, String(end)); } catch (e) {}
    countdown();
    location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    // the email is already built above; start the next one from an empty form
    form.reset();
    tried = false; tooShort.hidden = true; what.setAttribute('aria-invalid', 'false'); what.setCustomValidity('');
  });
})();
