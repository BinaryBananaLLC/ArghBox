// Records docs/images/demo.gif, the README's hero: the real widget on the GitHub Pages demo (Contoso Tasks), with
// captions, a drawn cursor and a made-up Claude Code run. Run it again after a change to the tab or the dialog.
// Usage: npm install --no-save gifenc pngjs     (do not commit the package.json change)
//        node art/src/capture-demo.mjs [out.gif]     default docs/images/demo.gif
import { chromium } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages, servePages } from '../../tools/build-pages.mjs';

const require = createRequire(import.meta.url);
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const { PNG } = require('pngjs');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = resolve(process.argv[2] || join(root, 'docs', 'images', 'demo.gif'));
const W = 900, H = 660, TICK = 80; // ms per moving frame

const RUN = [
  ['no', 'Best crypto signals, join now…', 'spam: rejected, author blocked'],
  ['no', 'test', 'test post: rejected'],
  ['to', 'Repeat a task every week', 'merged into Recurring tasks'],
  ['ok', 'Export to PDF cuts off long lists', 'published as a bug'],
  ['ok', 'Is my data private?', 'published'],
  ['ask', 'make it better', 'too vague: waits for you'],
];

const dir = mkdtempSync(join(tmpdir(), 'arghbox-gif-'));
buildPages({ out: dir });
const site = await servePages({ dir });
const browser = await chromium.launch();
const frames = []; // { png, delay }

try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, colorScheme: 'light' });
  await page.goto(site.url);
  await page.locator('#arghbox-root .t').waitFor();
  await page.addStyleTag({ content: '.demo-bar{display:none!important}' }); // the notes for people who try the demo
  await page.evaluate(overlay, RUN);
  await page.waitForTimeout(400);

  /** One frame that stays for `delay` ms. */
  const shot = async (delay = TICK) => frames.push({ png: await page.screenshot(), delay });
  const stage = (fn, arg) => page.evaluate(([f, a]) => window.__stage[f](a), [fn, arg]);
  const fade = async (fn, arg) => { for (const k of [0.35, 0.7, 1]) { await stage(fn, { ...arg, k }); await shot(); } };
  let at = { x: 415, y: 420 };
  await stage('cursor', at);
  const move = async (loc, dx = 0, dy = 0, steps = 9) => {
    const b = await loc.boundingBox();
    const to = { x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 + dy }, from = at;
    for (let i = 1; i <= steps; i++) {
      const e = i / steps, k = e * e * (3 - 2 * e); // ease in and out
      at = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      await stage('cursor', at);
      await shot();
    }
  };
  const click = async (loc) => {
    for (const k of [0.4, 1]) { await stage('ring', k); await shot(); }
    await stage('ring', 0);
    await loc.click();
  };
  const panel = page.locator('#arghbox-root .panel');
  const pri = panel.locator('.pri');

  // 1. the tab
  await shot(900);
  await fade('caption', { n: 1, text: 'Your site gets a Feedback tab.' });
  await shot(900);
  const tab = page.locator('#arghbox-root .t');
  await move(tab, 4, 8, 11);
  await shot(500);
  await click(tab);

  // 2. vote, then start a new entry and get pointed to the one that exists
  const first = panel.locator('.it').filter({ hasText: 'Recurring tasks' }).first();
  await first.waitFor();
  await page.waitForTimeout(450); // the dialog has slid in
  await fade('caption', { n: 2, text: 'Visitors vote and post ideas. No sign-up.' });
  await shot(900);
  await move(first.locator('.vote'), 2, 4);
  await click(first.locator('.vote'));
  await page.waitForTimeout(350);
  await shot(900);
  await move(pri);
  await click(pri);
  const title = panel.locator('#f-title');
  await title.waitFor();
  await page.waitForTimeout(350);
  await shot(500);
  await move(title, 60, 4, 7);
  await title.click();
  for (const ch of 'dark mode please') { await page.keyboard.type(ch); await shot(70); }
  await panel.locator('.sim .it').first().waitFor();
  await page.waitForTimeout(300);
  await shot(2000);

  // 3. the owner's Claude Code empties the box
  await stage('caption', { n: 3, text: 'Your Claude Code clears out the spam and duplicates.', k: 1 });
  await fade('terminal', {});
  await shot(400);
  const ask = 'Empty the ArghBox';
  for (let i = 1; i <= ask.length; i++) { await stage('type', ask.slice(0, i)); await shot(60); }
  await shot(400);
  for (let i = 1; i <= RUN.length + 2; i++) { await stage('lines', i); await shot(i === 1 ? 700 : 420); }
  await shot(2200);

  // 4. the clean public list
  await panel.locator('.hd .ib').first().click();
  await first.waitFor();
  await page.waitForTimeout(350);
  await stage('caption', { n: 4, text: 'Visitors see a clean list and your plans.', k: 1 });
  for (const k of [0.65, 0.3, 0]) { await stage('terminal', { k }); await shot(); }
  await shot(500);
  await move(first.locator('.bd').first(), 6, 8);
  await shot(2600);
} finally {
  await browser.close();
  await site.close();
  rmSync(dir, { recursive: true, force: true });
}

// ---- encode: one palette, and only the pixels that changed since the last frame ----
const shots = frames.map((f) => ({ delay: f.delay, data: PNG.sync.read(f.png).data }));
const palette = quantize(Buffer.concat(shots.filter((_, i) => i % 8 === 0).map((s) => s.data)), 254, { format: 'rgb565' });
palette.push([255, 255, 255]); // white stays white (the quantizer blends it with the page's pale blue)
palette.push([255, 0, 255]); // slot 255: transparent (unchanged pixels)
const merged = [];
for (const s of shots) {
  const idx = Uint8Array.from(applyPalette(s.data, palette.slice(0, 255), 'rgb565'));
  const last = merged.at(-1);
  if (last && Buffer.compare(last.idx, idx) === 0) last.delay += s.delay;
  else merged.push({ idx, delay: s.delay });
}
const gif = GIFEncoder();
merged.forEach(({ idx, delay }, i) => {
  if (i === 0) return gif.writeFrame(idx, W, H, { palette, delay, repeat: 0 });
  const prev = merged[i - 1].idx;
  gif.writeFrame(idx.map((v, k) => (v === prev[k] ? 255 : v)), W, H, { delay, transparent: true, transparentIndex: 255, dispose: 1 });
});
gif.finish();
writeFileSync(out, gif.bytes());
console.log(`${out}: ${W}x${H}, ${merged.length} frames, ${(merged.reduce((n, f) => n + f.delay, 0) / 1000).toFixed(1)} s, ${(gif.bytes().length / 1e6).toFixed(2)} MB`);

/** Runs in the page: the caption, the cursor and the terminal, drawn over the site and the dialog. */
function overlay(run) {
  const el = (tag, css, parent, text) => {
    const e = document.createElement(tag);
    e.style.cssText = css;
    if (text != null) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  const top = el('div', 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:"Segoe UI",system-ui,sans-serif', document.documentElement);
  const term = el('div', 'position:absolute;inset:0;background:#f5ede0;opacity:0', top);
  const win = el('div', 'position:absolute;left:20px;right:20px;top:62px;height:426px;border-radius:14px;background:#1c1a18;overflow:hidden;box-shadow:0 14px 40px rgba(60,40,20,.28);font:600 17px/1.75 ui-monospace,"Cascadia Mono",Consolas,monospace;color:#fff', term);
  const bar = el('div', 'height:44px;background:#2b2725;display:flex;align-items:center;gap:8px;padding:0 18px;color:#b5aca6;font-size:14px', win);
  for (let i = 0; i < 3; i++) el('i', 'width:11px;height:11px;border-radius:50%;background:#5b5450', bar);
  el('span', 'margin-left:12px', bar, '~/contoso-site · claude');
  const body = el('div', 'padding:16px 22px', win);
  const line = (css = '') => el('div', 'white-space:pre;' + css, body);
  const prompt = line();
  el('span', 'color:#f0785f', prompt, '> ');
  const typed = el('span', '', prompt, '');
  const caret = el('span', 'background:#fff', prompt, ' ');
  const dot = (parent) => el('span', 'color:#f0785f', parent, '● ');
  const rows = [];
  const head = line('visibility:hidden;margin-top:8px;color:#b5aca6');
  dot(head); el('span', '', head, '6 new entries. Judging them by your RULES.md...');
  rows.push(head);
  const MARK = { no: ['✗', '#ff8a7a'], to: ['→', '#8ab4ff'], ok: ['✓', '#9fe0b0'], ask: ['?', '#ffd777'] };
  for (const [kind, title, what] of run) {
    const r = line('visibility:hidden;padding-left:12px;display:flex');
    el('span', 'width:26px;color:' + MARK[kind][1], r, MARK[kind][0]);
    el('span', 'width:392px', r, title);
    el('span', 'color:#b5aca6;font-weight:400', r, what);
    rows.push(r);
  }
  const done = line('visibility:hidden;margin-top:8px;color:#9fe0b0');
  dot(done); el('span', '', done, 'Done. Every change is logged and can be undone.');
  rows.push(done);

  const cap = el('div', 'position:absolute;left:22px;bottom:22px;display:flex;align-items:center;gap:14px;padding:14px 20px 14px 14px;border-radius:14px;background:#231d1a;color:#fff;font-weight:700;font-size:26px;line-height:1.25;box-shadow:0 8px 28px rgba(0,0,0,.3);opacity:0', top);
  const num = el('b', 'flex:none;width:42px;height:42px;border-radius:50%;background:#e8553d;display:grid;place-items:center;font-size:22px', cap);
  const words = el('span', 'text-wrap:balance', cap);
  const ring = el('div', 'position:absolute;width:52px;height:52px;margin:-26px 0 0 -26px;border:3px solid #e8553d;border-radius:50%;opacity:0', top);
  const cur = el('div', 'position:absolute;width:22px;height:22px', top);
  cur.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 2v18l4.6-4.4 3 6.6 3-1.4-3-6.4H19z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  window.__stage = {
    cursor(p) { cur.style.left = p.x - 5 + 'px'; cur.style.top = p.y - 2 + 'px'; ring.style.left = p.x + 'px'; ring.style.top = p.y + 'px'; },
    ring(k) { ring.style.opacity = k ? 1.1 - k * 0.5 : 0; ring.style.transform = 'scale(' + (0.5 + k * 0.5) + ')'; },
    caption(c) { num.textContent = c.n; words.textContent = c.text; cap.style.maxWidth = c.n === 3 ? 'none' : '400px'; cap.style.opacity = c.k; },
    terminal(t) { term.style.opacity = t.k; cur.style.opacity = 1 - t.k; },
    type(s) { typed.textContent = s; },
    lines(n) { caret.style.display = 'none'; rows.forEach((r, i) => { r.style.visibility = i < n ? 'visible' : 'hidden'; }); },
  };
}
