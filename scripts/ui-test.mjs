// Drives the built site in a real headless Chrome, the way a visitor does,
// and checks the results against the input data (apps.json, play.json,
// languages.json), never against the site's own output.
//
//   npm run build && node scripts/ui-test.mjs [--shots <dir>]
//   CHROME=<path to chrome> overrides the browser location.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shotsArg = process.argv.indexOf('--shots');
const SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
const CHROME = process.env.CHROME || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => fs.existsSync(p));
if (!CHROME) { console.error('Chrome not found; set CHROME'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

// ---- expectations from the inputs
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/apps.json'), 'utf8'));
const play = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/play.json'), 'utf8')).apps;
const langs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/i18n/languages.json'), 'utf8')).languages;
const PLAY_PKGS = Object.keys(play).sort();
// content pages (src/content/pages/<path>.html -> /<path>.html), only those of live apps are built
const contentPages = (function walk(d, base = '') {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), base + '/' + e.name) : e.name.endsWith('.html') ? [base + '/' + e.name] : []);
})(path.join(ROOT, 'src/content/pages')).filter(p => fs.existsSync(path.join(ROOT, '_site', p)));

// ---- local server + browser
const PORT = 8790 + Math.floor(Math.random() * 100);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-test-'));
const DBG = PORT + 1000;
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
// Chrome's own last words, printed only when it does not start (CI showed "Chrome did not start" with no reason)
let chromeErr = '', chromeExit = null;
chrome.stderr.on('data', d => { chromeErr = (chromeErr + d).slice(-3000); });
chrome.on('exit', (code, sig) => { chromeExit = sig || code; });
function stopAll() {
  try { server.kill(); } catch {}
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(chrome.pid)]);
  else try { chrome.kill('SIGKILL'); } catch {}
  // Chrome can hold its profile files for a moment after it is killed
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

let target;
for (let i = 0; i < 75 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${DBG}/json`)).json()).find(t => t.type === 'page'); } catch {}
}
if (!target) {
  stopAll();
  console.error(`Chrome did not start (${CHROME}, debug port ${DBG}, ${chromeExit === null ? 'still running after 15 s' : 'exited: ' + chromeExit})\n${chromeErr.trim() || '(no output on stderr)'}`);
  process.exit(1);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let seq = 0; const pending = new Map(); const errors = []; const paused = []; const navs = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  const done = typeof m.id === 'number' ? pending.get(m.id) : undefined;
  if (typeof done === 'function') { pending.delete(m.id); done(m); }
  if (m.method === 'Fetch.requestPaused') paused.push(m.params.requestId);
  if (m.method === 'Page.frameRequestedNavigation') navs.push(m.params.url);
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/fonts\.g|play-lh|favicon/.test(m.params.entry.url || '')) errors.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, m => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval failed');
  return r.result.value;
};
async function open(url, width = 1280) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}${url}` });
  for (let i = 0; i < 50; i++) { await sleep(100); if (await js('document.readyState') === 'complete') break; }
  await sleep(600);
}
async function shot(name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  // reveal everything and capture an explicit page region (resizing the viewport
  // would move a right-to-left page's scroll origin and crop it)
  await js(`document.querySelectorAll('.reveal').forEach(e => e.classList.add('in'))`);
  await sleep(700);
  const [w, h] = await js('[document.documentElement.clientWidth, document.documentElement.scrollHeight]');
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 10000), scale: 1 } });
  fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
}
// a real tap: mouse press + release at the element's centre
async function tap(selector) {
  const box = await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return true; })()`);
  if (!box) throw new Error('no element ' + selector);
  await sleep(120);   // let layout settle (the site uses smooth scrolling and menu transitions)
  const pt = await js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt[0], y: pt[1], button: 'left', clickCount: 1 });
}

try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');

  // 1. home shows exactly the apps that are on Google Play
  await open('/');
  const onHome = await js(`[...new Set([...document.querySelectorAll('.appcard a[href^="https://play.google.com/store/apps/details?id="]')].map(a => new URL(a.href).searchParams.get('id')))].sort()`);
  check('home lists every Google Play app, and only those', JSON.stringify(onHome) === JSON.stringify(PLAY_PKGS), `${onHome.length} on page, ${PLAY_PKGS.length} on Play`);
  const soon = data.apps.filter(a => a.status === 'soon' && !play[a.pkg]).map(a => a.name);
  const soonShown = await js(`[...document.querySelectorAll('#soon + .grid h3')].map(h => h.textContent.trim())`);
  check('coming-soon apps are the ones not yet on Play', JSON.stringify(soonShown.sort()) === JSON.stringify(soon.sort()), soonShown.join(', '));
  await shot('home');

  // 2. support: choosing an app shows only that app's answers, and the count says so
  const fam = data.faqFamilies.find(f => f.id === 'tumtum') || data.faqFamilies[0];
  await open(`/contact.html?app=${fam.id}`);
  const st = await js(`(() => { const v = [...document.querySelectorAll('details.q')].filter(d => d.offsetParent !== null);
    return { visible: v.length, wrong: v.filter(d => !d.dataset.app.split(/\\s+/).includes(${JSON.stringify(fam.id)})).length,
             count: document.getElementById('kbcount').textContent, pressed: document.querySelector('#kbapps [aria-pressed=true]').dataset.app }; })()`);
  check(`support ?app=${fam.id} shows only its answers`, st.visible > 0 && st.wrong === 0 && st.pressed === fam.id, `${st.visible} shown, ${st.wrong} from other apps`);
  check('support answer count matches what is shown', st.count.includes(String(st.visible)), st.count);

  // 3. double tap on an app chip: one state change, same result as a single tap
  const other = data.faqFamilies.find(f => f.id !== fam.id).id;
  await tap(`#kbapps button[data-app="${other}"]`);
  await tap(`#kbapps button[data-app="${other}"]`);
  await sleep(200);
  const dbl = await js(`({ pressed: [...document.querySelectorAll('#kbapps [aria-pressed=true]')].map(b => b.dataset.app),
    wrong: [...document.querySelectorAll('details.q')].filter(d => d.offsetParent !== null && !d.dataset.app.split(/\\s+/).includes(${JSON.stringify(other)})).length,
    url: location.search })`);
  check('double tap on an app chip selects it once', dbl.pressed.length === 1 && dbl.pressed[0] === other && dbl.wrong === 0 && dbl.url === `?app=${other}`, JSON.stringify(dbl));
  // search narrows within the chosen app
  await js(`(() => { const i = document.getElementById('kbsearch'); i.value = 'zzzz-no-such-answer'; i.dispatchEvent(new Event('input')); })()`);
  check('a search with no match shows the empty state', await js(`!document.getElementById('noresult').classList.contains('hidden')`));
  await shot('support');

  // 3b. email form: an empty or blank message cannot be sent; a filled one opens the email
  //     app once (even on a double tap) with exactly what was typed
  await open('/contact.html');
  navs.length = 0;
  await tap('#mailform button[type=submit]');
  await sleep(400);
  check('email form: an empty form opens no email', navs.length === 0 && await js(`!document.getElementById('mailform').checkValidity()`), JSON.stringify(navs));
  const typeInto = async (sel, text) => { await tap(sel); await send('Input.insertText', { text }); };
  await js(`(() => { const s = document.getElementById('mf-app'); s.value = 'TumTum'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await typeInto('#mf-phone', 'Pixel 8');
  await typeInto('#mf-what', '                         ');   // spaces only
  await tap('#mailform button[type=submit]');
  await sleep(400);
  const MIN3 = 'Please add more details about your issue (at least 3 words) so we can help you.';
  const whyBlank = await js(`document.getElementById('mf-what').validationMessage`);
  check('email form: a message of spaces only opens no email and says why', navs.length === 0 && whyBlank === MIN3, JSON.stringify([navs, whyBlank]));
  for (const one of ['ok.', 'الاعلانات', 'not working']) {   // one or two words, Latin and Arabic
    await js(`document.getElementById('mf-what').value = ''`);
    await typeInto('#mf-what', one);
    await tap('#mailform button[type=submit]');
    await sleep(400);
    const why = await js(`({ bubble: document.getElementById('mf-what').validationMessage,
      shown: (e => e.offsetParent !== null ? e.textContent.trim() : null)(document.getElementById('mf-short')) })`);
    check(`email form: a too-short message (${one}) opens no email and asks for more details`, navs.length === 0 && why.bubble === MIN3 && why.shown === MIN3, JSON.stringify([navs, why]));
  }
  await shot('support-form-error');
  await js(`document.getElementById('mf-what').value = ''`);
  await typeInto('#mf-what', 'Level 12 freezes after the second hint.');
  await tap('#mailform button[type=submit]');
  await tap('#mailform button[type=submit]');
  await sleep(600);
  const mail = navs.filter(u => u.startsWith('mailto:'));
  const q = mail[0] ? new URLSearchParams(mail[0].split('?')[1].replace(/\+/g, '%2B')) : null;
  check('email form: a double tap opens the email app once', mail.length === 1, `${mail.length} mailto navigation(s)`);
  check('email form: the email goes to the support address', !!mail[0] && mail[0].startsWith('mailto:support@mixapplications.com?'), mail[0] || 'no mailto');
  check('email form: the email holds what was typed', !!q && /^TumTum - Pixel 8 #[A-Z0-9]{5}$/.test(q.get('subject'))
    && /App: TumTum\n/.test(q.get('body')) && /Phone model: Pixel 8\n/.test(q.get('body'))
    && q.get('body').includes('Level 12 freezes after the second hint.') && !/version|USB apps/.test(q.get('body')), q ? JSON.stringify([q.get('subject'), q.get('body')]) : 'no mailto');
  // owner 2026-12-05: after a send the form is empty and the button counts down 1 minute (owner: 60 s), also after a reload,
  // so a user coming back from the email app cannot send the same email again
  const formState = `({ app: document.getElementById('mf-app').value, phone: document.getElementById('mf-phone').value,
    what: document.getElementById('mf-what').value, off: document.querySelector('#mailform button[type=submit]').disabled,
    wait: document.querySelector('#mailform button[type=submit]').dataset.wait || '',
    shown: getComputedStyle(document.querySelector('#mailform button[type=submit]'), '::after').content })`;
  const after = await js(formState);
  check('email form: the form is empty after a send', after.app === '' && after.phone === '' && after.what === '', JSON.stringify(after));
  check('email form: after a send the button waits about 1 minute and shows the time left', after.off && /^(1:00|0:5\d)$/.test(after.wait) && after.shown.includes(after.wait), JSON.stringify(after));
  await shot('support-form-wait');
  await open('/contact.html');
  navs.length = 0;
  await js(`(() => { const s = document.getElementById('mf-app'); s.value = 'TumTum'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await typeInto('#mf-phone', 'Pixel 8');
  await typeInto('#mf-what', 'Level 12 freezes after the second hint.');
  const reloaded = await js(formState);
  await tap('#mailform button[type=submit]');
  await js(`document.getElementById('mailform').requestSubmit()`);   // Enter in a field, the way a keyboard sends
  await sleep(600);
  check('email form: after a reload the button still waits and a filled form opens no email', reloaded.off && /^(1:00|0:[3-5]\d)$/.test(reloaded.wait) && navs.length === 0, JSON.stringify([reloaded, navs]));
  // the wait ends by itself: put the end 1.5 s ahead (as if the minute had passed) and let the real countdown run out
  await js(`localStorage.setItem('mixapp.mailWait', String(Date.now() + 1500))`);
  await open('/contact.html');
  const near = await js(formState);
  await sleep(2200);
  const done = await js(formState);
  check('email form: the button turns back on when the wait is over', near.off && /^0:0[12]$/.test(near.wait) && !done.off && done.wait === '' && await js(`localStorage.getItem('mixapp.mailWait') === null`), JSON.stringify([near, done]));
  // a short real message is accepted (owner 2026-12-01: "الاعلانات لا تعمل" was refused by the old 20-character minimum)
  await js(`(() => { const s = document.getElementById('mf-app'); s.value = 'TumTum'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await typeInto('#mf-phone', 'Pixel 8');
  await typeInto('#mf-what', 'ok.');
  await tap('#mailform button[type=submit]');   // too short first, so the reason shows
  await js(`document.getElementById('mf-what').value = ''`);
  await typeInto('#mf-what', 'الاعلانات لا تعمل');
  check('email form: the reason under the box is gone once the message is long enough', await js(`document.getElementById('mf-short').hidden && document.getElementById('mf-what').getAttribute('aria-invalid') === 'false'`));
  navs.length = 0;
  await tap('#mailform button[type=submit]');
  await sleep(600);
  const ar = navs.filter(u => u.startsWith('mailto:'));
  const arBody = ar[0] ? new URLSearchParams(ar[0].split('?')[1].replace(/\+/g, '%2B')).get('body') : '';
  const arSubj = ar[0] ? new URLSearchParams(ar[0].split('?')[1].replace(/\+/g, '%2B')).get('subject') : '';
  // owner 2026-12-13: each send starts its own email thread, so two sends never share a subject
  check('email form: a second send gets a new subject reference', /^TumTum - Pixel 8 #[A-Z0-9]{5}$/.test(arSubj) && !!q && arSubj !== q.get('subject'), JSON.stringify([q && q.get('subject'), arSubj]));
  check('email form: a short real message ("الاعلانات لا تعمل") opens the email with that text', ar.length === 1 && arBody.includes('الاعلانات لا تعمل'), `${ar.length} mailto, body ${JSON.stringify(arBody)}`);
  await js(`localStorage.removeItem('mixapp.mailWait')`);
  await open('/ar/contact.html');
  const arMsg = await js(`document.getElementById('mf-short').textContent.trim()`);
  check('email form: the too-short message is translated', arMsg.length > 0 && arMsg !== MIN3, arMsg);

  // 4. language: a translated language turns the page around; a legal page stays tagged English
  const rtl = langs.find(l => l.rtl);
  const ltr = langs.find(l => l.code !== 'en' && !l.rtl);
  if (rtl) {
    await open('/');
    await js(`localStorage.setItem('mixapp.lang', ${JSON.stringify(rtl.code)})`);
    await open('/');
    const r = await js(`({ lang: document.documentElement.lang, dir: document.documentElement.dir, nav: document.querySelector('nav.top a').textContent.trim() })`);
    check(`choosing ${rtl.name} switches the page to ${rtl.code}, right-to-left`, r.lang === rtl.code && r.dir === 'rtl' && r.nav !== 'Apps', JSON.stringify(r));
    for (const [pg, w] of [['/', 1280], ['/', 390], ['/contact.html', 390], ['/apps/tumtum.html', 390]]) {
      await open(pg, w);
      // the translation is applied after its language file loads: wait for it (up to 5 s) instead of a fixed pause
      for (let i = 0; i < 50 && await js('document.documentElement.dir') !== 'rtl'; i++) await sleep(100);
      const o = await js(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, dir: document.documentElement.dir,
        wide: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && getComputedStyle(e).position !== 'fixed'; })
          .slice(0, 5).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().left) + '..' + Math.round(e.getBoundingClientRect().right)) })`);
      check(`${rtl.code} ${pg} at ${w}px: right-to-left with no sideways overflow`, o.dir === 'rtl' && o.sw <= o.iw, o.sw > o.iw ? JSON.stringify(o.wide) : `${o.sw}px`);
    }
    await open('/');
    await shot('home-' + rtl.code);
    await open('/apps/' + (data.apps.find(x => x.status === 'live') || {}).id + '.html');
    await shot('app-' + rtl.code);
    await open('/privacy_policy.html');
    const p = await js(`({ lang: document.documentElement.lang, dir: document.documentElement.dir, navLang: document.querySelector('nav.top a').lang })`);
    check('policy pages keep the legal text tagged English', p.lang === 'en' && p.dir !== 'rtl' && p.navLang === rtl.code, JSON.stringify(p));
    await js(`localStorage.removeItem('mixapp.lang')`);
  }

  // 4b. "Every tool in this app": each app page shows exactly its tools (apps.json toolGroups -> tools.json, held tools only in
  //     a preview), in order, each with a description and use cases; the free line is where the inputs say (owner 2026-12-17)
  {
    const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/tools.json'), 'utf8'));
    for (const a of data.apps.filter(x => (x.toolGroups || []).length && fs.existsSync(path.join(ROOT, '_site/apps', x.id + '.html')))) {
      const want = a.toolGroups.flatMap(g => g.tools).filter(id => !T.tools[id].hold || process.env.SITE_PREVIEW);
      const tokens = fs.existsSync(path.join(ROOT, '_site/apps', a.id, 'tokens.html'));
      const ver = String(play[a.pkg]?.version || '').match(/\d+(\.\d+)*/)?.[0].split('.').map(Number) || [];
      const allFree = a.allFree || (a.allFreeFrom && a.allFreeFrom.split('.').map(Number).reduce((r, n, i) => r ?? (ver[i] !== n ? (ver[i] || 0) > n : null), null) !== false);
      await open(`/apps/${a.id}.html`);
      const got = await js(`[...document.querySelectorAll('#tools .feature.tool')].map(c => ({ id: c.id.slice(2), d: !!c.querySelector('p[data-i18n$=".d"]')?.textContent.trim(), uses: c.querySelectorAll('ul.uses li').length, free: !!c.querySelector('.free') }))`);
      const freeWant = id => tokens ? !!T.tools[id].free : allFree || T.tools[id].free === true;
      check(`${a.id}: every tool shown once, in order, with description and use cases`, JSON.stringify(got.map(c => c.id)) === JSON.stringify(want) && got.every(c => c.d && c.uses >= 1), `${got.length}/${want.length}`);
      check(`${a.id}: free line exactly on the free tools`, got.every(c => c.free === freeWant(c.id)), got.filter(c => c.free !== freeWant(c.id)).map(c => c.id).join(','));
    }
  }

  // 5. rapid taps on two languages: the last one wins, even when the first
  //    language's file arrives last (it is held back until the second is applied)
  if (rtl && ltr) {
    await open('/');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Fetch.enable', { patterns: [{ urlPattern: `*/i18n/${rtl.code}.json*` }] });
    await tap('.lang-btn');
    await tap(`.lang-menu [data-lang="${rtl.code}"]`);
    await tap('.lang-btn');
    await tap(`.lang-menu [data-lang="${ltr.code}"]`);
    await sleep(1200);
    const held = paused.length;
    for (const id of paused.splice(0)) await send('Fetch.continueRequest', { requestId: id });
    await send('Fetch.disable');
    await send('Network.setCacheDisabled', { cacheDisabled: false });
    await sleep(1200);
    check('the first language file was really held back', held === 1, `${held} request(s) held`);
    const l = await js(`({ lang: document.documentElement.lang, label: document.querySelector('.lang-current').textContent, stored: localStorage.getItem('mixapp.lang') })`);
    check('rapid language taps end on the last language picked', l.lang === ltr.code && l.label === ltr.code.toUpperCase() && l.stored === ltr.code, JSON.stringify(l));
    await js(`localStorage.removeItem('mixapp.lang')`);
  }

  // 5a. the browser's language picks the script: Taiwan/Hong Kong read Traditional, mainland China Simplified
  const hant = langs.find(l => l.code === 'zh-Hant'), hans = langs.find(l => l.code === 'zh');
  if (hant && hans) {
    const ua = await js('navigator.userAgent');
    for (const [accept, want] of [['zh-TW', hant], ['zh-HK', hant], ['zh-CN', hans]]) {
      await send('Emulation.setUserAgentOverride', { userAgent: ua, acceptLanguage: accept });
      await open('/');
      await js(`localStorage.removeItem('mixapp.lang')`);
      await open('/');
      for (let i = 0; i < 50 && await js('document.documentElement.lang') !== want.code; i++) await sleep(100);
      const z = await js(`({ nav: navigator.language, lang: document.documentElement.lang, label: document.querySelector('.lang-current').textContent })`);
      check(`a ${accept} browser gets ${want.name}`, z.nav === accept && z.lang === want.code && z.label === (want.short || want.code.toUpperCase()), JSON.stringify(z));
    }
    await send('Emulation.setUserAgentOverride', { userAgent: ua });
    await js(`localStorage.removeItem('mixapp.lang')`);
  }

  // 5b. pre-translated language pages (what search engines index): the page is already in its language,
  //     never redirects on load (not even with another saved choice), and the picker opens the same page
  //     in the chosen language exactly once, with the last pick winning.
  if (rtl && ltr) {
    const dict = JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/${rtl.code}.json`), 'utf8'));
    // an app whose page is already translated (a page with untranslated text has no language copy yet)
    const app = (data.apps.find(x => play[x.pkg] && fs.existsSync(path.join(ROOT, '_site', rtl.code, 'apps', x.id + '.html'))
      && fs.existsSync(path.join(ROOT, '_site', ltr.code, 'apps', x.id + '.html'))) || {}).id;
    check(`a translated app page exists in ${rtl.code} and ${ltr.code}`, !!app);
    await open('/');
    await js(`localStorage.setItem('mixapp.lang', 'en')`);
    await open(`/${rtl.code}/apps/${app}.html`);
    await sleep(1500);
    const s = await js(`({ path: location.pathname, lang: document.documentElement.lang, dir: document.documentElement.dir,
      nav: document.querySelector('nav.top a').innerHTML.trim(), label: document.querySelector('.lang-current').textContent })`);
    check(`/${rtl.code}/ page is in ${rtl.code}, right-to-left, and stays put with "en" saved`,
      s.path === `/${rtl.code}/apps/${app}.html` && s.lang === rtl.code && s.dir === 'rtl' && s.nav === dict['nav.apps'] && s.label === rtl.code.toUpperCase(), JSON.stringify(s));
    await shot(`static-${rtl.code}-app`);
    const before = await js('history.length');
    await js(`(() => { const b = document.querySelector('.lang-menu [data-lang="${ltr.code}"]'); b.click(); b.click(); })()`);
    await sleep(2500);
    const d = await js(`({ path: location.pathname, lang: document.documentElement.lang, hist: history.length, stored: localStorage.getItem('mixapp.lang') })`);
    check(`double tap on ${ltr.name} in the picker opens /${ltr.code}/ once`,
      d.path === `/${ltr.code}/apps/${app}.html` && d.lang === ltr.code && d.hist === before + 1 && d.stored === ltr.code, JSON.stringify({ ...d, before }));
    await js(`(() => { const m = document.querySelector('.lang-menu'); m.querySelector('[data-lang="${rtl.code}"]').click(); m.querySelector('[data-lang="en"]').click(); })()`);
    await sleep(2500);
    const e = await js(`({ path: location.pathname, lang: document.documentElement.lang, stored: localStorage.getItem('mixapp.lang') })`);
    check('rapid taps on a translated page end on the last language picked (English)', e.path === `/apps/${app}.html` && e.lang === 'en' && e.stored === 'en', JSON.stringify(e));
    await js(`localStorage.removeItem('mixapp.lang')`);
  }

  // 6. every page loads without script errors, and nothing overflows a phone screen
  const pages = [`/${rtl ? rtl.code : 'en'}/`, `/${ltr ? ltr.code : 'en'}/contact.html`, '/', '/contact.html', '/privacy_policy.html', '/tumtum_privacy.html', '/mixdocs_privacy.html', '/cofferlock_privacy.html', '/404.html', ...Object.keys(play).map(pkg => {
    const a = data.apps.find(x => x.pkg === pkg); return `/apps/${a ? a.id : pkg.split('.').pop().replace(/_/g, '-')}.html`; }),
    ...contentPages];
  for (const p of pages) {
    errors.length = 0;
    await open(p, 390);
    check(`${p}: no script errors`, errors.length === 0, errors.join(' | '));
  }
  // one picture per kind of content page (tool, FAQ, what's new, tokens, guide), phone and desktop
  const shotKinds = new Set();
  for (const p of contentPages) {
    const kind = p.split('/').slice(-1)[0].replace('.html', '').replace(/^(?!faq|whats-new|tokens).*/, p.startsWith('/tools/') ? 'tool' : 'guide');
    if (shotKinds.has(kind)) continue;
    shotKinds.add(kind);
    await open(p, 390); await shot(`content-${kind}-390`);
    await open(p, 1280); await shot(`content-${kind}-1280`);
  }

  // 7. every page adapts to every common screen: small phones to large desktops.
  //    Nothing may scroll sideways or stick out of the screen at any width.
  const WIDTHS = [320, 360, 390, 414, 600, 768, 1024, 1280, 1440, 1920];
  for (const w of WIDTHS) {
    const bad = [];
    for (const p of pages) {
      await open(p, w);
      const o = await js(`(() => { const iw = document.documentElement.clientWidth;
        const out = [...document.querySelectorAll('main *, header.site *, footer.site *')].filter(e => {
          if (e.closest('.shots, .table-container, .lang-menu')) return false;   // these scroll on purpose
          const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > iw + 1 || r.left < -1);
        }).slice(0, 3).map(e => (e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right));
        return { sw: document.documentElement.scrollWidth, iw, out }; })()`);
      if (o.sw > o.iw || o.out.length) bad.push(`${p} (${o.sw}px${o.out.length ? '; ' + o.out.join(', ') : ''})`);
    }
    check(`all ${pages.length} pages fit a ${w}px screen with nothing cut off`, bad.length === 0, bad.join(' | '));
    if (SHOTS && [320, 768, 1920].includes(w)) { await open('/', w); await shot(`home-${w}`); await open('/contact.html', w); await shot(`support-${w}`); await open(pages.find(x => x.startsWith('/apps/')), w); await shot(`app-${w}`); }
  }
} catch (e) {
  check('test run', false, e.message);
} finally {
  // ask the browser to quit itself: on Windows the launched chrome.exe hands off to
  // another process, so killing the spawned PID would leave the real browser running
  try {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${DBG}/json/version`)).json();
    const bws = new WebSocket(webSocketDebuggerUrl);
    await new Promise((res, rej) => { bws.addEventListener('open', res); bws.addEventListener('error', rej); });
    bws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    // wait until the debugging port stops answering, i.e. the browser has exited
    for (let i = 0; i < 40; i++) { await sleep(150); try { await fetch(`http://127.0.0.1:${DBG}/json/version`); } catch { break; } }
  } catch {}
  await sleep(500);
  ws.close();
  try { stopAll(); } catch (e) { console.error('cleanup: ' + e.message); }
}

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} UI checks passed`);
process.exit(failed ? 1 : 0);
