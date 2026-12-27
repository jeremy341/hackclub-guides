import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
const server = spawn('npx', ['next', 'start', '-p', '4321'], { stdio: 'ignore', detached: true });
const base = 'http://localhost:4321';
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const browser = await chromium.launch({ channel: 'chrome' });
const out = 'browser-test/out';
const errors = [];
const open = async (opts) => { const c = await browser.newContext(opts); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); return p; };
const desk = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' };
const p = await open(desk);
const shot = async (page, name, path, opts = {}) => { await page.goto(base + path, { waitUntil: 'networkidle' }); await page.screenshot({ path: `${out}/${name}.png`, ...opts }); console.log(name, '|', await page.title(), '|', await page.locator('link[rel=canonical]').getAttribute('href')); };
await shot(p, 'home', '/');
await p.locator('.questions').scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/questions.png` });
await p.locator('.questions a').first().click(); await p.waitForTimeout(1500); console.log('beginner link ->', p.url(), await p.locator('#all-guides').innerText()); await p.screenshot({ path: `${out}/beginner.png` });
await shot(p, 'guides', '/guides/');
await p.goto(base + '/'); await p.locator('.hero .lede a').first().click(); await p.waitForURL('**/guides/'); console.log('count link ->', p.url());
await p.locator('.all-list a[href="/guides/blink/"]').click(); await p.waitForURL('**/blink/'); console.log('list link ->', p.url());
await shot(p, 'guide', '/guides/blink/');
await shot(p, 'program', '/ysws/hackpad/');
await shot(p, 'docs', '/docs/');
await shot(p, 'docs-api', '/docs/api/');
await shot(p, 'search-docs', '/docs/website/search-engines-and-assistants/');
const d = await open({ ...desk, colorScheme: 'dark' });
await shot(d, 'home-dark', '/'); await d.locator('.questions').scrollIntoViewIfNeeded(); await d.waitForTimeout(500); await d.screenshot({ path: `${out}/questions-dark.png` });
const m = await open({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: 'light' });
await shot(m, 'phone-home', '/'); await m.locator('.questions').scrollIntoViewIfNeeded(); await m.waitForTimeout(500); await m.screenshot({ path: `${out}/phone-questions.png` });
await shot(m, 'phone-guides', '/guides/'); await shot(m, 'phone-guide', '/guides/blink/');
for (const path of ['/', '/guides/', '/guides/blink/']) { await m.goto(base + path); console.log('phone overflow', path, await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)); }
for (const path of ['/guides', '/sitemap-index.xml', '/llms.txt', '/robots.txt', '/api/v1/index.json', '/jam/onboard-grant', '/blink']) { const r = await fetch(base + path, { redirect: 'manual' }); console.log(path, r.status, r.headers.get('location') ?? ''); }
console.log('errors', JSON.stringify([...new Set(errors)], null, 1));
await browser.close(); process.kill(-server.pid); process.exit(0);
