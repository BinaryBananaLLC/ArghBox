// The "What's new" notes: changelog.json next to config.php (docs/SPEC.md section 7d).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, startArghBox } from '../helpers/server.mjs';

async function withBox(changelog, fn) {
  const box = await startArghBox({ changelog });
  try { await fn(box); } finally { await box.stop(); }
}
const versions = async (box) => (await box.call('changelog')).json.versions;
const warnings = async (box) => (await box.call('health', { token: box.ownerToken })).json.warnings.filter((w) => w.startsWith('changelog.json'));
const v = (version, date, o = {}) => ({ version, date, items: ['Something.'], ...o });

describe('without a changelog.json', () => {
  let box;
  before(async () => { box = await startArghBox(); });
  after(async () => { await box.stop(); });

  test('list says so, the action answers an empty list and health does not complain', async () => {
    assert.equal((await box.list()).json.changelog, false);
    const r = await box.call('changelog');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true, versions: [] });
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await warnings(box), []);
    assert.equal((await box.call('changelog', { body: {} })).status, 405);
  });
});

describe('with a changelog.json', () => {
  test('dated versions come newest first; a draft without a date stays private', async () => {
    await withBox(fs.readFileSync(path.join(REPO, 'tests', 'fixtures', 'changelog.json'), 'utf8'), async (box) => {
      assert.equal((await box.list()).json.changelog, true);
      const r = await box.call('changelog');
      assert.deepEqual(r.json.versions.map((x) => x.version), ['3.2', '3.1']);
      assert.ok(!r.text.includes('Coming soon'));
      assert.deepEqual(r.json.versions[0], { version: '3.2', date: '2026-12-20', title: { en: 'Calendar view', pl: 'Widok kalendarza' }, items: [
        { type: 'new', text: { en: 'See your tasks on a calendar.', pl: 'Zobacz zadania w kalendarzu.' } },
        { type: 'improved', text: 'Search finds words inside checklists too.' },
        { type: 'fixed', text: 'Reminders no longer arrive twice after a time zone change.' },
      ] });
      assert.equal(r.json.versions[1].title, null);
      assert.deepEqual(r.json.versions[1].items[1], { type: '', text: 'Long task names wrap on small phones.' });
      assert.deepEqual(await warnings(box), [], 'a draft is not a mistake');
    });
  });

  test('the order is by date, and versions of one day keep the order of the file', async () => {
    await withBox({ versions: [v('1', '2026-01-05'), v('4', '2026-03-01'), v('3', '2026-03-01'), v('2', '2026-02-01')] }, async (box) => {
      assert.deepEqual((await versions(box)).map((x) => x.version), ['4', '3', '2', '1']);
    });
  });

  test('only drafts: no tab, no warning', async () => {
    await withBox({ versions: [v('next', undefined), v('later', null), v('empty', '')] }, async (box) => {
      assert.equal((await box.list()).json.changelog, false);
      assert.deepEqual(await versions(box), []);
      assert.deepEqual(await warnings(box), []);
    });
  });

  test('bad versions are left out and counted for the owner; a number is a fine version', async () => {
    const long = 'x'.repeat(900);
    await withBox({ versions: [
      v(15, '2026-12-24', { items: [{ type: 'surprise', text: `  two\n lines ${long}` }, { type: 'new', text: '' }, 7, null, { type: 'new', text: { 'Not a language!': 'x' } }] }),
      v('bad date', '2026-02-30'), v('', '2026-02-01'), v('no items', '2026-02-01', { items: [] }), v('words', 'yesterday'), 'text', v('ok', '2026-02-01'),
    ] }, async (box) => {
      const list = await versions(box);
      assert.deepEqual(list.map((x) => x.version), ['15', 'ok']);
      assert.equal(list[0].items.length, 1);
      assert.equal(list[0].items[0].type, '');
      assert.match(list[0].items[0].text, /^two lines x+/);
      assert.ok(list[0].items[0].text.length <= 500);
      const w = await warnings(box);
      assert.equal(w.length, 2);
      assert.match(w[0], /5 versions are not shown/);
      assert.match(w[1], /cut in 1 version \(15\)/);
      assert.equal((await box.call('health')).json.warnings, undefined, 'only the owner sees warnings');
    });
  });

  test('a version written as a number keeps its digits; a number that cannot keep them is not shown', async () => {
    const one = (version, date) => `{"version": ${version}, "date": "${date}", "items": ["Say \\"version\\": 3.0 out loud."]}`;
    await withBox(`{"versions": [${one('2.0', '2026-03-03')}, ${one('1.10', '2026-03-02')}, ${one('15', '2026-03-01')}, ${one('1.5e3', '2026-02-01')}]}`, async (box) => {
      const list = await versions(box);
      assert.deepEqual(list.map((x) => x.version), ['2.0', '1.10', '15']);
      assert.equal(list[0].items[0].text, 'Say "version": 3.0 out loud.', 'a text that looks like the key stays as it is');
      assert.match((await warnings(box))[0], /1 version is not shown \(a version needs a "version" like "2\.4"/);
    });
  });

  test('line breaks and tabs become spaces, so words and links stay apart', async () => {
    await withBox({ versions: [v('1', '2026-12-24', { title: 'Line one\nLine two', items: ['Faster maps.\nBetter search.', 'See\thttps://example.com', { type: 'new', text: { en: 'Read more:\r\nhttps://example.com/x' } }] })] }, async (box) => {
      const [one] = await versions(box);
      assert.equal(one.title, 'Line one Line two');
      assert.deepEqual(one.items.map((i) => i.text), ['Faster maps. Better search.', 'See https://example.com', { en: 'Read more: https://example.com/x' }]);
    });
  });

  test('a text that is too long is cut before a link, never inside it, and the owner hears about it', async () => {
    const named = '[help](https://example.community/help)', bare = 'https://example.community/help';
    const fill = (n) => 'ż'.repeat(n - 1) + ' '; // two bytes each: the limit counts characters
    await withBox({ versions: [
      v('long', '2026-12-24', { title: 'T'.repeat(130), items: [fill(465) + named, { type: 'new', text: { en: fill(480) + bare, pl: 'Krótko.' } }, fill(500 - named.length) + named, fill(400) + named + ' ' + 'y'.repeat(200), 'https://example.com/' + 'z'.repeat(600)] }),
      v('fine', '2026-12-23', { items: [fill(500 - bare.length) + bare] }),
    ] }, async (box) => {
      const [long, fine] = await versions(box);
      assert.equal(long.title, 'T'.repeat(120));
      assert.equal(long.items.length, 4, 'one address longer than the limit leaves nothing to show');
      assert.equal(long.items[0].text, 'ż'.repeat(464));
      assert.deepEqual(long.items[1].text, { en: 'ż'.repeat(479), pl: 'Krótko.' });
      assert.ok(long.items[2].text.endsWith(' ' + named), 'a link that just fits stays');
      assert.equal(long.items[2].text.length, 500);
      assert.ok(long.items[3].text.includes(named + ' yyy'), 'a link before the cut stays');
      assert.equal(long.items[3].text.length, 500);
      assert.ok(fine.items[0].text.endsWith(' ' + bare));
      const w = await warnings(box);
      assert.equal(w.length, 1);
      assert.match(w[0], /cut in 1 version \(long\)/);
    });
  });

  test('at most 50 versions, the newest', async () => {
    const many = Array.from({ length: 60 }, (_, i) => v(String(i), `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`));
    await withBox({ versions: many }, async (box) => {
      const list = await versions(box);
      assert.equal(list.length, 50);
      assert.equal(list[0].version, '59');
    });
  });

  test('a broken file hides the tab, tells the owner and never breaks the box', async () => {
    for (const bad of ['{"versions": [', '[]', '{"versions": "none"}', 'null', '']) {
      await withBox(bad, async (box) => {
        const list = await box.list();
        assert.equal(list.status, 200, JSON.stringify(bad));
        assert.equal(list.json.changelog, false);
        assert.deepEqual(await versions(box), []);
        assert.match((await warnings(box))[0], /not valid JSON/);
      });
    }
  });

  test('a byte order mark from a Windows editor is fine', async () => {
    await withBox('\uFEFF' + JSON.stringify({ versions: [v('1.0', '2026-12-24')] }), async (box) => {
      assert.deepEqual((await versions(box)).map((x) => x.version), ['1.0']);
    });
  });
});
