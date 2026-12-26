// Clicks through the built site in Chrome, twice: as the Next.js server (3000) and as the plain files Nest gets (4000).
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const PART = process.env.PART; const OUT = `browser-test/out/${PART}`; mkdirSync(OUT, { recursive: true });
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown', '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.xml': 'application/xml' };
http.createServer((q, r) => { // what a file host does: folders give index.html, the rest is the 404 page
  let p = path.join('dist', decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (existsSync(p) && statSync(p).isDirectory()) { if (!q.url.split('?')[0].endsWith('/')) { r.writeHead(308, { location: new URL(q.url, 'http://x').pathname + '/' }); return r.end(); } p = path.join(p, 'index.html'); }
  const ok = existsSync(p) && statSync(p).isFile(); if (!ok) p = 'dist/404.html';
  r.writeHead(ok ? 200 : 404, { 'content-type': types[path.extname(p)] ?? 'application/octet-stream' }); createReadStream(p).pipe(r);
}).listen(4000);
const next = PART === 'server' && spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', '3000'], { stdio: 'inherit' });
for (let i = 0; next && i < 60; i++) { try { if ((await fetch('http://localhost:3000/robots.txt')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const report = { version: browser.version(), tests: [], notes: {} };
const ours = (u) => /localhost/.test(u);
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: 'dark', ...o });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !(/Failed to load resource/.test(m.text()) && !ours(m.location().url))) page.problems.push(`console: ${m.text().slice(0, 300)} @${m.location().url}`); });
  page.on('pageerror', (e) => page.problems.push(`error: ${String(e.stack ?? e).slice(0, 400)}`));
  page.on('response', (r) => { if (r.status() >= 400 && ours(r.url())) page.problems.push(`${r.status()} ${r.url()}`); });
  return page;
}
const eq = (a, b, what = '') => { if (a !== b) throw new Error(`${what} got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (v, what) => { if (!v) throw new Error(what); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function suite(name, base) {
  const all = []; let slots = 3; const queue = [];
  const test = (what, opts, fn) => { all.push((async () => { if (!slots) await new Promise((go) => queue.push(go)); else slots--; await run(what, opts, fn); const n = queue.shift(); if (n) n(); else slots++; })()); };
  const run = async (what, opts, fn) => {
    const page = await open(opts); const t = { site: name, what, ok: true };
    try { t.note = (await fn(page)) ?? undefined; if (page.problems.length && !opts?.allow) throw new Error('page problems: ' + [...new Set(page.problems)].slice(0, 6).join(' | ')); }
    catch (e) { t.ok = false; t.error = String(e.message ?? e).slice(0, 900); await page.screenshot({ path: `${OUT}/FAIL-${what.replace(/\W+/g, '-').slice(0, 40)}.png` }).catch(() => {}); }
    report.tests.push(t); console.log(t.ok ? 'PASS' : 'FAIL', name, what, t.error ?? t.note ?? ''); await page.context().close();
  };
  const go = (page, p) => page.goto(base + p, { waitUntil: 'load' });
  const heading = (page) => page.locator('#all-guides').innerText();
  // Records every view transition: which parts moved.
  const spy = (page) => page.addInitScript(() => {
    window.vt = []; const real = Document.prototype.startViewTransition;
    Document.prototype.startViewTransition = function (...a) { const t = real.apply(this, a); t.ready.then(() => { const anims = document.getAnimations().filter((x) => x.effect?.pseudoElement?.startsWith('::view-transition')); window.vt.push(anims.filter((x) => x.effect.getComputedTiming().duration > 0).map((x) => x.effect.pseudoElement.replace(/r-([A-Za-z0-9]+)/, (m, b) => { try { return atob(b); } catch { return m; } }))); if (window.freeze) anims.forEach((x) => { x.pause(); x.currentTime = window.freeze; }); }).catch((e) => window.vt.push(['skipped: ' + e.message])); return t; };
  });

  await test('home page opens', {}, async (p) => { await go(p, '/'); eq(await p.locator('h1').innerText(), 'Hack Club Guides'); await wait(800); return `${await p.locator('a.card').count()} cards`; });
  await test('topic tab filters, address follows, reload keeps it, clear works', {}, async (p) => {
    await go(p, '/'); await p.locator('.tabs button', { hasText: 'Hardware' }).click(); await p.waitForFunction(() => /found/.test(document.querySelector('#all-guides').innerText));
    const h = await heading(p); ok(/topic=Hardware/.test(p.url()), p.url()); await p.reload(); await p.waitForFunction((x) => document.querySelector('#all-guides').innerText === x, h);
    await p.getByRole('button', { name: 'Clear filters' }).click(); eq(await heading(p), 'All guides'); return h; });
  await test('level dropdown filters', {}, async (p) => { await go(p, '/'); await p.locator('.dd-btn[aria-label^="Level"]').click(); await p.locator('.dd-opts li', { hasText: 'Beginner' }).first().click(); await p.waitForFunction(() => /found/.test(document.querySelector('#all-guides').innerText)); ok(/level=beginner/.test(p.url()), p.url()); return heading(p); });
  await test('filtered link opens filtered, show more adds cards', {}, async (p) => { await go(p, '/?topic=Hardware&level=beginner'); await p.waitForSelector('button.more'); const a = await p.locator('ul.cards a.card').count(); await p.locator('button.more').click(); await p.waitForFunction((n) => document.querySelectorAll('ul.cards a.card').length > n, a); return `${a} then ${await p.locator('ul.cards a.card').count()}, ${await heading(p)}`; });
  await test('search: Ctrl K, names, inside guides, Enter opens', {}, async (p) => {
    await go(p, '/'); await p.keyboard.press('Control+k'); await p.keyboard.type('arduino', { delay: 30 }); await p.waitForSelector('#find-panel .row'); await p.waitForSelector('#find-panel .row.deep');
    const n = await p.locator('#find-panel .row').count(); await p.screenshot({ path: `${OUT}/${name}-search.png` }); const href = await p.locator('#find-panel .row').first().getAttribute('href'); await p.keyboard.press('Enter'); await p.waitForURL('**' + href); return `${n} rows, opened ${href}`; });
  await test('search: Escape closes, nonsense says none', {}, async (p) => { await go(p, '/docs/'); await p.keyboard.press('/'); await p.keyboard.type('ʬʬʬ'); await p.waitForSelector('.none, #find-panel .row.deep'); const none = await p.locator('.none').count(); await p.keyboard.press('Escape'); await p.waitForSelector('.find[data-state=closed]'); return none ? 'says none' : 'found something'; });
  await test('theme: light, survives reload', {}, async (p) => { await go(p, '/'); eq(await p.locator('html').getAttribute('data-theme'), 'dark'); await p.locator('header .tm .trigger').click(); await p.locator('header .tm .item[data-choice=light]').click(); await p.waitForSelector('html[data-theme=light]'); await wait(900); await p.reload(); eq(await p.locator('html').getAttribute('data-theme'), 'light'); });
  await test('card picture flies into the guide and back', {}, async (p) => {
    await spy(p); await go(p, '/'); const card = p.locator('a.starter').first(); await card.scrollIntoViewIfNeeded(); await p.waitForFunction(() => document.querySelector('a.starter .pic')?.complete); await wait(500);
    const href = await card.getAttribute('href'); await p.evaluate(() => { window.freeze = 130; }); await card.click(); await p.waitForURL('**' + href); await wait(700);
    await p.screenshot({ path: `${OUT}/${name}-fly-in.png`, timeout: 4000 }).catch(() => {});
    const first = await p.evaluate(() => { window.freeze = 0; document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }); return window.vt; }); await wait(900);
    ok(first.flat().some((x) => /group\(.*cover/.test(x)), 'no cover in the transition: ' + JSON.stringify(first));
    ok(first.flat().some((x) => /(old|new)\(/.test(x)), 'page did not settle in: ' + JSON.stringify(first));
    await p.evaluate(() => { window.vt = []; }); await p.locator('a.brand:visible').first().click(); await p.waitForSelector('a.starter'); await wait(1200);
    const back = await p.evaluate(() => window.vt); ok(back.flat().some((x) => /cover/.test(x)), 'no flight back: ' + JSON.stringify(back)); return JSON.stringify([...new Set(first.flat())]).slice(0, 400); });
  await test('card far down the list flies too, back returns to the same spot', {}, async (p) => {
    await spy(p); await go(p, '/'); const card = p.locator('ul.cards a.card[href^="/guides/"]').nth(9); await card.scrollIntoViewIfNeeded(); await wait(700); const y = await p.evaluate(() => scrollY); const href = await card.getAttribute('href'); await card.click(); await p.waitForURL('**' + href); await wait(1200);
    const vt = await p.evaluate(() => window.vt); ok(vt.flat().some((x) => /cover/.test(x)), 'no flight: ' + JSON.stringify(vt)); eq(await p.evaluate(() => scrollY), 0, 'guide starts at the top:'); await p.goBack(); await p.waitForSelector('ul.cards a.card'); await wait(1200); const y2 = await p.evaluate(() => scrollY); ok(Math.abs(y - y2) < 60, `scroll ${y} came back as ${y2}`); });
  await test('less motion: nothing moves', { reducedMotion: 'reduce' }, async (p) => { await spy(p); await go(p, '/'); await p.locator('a.starter').first().click(); await p.waitForURL('**/guides/**'); await wait(500); const n = (await p.evaluate(() => window.vt)).flat().filter((x) => x.startsWith('::')); eq(n.length, 0, 'moving parts:'); });
  await test('sidebar: opens a topic, stays open on the next page, marks it, hides', {}, async (p) => {
    await go(p, '/'); const s = p.locator('#starlight__sidebar'); await s.locator('summary', { hasText: 'Games' }).first().click(); await wait(500); const inner = s.locator('details details details summary:visible').first(); if (await inner.count()) await inner.click(); await wait(500); const link = s.locator('a[href^="/guides/"]:visible').first(); await link.waitFor(); const href = await link.getAttribute('href'); await link.click(); await p.waitForURL('**' + href);
    ok(await s.locator(`a[href="${href}"][aria-current=page]`).first().isVisible(), 'current link not marked'); await p.locator('.fold').click(); await p.reload(); eq(await p.locator('html').getAttribute('data-sidebar'), 'hidden'); });
  await test('guide: table of contents follows, links jump', {}, async (p) => { await go(p, '/guides/blink/'); const l = p.locator('.right-sidebar-panel .toc a').nth(2); const h = await l.getAttribute('href'); await l.click(); await wait(900); eq(new URL(p.url()).hash, h); ok(await p.locator('.right-sidebar-panel .toc a[aria-current=true]').count(), 'none marked'); });
  await test('guide: copy button copies code', {}, async (p) => { await go(p, '/guides/typescript-with-hono/'); await p.locator('.expressive-code').first().scrollIntoViewIfNeeded(); await p.locator('.expressive-code').first().hover(); await p.locator('.expressive-code .copy button').first().click(); await wait(300); const t = await p.evaluate(() => navigator.clipboard.readText()); ok(t.length > 3, 'empty clipboard'); return t.slice(0, 60); });
  await test('guide: copy button works after moving there from another page', {}, async (p) => { await go(p, '/guides/blink/'); await p.keyboard.press('/'); await p.keyboard.type('hono'); await p.waitForSelector('#find-panel .row'); await p.keyboard.press('Enter'); await p.waitForURL('**/guides/*hono*/**'); await wait(900); const b = p.locator('.expressive-code').first(); await b.scrollIntoViewIfNeeded(); await b.hover(); await b.locator('.copy button').click(); await wait(300); ok((await p.evaluate(() => navigator.clipboard.readText())).length > 3, 'empty clipboard'); });
  await test('guide: video plays only on a press', { allow: true }, async (p) => { await go(p, '/guides/blot-raymarching/'); const b = p.locator('.play-video').first(); await b.scrollIntoViewIfNeeded(); eq(await p.locator('iframe[src*="youtube"]').count(), 0, 'players before:'); await b.click(); await p.waitForSelector('iframe[src*="youtube"], iframe[src*="vimeo"]'); });
  await test('guide: picture viewer opens and closes', {}, async (p) => { await go(p, '/guides/blink/'); const i = p.locator('img.zoomable').first(); await i.scrollIntoViewIfNeeded(); await i.click(); await p.waitForSelector('dialog.viewer[open]'); await p.keyboard.press('Escape'); await p.waitForSelector('dialog.viewer[open]', { state: 'detached' }).catch(async () => ok(!(await p.locator('dialog.viewer[open]').count()), 'still open')); });
  await test('guide: PDF, 3D model and checklist', {}, async (p) => {
    await go(p, '/guides/zz-embeds/'); await p.waitForSelector('canvas.pdf-page'); const inked = () => p.evaluate(() => { const c = document.querySelector('canvas.pdf-page'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] < 100) n++; return n; }); await wait(1500); ok((await inked()) > 50, 'the PDF page is blank'); await p.locator('.pdf-more').click(); await wait(600); eq(await p.locator('canvas.pdf-page:visible').count(), 2);
    await p.locator('#a-model').scrollIntoViewIfNeeded(); await wait(4000); await p.screenshot({ path: `${OUT}/model.png` }); await p.locator('li.task-list-item input').first().click(); await p.screenshot({ path: `${OUT}/${name}-embeds.png`, fullPage: true }); await p.reload(); await wait(500); ok(await p.locator('li.task-list-item input').first().isChecked(), 'tick forgotten'); return `${await p.locator('[data-model] canvas, .model canvas').count()} model canvas`; });
  await test('guide: leaving while the PDF loads is clean', {}, async (p) => { await go(p, '/guides/zz-embeds/'); await p.locator('a.brand:visible').first().click(); await p.waitForSelector('a.starter'); await wait(2500); });
  await test('program page: header, list and its own search', {}, async (p) => { await go(p, '/ysws/tty/'); const a = await p.locator('a.card').count(); await p.locator('.library .search input').fill('bubble'); await p.waitForFunction((n) => document.querySelectorAll('a.card').length < n, a); return `${a} then ${await p.locator('a.card').count()}`; });
  await test('docs: menu moves between pages and back to the guides', {}, async (p) => { await go(p, '/docs/'); await p.locator('#starlight__sidebar a[href="/docs/website/run-it-locally/"]').first().click().catch(async () => { await p.locator('#starlight__sidebar summary', { hasText: /website/i }).first().click(); await p.locator('#starlight__sidebar a[href="/docs/website/run-it-locally/"]').first().click(); }); await p.waitForURL('**/run-it-locally/'); await p.locator('.docs-back').click(); await p.waitForSelector('a.starter'); });
  await test('404 suggests a guide', { allow: true }, async (p) => { const r = await go(p, '/guides/blinkk/'); eq(r.status(), 404); await p.waitForSelector('.maybe-link, .lost-link'); await wait(500); await p.screenshot({ path: `${OUT}/${name}-404.png` }); return p.locator('.maybe-link, .lost-link').first().innerText(); });
  await test('old address leads to the guide', {}, async (p) => { await go(p, '/blink/'); await p.waitForURL('**/guides/blink/'); eq(await p.locator('h1').count() > 0, true); });
  await test('finished project opens', { allow: true }, async (p) => { await go(p, '/demos/tier-list/'); await wait(500); ok((await p.locator('body').innerText()).trim().length > 5, 'empty page'); });
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  await test('phone: menu opens, a link closes it', phone, async (p) => { await go(p, '/'); await p.locator('.sl-menu-button').click(); await p.waitForSelector('#starlight__sidebar:popover-open'); await p.screenshot({ path: `${OUT}/${name}-phone-menu.png` }); await p.locator('#starlight__sidebar a[href="/docs/"]').click(); await p.waitForURL('**/docs/'); await wait(500); eq(await p.locator('#starlight__sidebar:popover-open').count(), 0, 'menus open:'); eq(await p.locator('[inert]').count(), 0, 'blocked parts:'); });
  await test('phone: filter sheet', phone, async (p) => { await go(p, '/'); await p.locator('.filters-toggle').click(); await p.waitForSelector('.toolbar.open'); await wait(500); await p.locator('.dd-btn[aria-label^="Level"]').click(); await p.locator('.dd-opts li', { hasText: 'Beginner' }).first().click(); await wait(400); await p.screenshot({ path: `${OUT}/${name}-phone-filters.png` }); await p.locator('.sheet-go').click(); await wait(700); return heading(p); });
  await test('phone: card flies into the guide', phone, async (p) => { await spy(p); await go(p, '/'); const c = p.locator('a.starter').first(); await c.scrollIntoViewIfNeeded(); await wait(500); await c.click(); await p.waitForURL('**/guides/**'); await wait(1000); ok((await p.evaluate(() => window.vt)).flat().some((x) => /cover/.test(x)), 'no flight: ' + JSON.stringify(await p.evaluate(() => window.vt))); });
  await Promise.all(all);
}
if (PART === 'server') await suite('server', 'http://localhost:3000');
if (PART === 'files') await suite('files', 'http://localhost:4000');

if (PART === 'pages') {
// Every page, on a phone's width: script errors, our own missing files, broken pictures, sideways scrolling.
const pages = []; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (['demos', '_next', 'pagefind', 'api', 'samples'].includes(e.name) && d === 'dist') continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name === 'index.html' && !readFileSync(f, 'utf8').includes('http-equiv="refresh"')) pages.push(path.dirname(f).slice(4) + '/'); } }; walk('dist');
const bad = []; const broken = {}; let at = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  const p = await open({ viewport: { width: 390, height: 844 } }); await p.context().route((u) => !/localhost|cdn\.hackclub|hackclub-assets|githubusercontent/.test(u.host), (r) => r.abort());
  while (at < pages.length) {
    const u = pages[at++]; p.problems = [];
    try { await p.goto('http://localhost:4000' + u, { waitUntil: 'domcontentloaded', timeout: 20000 }); await wait(350);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 1) p.problems.push(`scrolls sideways by ${wide}px`);
      const pics = await p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getAttribute('src')).map((i) => i.currentSrc || i.src)); for (const x of pics) if (/localhost/.test(x)) p.problems.push('broken picture ' + x); else (broken[new URL(x).host] ??= []).push(x + ' on ' + u);
    } catch (e) { p.problems.push(String(e.message).slice(0, 200)); }
    if (p.problems.length) bad.push({ u, problems: [...new Set(p.problems)].slice(0, 5) });
  } await p.context().close(); }));
report.crawl = { pages: pages.length, bad }; report.notes.brokenOutside = Object.fromEntries(Object.entries(broken).map(([h, l]) => [h, [l.length, l[0]]]));

// The same pages on the live site and here, side by side.
report.compare = [];
const looks = [['/', 'home'], ['/guides/blink/', 'blink'], ['/guides/3d-website/', '3d-website'], ['/ysws/tty/', 'tty'], ['/docs/write/', 'docs'], ['/orpheus/', 'orpheus']];
for (const [size, w, h] of [['wide', 1400, 900], ['phone', 390, 844]]) for (const theme of ['dark', 'light']) for (const [u, n] of looks) {
  try { const shots = []; for (const base of ['https://guides.dino.icu', 'http://localhost:4000']) { const p = await open({ viewport: { width: w, height: h }, colorScheme: theme, reducedMotion: 'reduce' }); await p.goto(base + u, { waitUntil: 'load', timeout: 30000 }); await wait(1500); shots.push(await p.screenshot()); await p.context().close(); }
    const raw = await Promise.all(shots.map((s) => sharp(s).removeAlpha().raw().toBuffer())); let d = 0; for (let i = 0; i < raw[0].length; i += 3) if (Math.abs(raw[0][i] - raw[1][i]) + Math.abs(raw[0][i + 1] - raw[1][i + 1]) + Math.abs(raw[0][i + 2] - raw[1][i + 2]) > 60) d++;
    const pct = +((d / (raw[0].length / 3)) * 100).toFixed(2); report.compare.push({ page: u, size, theme, pct });
    await sharp({ create: { width: w * 2 + 20, height: h, channels: 3, background: '#f0f' } }).composite([{ input: shots[0], left: 0, top: 0 }, { input: shots[1], left: w + 20, top: 0 }]).jpeg({ quality: 70 }).toFile(`${OUT}/compare-${n}-${size}-${theme}.jpg`);
  } catch (e) { report.compare.push({ page: u, size, theme, error: String(e.message).slice(0, 200) }); }
}

// Every word on the page: where it stands and how it looks, on the live site and here.
const words = () => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const t = n.data.trim().replace(/\s+/g, ' '); const e = n.parentElement; if (!t || e.closest('script,style,noscript,template')) continue; const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); if (!b.width || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const c = getComputedStyle(e); out.push([t.slice(0, 60), Math.round(b.x), Math.round(b.y + scrollY), Math.round(b.width), c.color, c.fontSize, c.fontWeight, c.textDecorationLine]); }
  for (const e of document.querySelectorAll('svg, img, button, summary, hr, pre, figure, table, blockquote, aside')) { if (!e.checkVisibility()) continue; const b = e.getBoundingClientRect(); if (b.width) out.push([`<${e.localName} ${(e.getAttribute('class') ?? '').replace(/\b(astro|svelte)\S*/g, '').trim().slice(0, 30)}>`, Math.round(b.x), Math.round(b.y + scrollY), Math.round(b.width), getComputedStyle(e).backgroundColor, Math.round(b.height), e.localName === 'svg' ? (e.childElementCount > 0 || getComputedStyle(e).maskImage !== 'none') : '', '']); }
  return out; };
report.words = [];
const guides = pages.filter((x) => x.startsWith('/guides/')); const picked = ['/', '/guides/blink/', '/guides/3d-website/', '/guides/typescript-with-hono/', '/ysws/tty/', '/ysws/pixl/', '/docs/', '/docs/write/', '/docs/website/embeds/', '/heidi/', ...guides.filter((x, i) => i % 45 === 7)].filter((x) => pages.includes(x));
const jobs = picked.flatMap((u) => [[1400, 900], [390, 844]].map((z) => [u, z])); let j = 0;
await Promise.all(Array.from({ length: 5 }, async () => { while (j < jobs.length) { const [u, [w, h]] = jobs[j++]; try { const got = []; for (const base of ['https://guides.dino.icu', 'http://localhost:4000']) { const p = await open({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); await p.goto(base + u, { waitUntil: 'load', timeout: 30000 }); await wait(1200); got.push(await p.evaluate(words)); await p.context().close(); }
  const [a, b] = got.map((l) => l.map((x) => JSON.stringify(x))); const A = new Map(), B = new Map(); for (const x of a) A.set(x, (A.get(x) ?? 0) + 1); for (const x of b) B.set(x, (B.get(x) ?? 0) + 1);
  const only = (X, Y) => [...X].filter(([k, n]) => n > (Y.get(k) ?? 0)).map(([k]) => k); const gone = only(A, B), extra = only(B, A); report.words.push({ u, w, total: a.length, gone: gone.length, extra: extra.length, live: gone.slice(0, 6), here: extra.slice(0, 6) }); } catch (e) { report.words.push({ u, w, error: String(e.message).slice(0, 200) }); } } }));
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
await browser.close(); next && next.kill(); process.exit(0);
