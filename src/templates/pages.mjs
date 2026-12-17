// Page bodies. Each returns { path, title, description, nav, main, ... } for layout().
import { ICON, PLAY_DEV, SITE, EMAIL } from './layout.mjs';
import { esc, playText, stripTags, playImg, installsNumber, compact, MIN_RATING } from './util.mjs';

const playUrl = pkg => `https://play.google.com/store/apps/details?id=${pkg}`;
// an app with apps.json "download" is distributed from this site: its button downloads the file instead of opening Google Play
const getButton = (a, cls) => a.download
  ? `<a class="${cls}" href="${a.download}">${ICON.download}${/btn--sm/.test(cls) ? '<span data-i18n="app.get">Download</span>' : '<span data-i18n="app.dl">Download APK</span>'}</a>`
  : `<a class="${cls}" href="${playUrl(a.pkg)}">${ICON.play}<span data-i18n="home.get">Google Play</span></a>`;
const iconSrc = (a, play, size) => a.iconFile || playImg(play[a.pkg]?.icon, size);
// the line under the name: the Play summary, or the app's own (apps.json "summary") when it is not on Google Play
const summaryOf = (a, p) => a.summary && !p.summary
  ? `<p class="summary" data-i18n="app.${a.id}.s">${a.summary}</p>`
  : `<p class="summary" data-i18n="play.${a.id}.summary">${playText(p.summary || '')}</p>`;
const style = a => `--c:var(--${a.color});--csoft:var(--${a.color}-soft)`;
const reviews = n => (n >= 1e3 ? (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'K' : String(n));

function badges(p) {
  const out = [];
  if (typeof p.score === 'number' && p.score >= MIN_RATING) {
    out.push(`<span class="badge rate"><span class="star" aria-hidden="true">★</span>${p.score.toFixed(1)} · ${reviews(p.ratings || 0)} <span data-i18n="home.rv">reviews</span></span>`);
  }
  if (installsNumber(p.installs) > 0) {
    out.push(`<span class="badge">${esc(p.installs)} <span data-i18n="home.dl">downloads</span></span>`);
  }
  return out.length ? `<div class="badges">${out.join('')}</div>` : '';
}

function appIcon(a, p, size) {
  if (a.iconFile || (p && p.icon)) {
    return `<div class="appicon"><img src="${a.iconFile || playImg(p.icon, 's' + size * 2)}" alt="${esc(a.short || a.name)} icon" width="${size}" height="${size}"${size < 100 ? ' loading="lazy"' : ''}></div>`;
  }
  return `<div class="appicon gen" aria-hidden="true">${ICON[a.icon] || ICON.doc}</div>`;
}

// ---------------------------------------------------------------- home
export function home(ctx) {
  const { apps, play, data } = ctx;
  const live = apps.filter(a => a.status === 'live');
  // retired apps with hand-entered Play Console numbers (apps.json "stats") still count: their downloads were on Google Play
  const counted = [...live.map(a => play[a.pkg] || {}), ...apps.filter(a => a.status === 'retired' && a.stats).map(a => a.stats)];
  const totalInstalls = counted.reduce((s, p) => s + installsNumber(p.installs), 0);
  const totalReviews = counted.reduce((s, p) => s + (p.ratings || 0), 0);

  const card = a => {
    const p = play[a.pkg] || {};
    return `      <article class="tile appcard reveal" style="${style(a)}">
        <div class="head">
          ${appIcon(a, p, 64)}
          <div>
            <h3><a href="/apps/${a.id}.html">${a.name}</a></h3>
            ${summaryOf(a, p)}
          </div>
        </div>
        ${badges(p)}
${a.chips && a.chips.length ? `        <div class="chips">${a.chips.map(c => `<span class="chip">${c}</span>`).join('')}</div>
` : ''}
        <div class="actions">
          <a class="btn btn--ghost btn--sm" href="/apps/${a.id}.html"><span data-i18n="home.details">Details</span></a>
          ${getButton(a, 'btn btn--sm')}
        </div>
      </article>`;
  };
  const retiredItem = a => {
    const into = a.mergedInto && apps.find(x => x.id === a.mergedInto);
    const note = into
      ? `<span class="note merged" data-i18n="${into.id === 'drofus' ? 'home.merged' : 'home.merged.' + into.id}">Merged into <a href="/apps/${into.id}.html">${into.short || into.name}</a></span>`
      : `<span class="note" data-i18n="home.offline">Currently unpublished from Google Play</span>`;
    const desc = a.descKey ? `<p data-i18n="${a.descKey}">${a.desc}</p>` : '';
    return `      <div class="tile item" style="${style(a)}">
        ${appIcon(a, null, 46)}
        <div><h3>${a.short || a.name}</h3>${desc}${a.stats ? badges(a.stats) : ''}${note}</div>
      </div>`;
  };

  const shelves = data.categories.map(c => {
    const list = live.filter(a => a.category === c.id);
    if (!list.length) return '';
    return `    <div class="shelf" id="${c.id}"><h2 data-i18n="${c.key}">${c.name}</h2></div>
    <div class="grid">
${list.map(card).join('\n')}
    </div>`;
  }).join('\n\n');

  const upcoming = apps.some(a => a.status === 'unlisted' || a.status === 'soon');
  const retired = apps.filter(a => a.status === 'retired');

  const main = `<main id="main">
  <div class="wrap">
    <section class="hero">
      <div>
        <p class="eyebrow" data-i18n="home.eyebrow">Android apps by MixApplications</p>
        <h1 data-i18n="home.1">Android apps that do their work on <em>your phone</em>.</h1>
        <p class="sub" data-i18n="home.2">MixApplications builds Android utilities and games: bootable USB drives, drive repair and USB file management over a plain OTG connection, PDF and Office documents, a private vault for photos and files, MIUI and HyperOS theme building, and calm puzzle games. <strong>Your files are processed on your device and never uploaded. No PC, and no root needed for USB drives.</strong></p>
        <div class="ctas">
          <a class="btn" href="#apps"><span data-i18n="home.cta.apps">Browse the apps</span></a>
          <a class="btn btn--ghost" href="/contact.html"><span data-i18n="home.cta.help">Get support</span></a>
        </div>
      </div>
      <aside class="stats" aria-label="At a glance">
        <div class="iconrow">
${live.map(a => `          <a href="/apps/${a.id}.html" title="${esc(a.short || a.name)}"><img src="${iconSrc(a, play, 's96')}" alt="${esc(a.short || a.name)}" width="48" height="48"></a>`).join('\n')}
        </div>
        <div class="statgrid">
          <div class="stat"><b>${compact(totalInstalls)}+</b><span data-i18n="home.st.dl">downloads on Google Play</span></div>
          <div class="stat"><b>${compact(totalReviews)}+</b><span data-i18n="home.st.rv">reviews from users</span></div>
          <div class="stat"><b>${live.filter(a => !a.download).length}</b><span data-i18n="home.st.apps">apps on Google Play</span></div>
        </div>
      </aside>
    </section>

    <section id="apps">
${shelves}

${upcoming ? `    <div class="tile upcoming reveal">
      <b data-i18n="home.up.t">More apps are on the way</b>
      <span data-i18n="home.up.s">New apps appear here the day they are released on Google Play.</span>
    </div>

` : ''}    <div class="shelf" id="retired"><h2 data-i18n="home.shelf.retired">Retired</h2></div>
    <div class="retired">
${retired.map(retiredItem).join('\n')}
    </div>
    </section>

    <section>
      <div class="shelf"><h2 data-i18n="home.tr.h">Why do millions of people trust our USB apps?</h2></div>
      <p class="trustlead" data-i18n="home.tr.1">We have published Android apps on Google Play since 2016 and built USB apps for more than {{usbYears}} years. Ultimate USB, DROFUS, Ventoy (Unofficial) and USB Tools each have over {{dl:ultimate-usb,drofus,ventoy,usb-tools}} downloads and are available in 58 languages.</p>
      <p class="trustlead" data-i18n="home.tr.13">Every version is fully tested before each release, on a wide range of phones from different brands (Android 10 to 16) and a large, varied set of USB storage devices, including flash drives, SD card readers and external hard disks, used directly and through USB hubs.</p>
      <div class="principles">
        <div class="tile reveal" style="--c:var(--blue)"><b data-i18n="home.tr.2">Every drive is checked</b><span data-i18n="home.tr.3">Each drive is tested when you connect it. Read-only and fake drives are caught, and nothing is erased without your OK.</span></div>
        <div class="tile reveal" style="--c:var(--green)"><b data-i18n="home.tr.4">Every format is tested</b><span data-i18n="home.tr.5">Every format is tested before success is shown, and image writes wait until the drive confirms the data is written.</span></div>
        <div class="tile reveal" style="--c:var(--violet)"><b data-i18n="home.tr.6">The connection recovers</b><span data-i18n="home.tr.7">A short USB connection failure is recovered by itself and the job continues. In Ultimate USB, DROFUS and USB Tools, re-plug the same drive and tap Retry to go on.</span></div>
        <div class="tile reveal" style="--c:var(--amber)"><b data-i18n="home.tr.8">Never the wrong drive</b><span data-i18n="home.tr.9">A job only writes to the drive it started on, and your tokens come back when a job does not complete.</span></div>
      </div>
      <p class="trustlinks"><a href="/guides/why-mixapplications.html" data-i18n="home.tr.12">Why choose our apps</a> · <a href="/guides/usb-safety.html" data-i18n="home.tr.10">How our USB apps keep your drive and your data safe</a> · <a href="/guides/choose-a-bootable-usb-app.html" data-i18n="home.tr.11">How to choose a safe bootable USB app</a> · <a href="/guides/fix-usb-drive.html" data-i18n="foot.g4">Fix a damaged USB drive</a></p>
    </section>

    <section>
      <div class="shelf"><h2 data-i18n="home.29">How every app here is built</h2></div>
      <div class="principles">
        <div class="tile reveal" style="--c:var(--blue)"><b data-i18n="home.pr.1">On-device processing</b><span data-i18n="home.prd.1">Your files, drives and documents are processed on your phone and never uploaded to us.</span></div>
        <div class="tile reveal" style="--c:var(--green)"><b data-i18n="home.pr.2">No root for USB drives</b><span data-i18n="home.prd.2">Everything works over USB-OTG on a stock phone. Root is only ever needed for internal SD cards.</span></div>
        <div class="tile reveal" style="--c:var(--violet)"><b data-i18n="home.pr.3">NTFS, exFAT and ext4 drives open</b><span data-i18n="home.prd.3">NTFS, exFAT and ext2/3/4 drives open in the app, even when your phone cannot read them.</span></div>
        <div class="tile reveal" style="--c:var(--amber)"><b data-i18n="home.pr.4">Free to use</b><span data-i18n="home.prd.4">Every app is free to use. Most are supported by ads; Cofferlock has none. Where an app has a paid upgrade, it is a one-time purchase — never a subscription.</span></div>
      </div>
    </section>
  </div>
</main>`;

  const ld = {
    '@context': 'https://schema.org', '@type': 'Organization', name: 'MixApplications', url: SITE + '/',
    logo: SITE + '/assets/logo.png', email: EMAIL, sameAs: [PLAY_DEV],
  };
  return {
    path: '/index.html', nav: 'apps',
    title: 'MixApplications: Android apps for USB drives, PDF and more', titleKey: 'home.title',
    description: HOME_DESC, descKey: 'home.desc', i18n: { 'home.desc': HOME_DESC },
    head: `<script type="application/ld+json">${JSON.stringify(ld)}</script>\n`,
    main,
  };
}

// ---------------------------------------------------------------- app page
function proof(p, a) {
  const items = [];
  // an app from this site: what it needs and what it speaks (it has no Play numbers)
  if (a.minAndroid) items.push(`<div><b>${esc(a.minAndroid)}+</b><span data-i18n="app.minos">Android version</span></div>`);
  if (a.languages) items.push(`<div><b>${a.languages}</b><span data-i18n="app.langs">languages</span></div>`);
  if (a.released) items.push(`<div><b>${a.released.slice(0, 4)}</b><span data-i18n="app.since">on Google Play since</span></div>`);
  if (p.version) items.push(`<div><b>${esc(p.version)}</b><span data-i18n="app.version">latest version</span></div>`);
  if (installsNumber(p.installs) > 0) items.push(`<div><b>${compact(installsNumber(p.installs))}+</b><span data-i18n="home.dl">downloads</span></div>`);
  if (typeof p.score === 'number' && p.score >= MIN_RATING) items.push(`<div><b>${p.score.toFixed(1)} ★</b><span data-i18n="app.rating">average rating</span></div>`);
  if (p.ratings && typeof p.score === 'number' && p.score >= MIN_RATING) items.push(`<div><b>${reviews(p.ratings)}</b><span data-i18n="home.rv">reviews</span></div>`);
  return items.length ? `        <div class="proof">${items.join('')}</div>
` : '';
}
// links from an app overview to its own help pages and to every tool page that includes the app
function guides(a, ctx) {
  const own = (ctx.content || []).filter(p => p.kind !== 'tool' && (p.app === a.id || (p.kind === 'guide' && (p.apps?.includes(a.id) || p.related?.includes(a.id)))));
  const tools = (ctx.content || []).filter(p => p.kind === 'tool' && p.apps.includes(a.id));
  if (!own.length && !tools.length) return '';
  const card = p => `          <a href="${p.path}"><b data-i18n="${p.descKey.replace(/\.(desc|summary)$/, '.h1')}">${p.h1}</b></a>`;
  return `      <section class="panel">
${own.length ? `        <h2 data-i18n="app.guides">Help and guides</h2>
        <div class="toolgrid">
${own.map(card).join('\n')}
        </div>
` : ''}${tools.length ? `        <h2 data-i18n="app.tools">Tools in this app, step by step</h2>
        <div class="toolgrid">
${tools.map(card).join('\n')}
        </div>
` : ''}      </section>
`;
}
// "Every tool": each tool of the app (apps.json toolGroups -> tools.json) with its description, use cases and, when the
// site has one for this app, its step-by-step page. Class "feature tool", so the JSON-LD featureList ignores these cards.
const verAtLeast = (v, min) => { const x = String(v || '').match(/\d+(\.\d+)*/)?.[0].split('.').map(Number) || [], y = min.split('.').map(Number);
  for (let i = 0; i < y.length; i++) if ((x[i] || 0) !== y[i]) return (x[i] || 0) > y[i]; return true; };
function allTools(a, ctx) {
  if (a.allFreeFrom && verAtLeast(ctx.play[a.pkg]?.version, a.allFreeFrom)) a = { ...a, allFree: true };
  // a held tool ("hold": true, in an app release that is not on Google Play yet) shows only in a local preview
  const shown = id => !ctx.tools.tools[id]?.hold || process.env.SITE_PREVIEW;
  const groups = (a.toolGroups || []).map(g => ({ ...g, tools: g.tools.filter(shown) })).filter(g => g.tools.length);
  if (!groups.length) return '';
  const T = ctx.tools, guide = id => (ctx.content || []).find(p => p.kind === 'tool' && p.path === `/tools/${id}.html` && p.apps.includes(a.id));
  const tokens = (ctx.content || []).find(p => p.path === `/apps/${a.id}/tokens.html`);
  const free = (id, t) => !tokens ? (a.allFree || t.free === true ? `\n            <p class="free" data-i18n="app.tfreeall">Free: no payment and no usage limit.</p>` : '') : !t.free ? '' : t.free === true
    ? `\n            <p class="free"><span data-i18n="app.tfree">No tokens needed: use it as often as you like, with no limit.</span> <a href="${tokens.path}" data-i18n="app.tcosts">Token costs</a></p>`
    : `\n            <p class="free"><span data-i18n="tool.${id}.free">${t.free}</span> <a href="${tokens.path}" data-i18n="app.tcosts">Token costs</a></p>`;
  const card = id => {
    const t = T.tools[id] || (() => { throw new Error(`apps.json ${a.id}: unknown tool ${id} (tools.json)`); })();
    if (!t.text || !(t.uses || []).length) throw new Error(`tools.json ${id}: needs text and uses`);
    const g = t.page && guide(t.page);
    return `          <div class="feature tool" id="t-${id}"><h4 data-i18n="tool.${id}.n">${t.name}</h4><p data-i18n="tool.${id}.d">${t.text}</p>
            <p class="uses-h" data-i18n="app.usefor">Use it when:</p><ul class="uses">${t.uses.map((u, i) => `<li data-i18n="tool.${id}.u${i + 1}">${u}</li>`).join('')}</ul>${free(id, t)}${g ? `
            <a class="more" href="${g.path}" data-i18n="app.toolguide">Step-by-step guide</a>` : ''}</div>`;
  };
  return `      <section class="panel" id="tools">
        <h2 data-i18n="app.alltools">Every tool in this app</h2>
        <p class="lead" data-i18n="app.alltoolsd">What each tool does and when to use it.</p>
${a.allFree ? `        <p class="lead free" data-i18n="app.allfree">Every tool in this app is free: no payment is needed and there is no usage limit.</p>
` : ''}${groups.map(g => `${g.group ? `        <h3 class="toolgroup" data-i18n="tg.${g.group}">${T.groups[g.group] || (() => { throw new Error(`tools.json: unknown group ${g.group}`); })()}</h3>
` : ''}        <div class="features">
${g.tools.map(card).join('\n')}
        </div>
`).join('')}      </section>
`;
}
// "With our USB apps": what each live partner app does together with this app (apps.json withApps)
function withApps(a, apps, play) {
  const cards = (a.withApps || []).map((w, i) => ({ ...w, i, o: apps.find(x => x.id === w.app && x.status === 'live') })).filter(w => w.o);
  if (!cards.length) return '';
  return `      <section class="panel">
        <h2 data-i18n="app.withapps">Even more with our USB apps</h2>
${a.withAppsIntro ? `        <p class="lead" data-i18n="app.${a.id}.wi">${a.withAppsIntro}</p>
` : ''}        <div class="features">
${cards.map(w => `          <div class="feature usecase"><h3><a href="/apps/${w.o.id}.html" style="display:flex;align-items:center;gap:8px"><img src="${iconSrc(w.o, play, 's68')}" alt="" width="24" height="24" loading="lazy" style="border-radius:6px;flex:none">${w.o.short || w.o.name}</a></h3><p data-i18n="app.${a.id}.w${w.i + 1}">${w.text}</p></div>`).join('\n')}
        </div>
      </section>
`;
}
export function appPage(a, ctx) {
  const { apps, play } = ctx;
  const p = play[a.pkg] || {};
  const others = apps.filter(o => o.status === 'live' && o.id !== a.id);
  const shots = (p.screenshots || []).slice(0, 8);
  const helpUrl = a.faq ? `/contact.html?app=${a.faq}#faq` : '/contact.html';
  const policyUrl = a.policy ? '/' + a.policy : (a.policyUrl || '');
  const main = `<main id="main" class="wrap" style="${style(a)}">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/" data-i18n="nav.apps">Apps</a> / ${esc(a.short || a.name)}</nav>
  <header class="apphead">
    ${appIcon(a, p, 112)}
    <div>
      <h1>${a.name}</h1>
      ${summaryOf(a, p)}
      ${badges(p)}
    </div>
    <div class="cta">
      ${getButton(a, 'btn')}
      <a class="btn btn--ghost" href="${helpUrl}"><span data-i18n="app.help">Help &amp; answers</span></a>
    </div>
  </header>
  <div class="applayout">
    <div class="appmain">
${a.desc || a.headline ? `      <section class="panel about">
        <h2 data-i18n="app.about">About the app</h2>
${a.definition ? `        <p class="lead" data-i18n="app.${a.id}.def">${a.definition}</p>
` : ''}${a.headline ? `        <p class="headline" data-i18n="app.${a.id}.h">${a.headline}</p>
` : ''}${a.desc ? `        <p class="lead" data-i18n="${a.descKey}">${a.desc}</p>
` : ''}${proof(p, a)}${(a.features || []).length ? `        <div class="features">
${a.features.map((f, i) => `          <div class="feature"><h3 data-i18n="app.${a.id}.f${i + 1}">${f.title}</h3><p data-i18n="app.${a.id}.f${i + 1}d">${f.text}</p></div>`).join('\n')}
${a.category === 'usb' && !a.download ? `          <div class="feature"><h3 data-i18n="app.easy">${USB_EASY.title}</h3><p data-i18n="app.easyd">${USB_EASY.text}</p></div>
` : ''}        </div>
` : ''}${a.chips && a.chips.length ? `        <div class="chips">${a.chips.map(c => `<span class="chip">${c}</span>`).join('')}</div>
` : ''}      </section>
` : ''}${(a.useCases || []).length ? `      <section class="panel">
        <h2 data-i18n="app.uses">Use cases</h2>
        <div class="features">
${a.useCases.map((u, i) => `          <div class="feature usecase"><h3 data-i18n="app.${a.id}.u${i + 1}">${u.title}</h3><p data-i18n="app.${a.id}.u${i + 1}d">${u.text}</p></div>`).join('\n')}
        </div>
      </section>
` : ''}${allTools(a, ctx)}${withApps(a, apps, play)}${guides(a, ctx)}${shots.length ? `      <section class="panel">
        <h2 data-i18n="app.shots">Screenshots</h2>
        <div class="shots">
${shots.map((u, i) => `          <img src="${playImg(u, 'h600')}" alt="${esc(a.short || a.name)} screenshot ${i + 1}" height="300" loading="lazy">`).join('\n')}
        </div>
      </section>` : ''}
${p.description ? `      <details class="full"${a.desc ? '' : ' open'}>
        <summary data-i18n="home.full">Full description from Google Play</summary>
        <div class="fulldesc" data-i18n="play.${a.id}.description">${playText(p.description.trim())}</div>
      </details>` : ''}
    </div>
    <aside class="aside">
      <div class="panel">
        <h2 data-i18n="app.links">Help and privacy</h2>
        <ul>
          <li><a href="${helpUrl}">${ICON.help}<span data-i18n="${a.faq ? 'app.faq' : 'foot.faq'}">${a.faq ? 'Answers for this app' : 'Support &amp; answers'}</span></a></li>
${policyUrl ? `          <li><a href="${policyUrl}">${ICON.shield}<span data-i18n="app.policy">Privacy policy</span></a></li>
` : ''}
          <li>${a.download ? `<a href="${a.download}">${ICON.download}<span data-i18n="app.dl">Download APK</span></a>` : `<a href="${playUrl(a.pkg)}">${ICON.play}<span data-i18n="home.view">View on Google Play</span></a>`}</li>
        </ul>
        <p class="meta">${a.pkg}</p>
      </div>
      <div class="panel">
        <h2 data-i18n="app.more">More apps</h2>
        <div class="others">
${others.map(o => `          <a href="/apps/${o.id}.html"><img src="${iconSrc(o, play, 's68')}" alt="" width="34" height="34" loading="lazy">${o.short || o.name}</a>`).join('\n')}
        </div>
      </div>
    </aside>
  </div>
</main>`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: a.short || a.name,
    operatingSystem: 'Android', applicationCategory: a.category === 'games' ? 'GameApplication' : 'UtilitiesApplication',
    url: SITE + `/apps/${a.id}.html`, image: a.iconFile ? SITE + a.iconFile : playImg(p.icon, 's512'),
    ...(a.download ? { installUrl: SITE + a.download, downloadUrl: SITE + a.download } : { installUrl: playUrl(a.pkg) }),
    ...(a.minAndroid ? { softwareRequirements: `Android ${a.minAndroid} or later` } : {}),
    author: { '@type': 'Organization', name: 'MixApplications', url: SITE + '/', sameAs: [PLAY_DEV] },
    publisher: { '@type': 'Organization', name: 'MixApplications', url: SITE + '/', sameAs: [PLAY_DEV] },
    ...(a.download ? {} : { sameAs: [playUrl(a.pkg)] }),
    description: [a.definition, a.headline, a.desc].filter(Boolean).map(stripTags).join(' '),
    ...(a.features ? { featureList: [...a.features, ...(a.category === 'usb' && !a.download ? [USB_EASY] : [])].map(f => `${f.title}: ${f.text}`) } : {}),
    ...(a.download ? {} : { offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } }),
    ...(a.released ? { datePublished: a.released } : {}),
    ...(p.updated ? { dateModified: p.updated } : {}),
    ...(p.version ? { softwareVersion: p.version } : {}),
  };
  // No aggregateRating: Google's review-snippet rules forbid ratings taken from another site (Google Play);
  // the Play rating is shown as visible text on the page instead.
  const crumbs = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Apps', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: a.short || a.name, item: SITE + `/apps/${a.id}.html` },
    ],
  };
  return {
    path: `/apps/${a.id}.html`, nav: 'apps',
    // an app may set its own full title (translatable as app.<id>.title); otherwise the shared "{name} for Android" template
    ...(a.title ? { title: a.title, titleKey: `app.${a.id}.title` } : { title: APP_TITLE.replace('{name}', a.short || a.name), titleTpl: { key: 'app.title', name: a.short || a.name } }), i18n: { 'app.title': APP_TITLE },
    description: stripTags(a.definition || a.headline || playText(p.summary || '') || a.desc || ''),
    // language copies use the translated sentence
    ...(a.definition ? { descKey: `app.${a.id}.def` } : a.headline ? { descKey: `app.${a.id}.h` } : {}),
    ogImage: a.iconFile ? (a.iconFile.endsWith('.svg') ? '' : SITE + a.iconFile) : playImg(p.icon, 's512'),   // an SVG icon is no share image: the site logo is used
    head: [ld, crumbs].map(x => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>\n`).join(''),
    main,
  };
}

// ---------------------------------------------------------------- app that left Google Play
// Keeps its URL alive (bookmarks, links in old reviews) with an honest note.
export function unpublishedPage(a) {
  const main = `<main id="main" class="wrap" style="${style(a)}">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/" data-i18n="nav.apps">Apps</a> / ${esc(a.short || a.name)}</nav>
  <header class="apphead">
    ${appIcon(a, null, 112)}
    <div>
      <h1>${a.name}</h1>
      <p class="summary" data-i18n="home.offline">Currently unpublished from Google Play</p>
    </div>
    <div class="cta">
      <a class="btn" href="/"><span data-i18n="nf.b">Back to the apps</span></a>
      <a class="btn btn--ghost" href="/contact.html${a.faq ? `?app=${a.faq}#faq` : ''}"><span data-i18n="app.help">Help &amp; answers</span></a>
    </div>
  </header>
${a.desc ? `  <section class="panel"><p class="lead" data-i18n="${a.descKey}">${a.desc}</p></section>
` : ''}</main>`;
  return { path: `/apps/${a.id}.html`, nav: 'apps', title: `${a.short || a.name} — MixApplications`,
    description: `${a.short || a.name} is currently unpublished from Google Play.`, noindex: true, main };
}

// ---------------------------------------------------------------- support
export function support(ctx, fragment) {
  const { apps, play, data } = ctx;
  const iconFor = fam => {
    const a = apps.find(x => x.faq === fam.id && x.status === 'live') || apps.find(x => x.faq === fam.id);
    const p = a && play[a.pkg];
    return p && p.icon
      ? `<img src="${playImg(p.icon, 's52')}" alt="" width="26" height="26">`
      : `<span class="dot" style="${a ? style(a) : ''}">${a ? (ICON[a.icon] || ICON.doc).replace(/width="\d+" height="\d+"/, 'width="16" height="16"') : ''}</span>`;
  };
  const applist = `<div class="applist" id="kbapps" role="group" aria-label="Choose your app">
          <button type="button" data-app="all" aria-pressed="true"><span class="dot">${ICON.all}</span><span data-i18n="sup.app.all">All apps</span></button>
${data.faqFamilies.map(f => `          <button type="button" data-app="${f.id}" aria-pressed="false">${iconFor(f)}<span data-i18n="${f.key}">${f.name}</span></button>`).join('\n')}
        </div>`;
  const appOptions = apps.filter(a => a.status === 'live').map(a => `          <option>${a.name}</option>`).join('\n');
  const count = (fragment.match(/<details class="q"/g) || []).length;
  const main = `<main id="main" class="wrap narrow">
${fragment.replace('<!--applist-->', applist).replace('<!--appoptions-->', appOptions).replace(/\{count\}/g, String(count))}
</main>`;
  return {
    path: '/contact.html', nav: 'support',
    title: 'MixApplications support: app help and email', titleKey: 'sup.title',
    description: SUP_DESC, descKey: 'sup.desc', i18n: { 'sup.desc': SUP_DESC },
    scripts: ['support.js'],
    head: (() => {
      const qa = [...fragment.matchAll(/<details class="q"[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*<div class="a">([\s\S]*?)<\/div>\s*<\/details>/g)];
      if (!qa.length) return '';
      const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([, q, a]) => ({
        '@type': 'Question', name: stripTags(q), acceptedAnswer: { '@type': 'Answer', text: stripTags(a) } })) };
      return `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n`;
    })(),
    main,
  };
}

// ---------------------------------------------------------------- policy
export function policy(file, meta, fragment, ctx) {
  const pick = re => { const m = fragment.match(re); return m ? m[0] : ''; };
  const head = pick(/<section class="pagehead[\s\S]*?<\/section>/);
  const hi = pick(/<div class="highlight[\s\S]*?<\/div>/);
  const toc = pick(/<nav class="toc[\s\S]*?<\/nav>/);
  const art = pick(/<article class="panel[\s\S]*?<\/article>/);
  if (!head || !toc || !art) throw new Error('policy fragment missing a part: ' + file);
  // Only inside class attributes: policy text uses the words "reveal", "reveals" and "revealed".
  const clean = s => s.replace(/class="[^"]*"/g, c => c.replace(/ reveal( in| d\d)?/g, ''));
  const links = `<nav class="policy-links" aria-label="Privacy policies">
${ctx.policies.map(p => `      <a href="/${p.file}"${p.file === file ? ' aria-current="page"' : ''}>${p.label}</a>`).join('\n')}
    </nav>`;
  const main = `<main id="main" class="wrap">
  ${clean(head).replace('</section>', `  ${links}\n  </section>`)}
  <div class="policy">
    ${clean(toc).replace('class="toc', 'class="tile toc')}
    <div class="policy-body">
      ${clean(hi).replace('class="highlight', 'class="tile highlight')}
      ${clean(art)}
    </div>
  </div>
</main>`;
  return {
    path: '/' + file, nav: 'privacy', ltrOnly: true,
    title: meta.title, description: meta.description, main,
  };
}

// ---------------------------------------------------------------- content pages (tools, FAQ, what's new, tokens, guides)
// Source: src/content/pages/<path>.html = `<!--meta {...} -->` + body. Meta:
//   key      i18n prefix of the page (unique), e.g. "tl.format-usb"
//   title    <title> text;  h1  visible heading;  description  answer-first lead = meta description
//   app      owning app id (llms.txt section, breadcrumb); apps  ids of every app that has this tool
//   kind     tool | faq | whatsnew | tokens | guide
const KIND = { tool: ['Tools', 'pg.k.tool'], faq: ['FAQ', 'pg.k.faq'], whatsnew: ["What's new", 'pg.k.new'], tokens: ['Tokens', 'pg.k.tokens'], guide: ['Guides', 'pg.k.guide'], about: ['About', 'pg.k.about'] };
const HOME_DESC = 'Free Android apps: bootable USB and Ventoy, USB repair and file manager, PDF and Office editor, private vault, MIUI themes and a puzzle game. All on your phone.';
const SUP_DESC = 'Answers to the most common questions about MixApplications apps, and how to contact us by email.';
const APP_TITLE = '{name} for Android — MixApplications';
// shared last feature card on every USB app page (owner 2026-11-19); also in its JSON-LD featureList so counts match
const USB_EASY = { title: 'Simple and easy to use', text: 'A clear interface: most jobs take a few steps.' };
export function contentPage(rel, meta, body, ctx, updated) {
  const { apps, play } = ctx;
  for (const k of ['key', 'title', 'h1', 'description', 'kind']) if (!meta[k]) throw new Error(`${rel}: meta.${k} missing`);
  if (!KIND[meta.kind]) throw new Error(`${rel}: unknown kind ${meta.kind}`);
  const live = id => apps.find(a => a.id === id && a.status === 'live');
  const owner = meta.app ? live(meta.app) : null;
  if (meta.app && !owner) throw new Error(`${rel}: app ${meta.app} is not live`);
  const inApps = (meta.apps || (owner ? [owner.id] : [])).map(live).filter(Boolean);
  const path = '/' + rel;
  const crumbs = [['/', 'Apps', 'nav.apps'], ...(owner ? [[`/apps/${owner.id}.html`, owner.short || owner.name, null]] : [])];
  const appCards = inApps.length ? `    <section class="panel inapps">
      ${inApps.length > 1 ? '<h2 data-i18n="pg.inapps.n">Available in these apps</h2>' : '<h2 data-i18n="pg.inapps.1">Available in</h2>'}
      <ul class="others">
${inApps.map(a => `        <li><a href="/apps/${a.id}.html"><img src="${iconSrc(a, play, 's68')}" alt="" width="34" height="34" loading="lazy">${a.short || a.name}</a> ${getButton(a, 'btn btn--sm')}</li>`).join('\n')}
      </ul>
${meta.kind === 'tool' || (meta.kind === 'faq' && owner?.category === 'usb')
  || (meta.kind === 'guide' && meta.key !== 'gd.fix-usb' && inApps.some(a => a.category === 'usb')) ? `      <p><a href="/guides/fix-usb-drive.html" data-i18n="foot.g4">Fix a damaged USB drive</a></p>
` : ''}      <p><a href="/contact.html" data-i18n="pg.help">Still stuck? Email us.</a></p>
    </section>
` : '';
  const main = `<main id="main" class="wrap narrow">
  <nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([h, t, k]) => `<a href="${h}"${k ? ` data-i18n="${k}"` : ''}>${t}</a>`).join(' / ')} / <span data-i18n="${KIND[meta.kind][1]}">${KIND[meta.kind][0]}</span></nav>
  <article class="panel doc">
    <h1 data-i18n="${meta.key}.h1">${meta.h1}</h1>
    <p class="lead" data-i18n="${meta.key}.desc">${meta.description}</p>
    <p class="updated"><span data-i18n="pg.updated">Last updated</span> <time datetime="${updated}">${updated}</time></p>
${body.trim()}
  </article>
${appCards}</main>`;
  const ld = [{
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      ...crumbs.map(([h, t], i) => ({ '@type': 'ListItem', position: i + 1, name: t, item: SITE + h })),
      { '@type': 'ListItem', position: crumbs.length + 1, name: stripTags(meta.h1), item: SITE + path },
    ],
  }];
  if (meta.kind === 'guide') ld.push({ '@context': 'https://schema.org', '@type': 'Article', headline: stripTags(meta.h1),
    description: stripTags(meta.summary || meta.description), url: SITE + path, dateModified: updated, inLanguage: 'en',
    author: { '@type': 'Organization', name: 'MixApplications', url: SITE + '/' },
    publisher: { '@type': 'Organization', name: 'MixApplications', url: SITE + '/', logo: SITE + '/assets/logo.png' },
    about: inApps.map(x => ({ '@type': 'SoftwareApplication', name: x.short || x.name, operatingSystem: 'Android', url: SITE + `/apps/${x.id}.html` })) });
  if (meta.kind === 'about') ld.push({ '@context': 'https://schema.org', '@type': 'AboutPage', name: stripTags(meta.h1),
    description: stripTags(meta.summary || meta.description), url: SITE + path, dateModified: updated, inLanguage: 'en',
    mainEntity: { '@type': 'Organization', name: 'MixApplications', url: SITE + '/', logo: SITE + '/assets/logo.png', email: EMAIL, sameAs: [PLAY_DEV] } });
  if (meta.kind === 'faq') {
    const qa = [...body.matchAll(/<details class="q">\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*<div class="a">([\s\S]*?)<\/div>\s*<\/details>/g)];
    if (!qa.length) throw new Error(`${rel}: FAQ page without <details class="q"> answers`);
    ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([, q, a]) => ({
      '@type': 'Question', name: stripTags(q), acceptedAnswer: { '@type': 'Answer', text: stripTags(a) } })) });
  }
  return {
    path, nav: 'apps', app: meta.app || null, kind: meta.kind, h1: meta.h1, linkTitle: stripTags(meta.h1),
    // optional meta.summary: a short meta description (<= 160 chars); the long description stays the visible lead
    title: meta.title, titleKey: `${meta.key}.title`, description: stripTags(meta.summary || meta.description),
    descKey: meta.summary ? `${meta.key}.summary` : `${meta.key}.desc`,
    ...(meta.summary ? { i18n: { [`${meta.key}.summary`]: meta.summary } } : {}),
    head: ld.map(x => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>\n`).join(''),
    main,
  };
}

// ---------------------------------------------------------------- 404
export function notFound() {
  return {
    path: '/404.html', nav: '', noindex: true,
    title: 'Page not found — MixApplications', description: 'This page does not exist.',
    main: `<main id="main" class="wrap nf">
  <span class="code">404 — unallocated</span>
  <h1 data-i18n="nf.t">This page isn't here</h1>
  <p data-i18n="nf.s">The link may be outdated, or the page has moved.</p>
  <a class="btn" href="/"><span data-i18n="nf.b">Back to the apps</span></a>
</main>`,
  };
}
