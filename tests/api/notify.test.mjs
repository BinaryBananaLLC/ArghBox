// Notifications (SPEC section 7c): instant pings, the daily summary, the test button, email and the config checks.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { newVoter, nextIp, startArghBox } from '../helpers/server.mjs';
import { startFakeHook } from '../helpers/fake-hook.mjs';
import { decodeQp, decodeWords, parseMail, startMailCatcher } from '../helpers/mail-catcher.mjs';
import { dbExec, dbRows } from '../helpers/db.mjs';

/** Start a box and a fake receiver; config may be a function of the receiver URL. */
async function withBox(config, fn, opts = {}) {
  const hook = await startFakeHook();
  const box = await startArghBox({ config: typeof config === 'function' ? config(hook.url) : config, ...opts });
  try {
    await fn(box, hook);
  } finally {
    await box.stop();
    await hook.stop();
  }
}

const byPath = (reqs, p) => reqs.find((r) => r.url === p || r.url.startsWith(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('instant pings', () => {
  test('a new visitor entry pings every target, shaped for each service, with visitor text made harmless', async () => {
    await withBox((u) => ({
      notify: [
        { url: `${u}/ntfy/my-secret-topic`, format: 'ntfy' },
        { url: `${u}/discord`, format: 'discord' },
        { url: `${u}/slack`, format: 'slack' },
        { url: `${u}/bot123:ABC/sendMessage?chat_id=42`, format: 'telegram' },
        { url: `${u}/json`, token: 'tk_secret' },
      ],
    }), async (box, hook) => {
      const title = 'Map <b>breaks</b> @everyone *now*';
      const r = await box.add({ type: 'bug', title, body: 'Steps:\n1. open [this](http://evil.example)\n2. boom' }, nextIp());
      assert.equal(r.status, 200);
      assert.equal(r.json.ok, true);
      const reqs = await hook.waitFor(5);
      for (const q of reqs) {
        assert.equal(q.method, 'POST');
        assert.match(q.headers['content-type'], /application\/json/);
        assert.match(q.headers['user-agent'], /^ArghBox\/\d/);
      }

      const ntfy = byPath(reqs, '/ntfy/');
      assert.equal(ntfy.url, '/ntfy/', 'ntfy gets the JSON publish at the server root');
      assert.equal(ntfy.json.topic, 'my-secret-topic');
      assert.equal(ntfy.json.title, 'New bug on Test Box');
      assert.match(ntfy.json.message, /Map <b>breaks<\/b> @everyone \*now\*/);
      assert.match(ntfy.json.message, /Steps: 1\. open/);
      assert.deepEqual(ntfy.json.tags, ['bug']);
      assert.match(ntfy.json.click, /\/admin\/#pending$/);
      assert.equal(ntfy.json.actions[0].url, ntfy.json.click);
      assert.equal(ntfy.headers.authorization, undefined);

      const discord = byPath(reqs, '/discord');
      assert.deepEqual(discord.json.allowed_mentions, { parse: [] }, 'visitor text can never ping a Discord channel');
      assert.equal(discord.json.flags, 4);
      assert.match(discord.json.content, /^\*\*New bug on Test Box\*\*/);
      assert.ok(discord.json.content.includes('Map \\<b\\>breaks\\</b\\> \\@everyone \\*now\\*'), discord.json.content);
      assert.ok(discord.json.content.includes('\\[this\\](http'), 'no masked links from visitors');

      const slack = byPath(reqs, '/slack');
      assert.ok(slack.json.text.includes('Map &lt;b&gt;breaks&lt;/b&gt; @everyone'), slack.json.text);
      assert.match(slack.json.text, /\|Review it>$/);
      assert.equal(slack.json.unfurl_links, false);

      const tg = byPath(reqs, '/bot123');
      assert.equal(tg.url, '/bot123:ABC/sendMessage', 'the query moves into the body');
      assert.equal(tg.json.chat_id, '42');
      assert.ok(tg.json.text.startsWith('New bug on Test Box\n\n' + title));
      assert.equal(tg.json.parse_mode, undefined, 'plain text: no markup from visitors');

      const json = byPath(reqs, '/json');
      assert.equal(json.headers.authorization, 'Bearer tk_secret');
      assert.equal(json.json.event, 'entry');
      assert.equal(json.json.site.name, 'Test Box');
      assert.equal(json.json.entries[0].title, title);
      assert.equal(json.json.entries[0].id, r.json.entry.id);
      assert.equal(json.json.entries[0].state, 'pending');
      assert.equal(json.json.entries[0].url, null);
      assert.match(json.json.entries[0].admin_url, /\/admin\/#pending$/);
      assert.match(json.json.text, /^New bug on Test Box\n/);

      // The admin page sees where pings go (masked) and how the last one went. Only the owner also gets the
      // ntfy topic, to type into the ntfy app; the triage and read tokens never see it.
      const st = (await box.admin('admin.stats')).json.notify;
      assert.equal(st.instant.length, 5);
      assert.deepEqual(st.instant.map((t) => t.format), ['ntfy', 'discord', 'slack', 'telegram', 'json']);
      assert.ok(st.instant[0].target.endsWith('/my-s…'), st.instant[0].target);
      assert.deepEqual(st.instant[0].subscribe, { server: `${hook.url}/ntfy`, topic: 'my-secret-topic' });
      assert.ok(st.instant.slice(1).every((t) => !('subscribe' in t)), 'only ntfy targets have a topic to subscribe to');
      assert.ok(!JSON.stringify(st).includes('ABC') && !JSON.stringify(st).includes('tk_secret'));
      for (const other of [await box.triage('admin.stats'), await box.read('admin.stats')]) {
        assert.equal(other.status, 200);
        assert.equal(other.json.notify.instant[0].target, st.instant[0].target);
        assert.ok(!JSON.stringify(other.json.notify).includes('my-secret-topic'));
      }
      assert.equal(st.daily.length, 0);
      assert.equal(st.last.event, 'entry');
      assert.equal(st.last.results.length, 5);
      assert.ok(st.last.results.every((x) => x.ok && x.when === 'instant'));
    });
  });

  test('own ntfy server: the owner gets its server and topic without the password; sending still uses it', async () => {
    await withBox((u) => ({ notify: [{ url: u.replace('http://', 'HTTP://me:pw-secret-9@') + '/root/Team-Topic/?x=1', format: 'ntfy' }] }), async (box, hook) => {
      const st = (await box.admin('admin.stats')).json.notify;
      assert.deepEqual(st.instant[0].subscribe, { server: `${hook.url}/root`, topic: 'Team-Topic' });
      assert.doesNotMatch(JSON.stringify(st), /pw-secret-9/);
      const r = await box.admin('admin.notify_test', { body: {} });
      assert.equal(r.json.results[0].ok, true, JSON.stringify(r.json));
      const [q] = await hook.waitFor(1);
      assert.equal(q.url, '/root/?x=1');
      assert.equal(q.json.topic, 'Team-Topic');
      assert.equal(q.headers.authorization, 'Basic ' + Buffer.from('me:pw-secret-9').toString('base64'));
    });
  });

  test('no ping for bots, blocked authors, owner tasks or failed adds', async () => {
    await withBox((u) => ({ notify: `${u}/json` }), async (box, hook) => {
      const ip = nextIp();
      const first = await box.add({ title: 'A real visitor idea' }, ip);
      await hook.waitFor(1);
      assert.equal((await box.add({ title: 'Bot idea here', hp: 'filled' }, nextIp())).json.entry.id, 0);
      assert.equal((await box.add({ title: 'Too fast idea', elapsed_ms: 10 }, nextIp())).json.entry.id, 0);
      assert.equal((await box.add({ title: 'ab' }, nextIp())).status, 400);
      assert.equal((await box.admin('admin.create', { body: { type: 'idea', title: 'Owner task', public: false } })).status, 200);
      assert.equal((await box.admin('admin.block', { body: { id: first.json.entry.id } })).status, 200);
      const blocked = await box.add({ title: 'Blocked author idea' }, ip);
      assert.equal(blocked.status, 200, 'a blocked author gets a normal answer');
      await sleep(300);
      assert.equal(hook.requests.length, 1, hook.requests.map((q) => q.json?.entries?.[0]?.title).join(', '));
    });
  });

  test('pings pause after limits.notify_per_hour, and the last one says so', async () => {
    await withBox((u) => ({ notify: [`${u}/json`], limits: { notify_per_hour: 2 } }), async (box, hook) => {
      for (const t of ['First idea of three', 'Second idea of three', 'Third idea of three']) {
        assert.equal((await box.add({ title: t }, nextIp())).status, 200);
      }
      await hook.waitFor(2);
      await sleep(300);
      assert.equal(hook.requests.length, 2);
      assert.doesNotMatch(hook.requests[0].json.message, /last ping this hour/);
      assert.match(hook.requests[1].json.message, /last ping this hour/);
    });
  });

  test('an entry hidden by reports pings with a link to Reported; published entries link to the site', async () => {
    await withBox((u) => ({ notify: [{ url: `${u}/chat`, format: 'google_chat' }, `${u}/json`], moderation: 'publish', report_hide_at: 2 }), async (box, hook) => {
      const r = await box.add({ title: 'Ping <users/all> please' }, nextIp());
      const [chat, json] = await hook.waitFor(2);
      assert.ok(chat.json.text.includes('Ping ‹users/all› please'), chat.json.text);
      assert.deepEqual(Object.keys(chat.json), ['text']);
      assert.match(json.json.message, /already on your site/);
      assert.equal(json.json.entries[0].url, `http://localhost/#arghbox-${r.json.entry.id}`);
      assert.match(json.json.link, /#published$/);
      for (let i = 0; i < 2; i++) {
        const ip = nextIp();
        const pass = await box.session(ip);
        const rep = await box.call('report', { body: { pass, voter: newVoter(), id: r.json.entry.id, reason: 'spam' }, ip });
        assert.equal(rep.status, 200);
      }
      const reqs = await hook.waitFor(4);
      const hidden = reqs.slice(2).find((q) => q.url === '/json');
      assert.equal(hidden.json.event, 'hidden');
      assert.equal(hidden.json.title, 'Entry hidden after 2 reports on Test Box');
      assert.match(hidden.json.link, /#reported$/);
      assert.equal(hidden.json.entries[0].state, 'pending', 'the entry as it is now: hidden');
      assert.equal(hidden.json.entries[0].url, null);
    });
  });

  test('failures are recorded and logged with masked targets, and never change the visitor\'s answer', async () => {
    await withBox((u) => ({ notify: [`${u}/fail-secret-path`, 'http://127.0.0.1:9/unreachable-secret', `${u}/json`] }), async (box, hook) => {
      const r = await box.add({ title: 'Still saved fine' }, nextIp());
      assert.equal(r.status, 200);
      await hook.waitFor(2);
      const st = (await box.admin('admin.stats')).json.notify;
      const [fail, down, ok] = st.last.results;
      assert.equal(fail.ok, false);
      assert.match(fail.error, /HTTP 500: nope/);
      assert.equal(down.ok, false);
      assert.match(down.error, /Could not reach the service/);
      assert.equal(ok.ok, true);
      const log = fs.readFileSync(path.join(box.dataDir, 'error.log'), 'utf8');
      assert.match(log, /notify: json 127\.0\.0\.1:\d+\/… failed: The service answered HTTP 500/);
      assert.doesNotMatch(log, /secret/);
    });
  });

  test('works without curl (stream fallback)', async () => {
    await withBox((u) => ({ notify: [{ url: `${u}/json`, token: 'tk_stream' }] }), async (box, hook) => {
      await box.add({ title: 'Sent over streams' }, nextIp());
      const [q] = await hook.waitFor(1);
      assert.equal(q.json.entries[0].title, 'Sent over streams');
      assert.equal(q.headers.authorization, 'Bearer tk_stream');
      assert.equal((await box.admin('admin.stats')).json.notify.last.results[0].ok, true);
    }, { env: { ARGHBOX_NO_CURL: '1' } });
  });
});

describe('admin.notify_test', () => {
  test('owner only: sends to instant and daily targets and reports each result', async () => {
    await withBox((u) => ({ notify: [`${u}/now`], notify_daily: [`${u}/daily`, `${u}/fail`] }), async (box, hook) => {
      assert.equal((await box.triage('admin.notify_test', { body: {} })).status, 403);
      assert.equal((await box.read('admin.notify_test', { body: {} })).status, 403);
      assert.equal((await box.call('admin.notify_test', { body: {} })).status, 401);
      const r = await box.admin('admin.notify_test', { body: {} });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json.results.map((x) => [x.when, x.format, x.ok]), [['instant', 'json', true], ['daily', 'json', true], ['daily', 'json', false]]);
      assert.ok(r.json.results.every((x) => typeof x.target === 'string' && typeof x.error === 'string'));
      const reqs = await hook.waitFor(3);
      assert.ok(reqs.every((q) => q.json.event === 'test' && q.json.title === 'Test from ArghBox on Test Box'));
      assert.equal((await box.admin('admin.stats')).json.notify.last.event, 'test');
    });
  });

  test('nothing configured: an empty result list', async () => {
    const box = await startArghBox();
    try {
      const r = await box.admin('admin.notify_test', { body: {} });
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.results, []);
      const st = (await box.admin('admin.stats')).json.notify;
      assert.deepEqual([st.instant, st.daily, st.last, st.daily_at, st.per_hour], [[], [], null, '08:00 UTC', 12]);
    } finally {
      await box.stop();
    }
  });

  test('at most 10 tests an hour', async () => {
    const box = await startArghBox();
    try {
      for (let i = 0; i < 10; i++) assert.equal((await box.admin('admin.notify_test', { body: {} })).status, 200);
      assert.equal((await box.admin('admin.notify_test', { body: {} })).status, 429);
    } finally {
      await box.stop();
    }
  });
});

describe('daily summary', () => {
  const state = (box) => {
    const [row] = dbRows(box, "SELECT value FROM meta WHERE key = 'notify_daily'");
    return row ? JSON.parse(row.value) : null;
  };
  const setState = (box, v) => dbExec(box, "UPDATE meta SET value = ? WHERE key = 'notify_daily'", [JSON.stringify(v)]);
  const midnight = () => { const d = new Date(); return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000); };

  test('starts counting on the first request, then sends once per day, only when something is new', async () => {
    await withBox((u) => ({ notify_daily: [`${u}/daily`], notify_daily_hour: 0, types: ['idea', 'bug', { id: 'region', label: 'Region' }] }), async (box, hook) => {
      await box.list();
      const s0 = state(box);
      assert.ok(s0, 'the first request stores the state');
      assert.equal(s0.slot, midnight(), 'the slot is today 00:00 UTC');
      assert.equal(hook.requests.length, 0, 'no summary of the whole history on the first run');

      for (const [type, title] of [['idea', 'Idea number one'], ['bug', 'A bug to fix'], ['idea', 'Idea number two'], ['region', 'Add Patagonia']]) {
        assert.equal((await box.add({ type, title }, nextIp())).status, 200);
      }
      await box.list();
      await sleep(200);
      assert.equal(hook.requests.length, 0, 'this slot was already handled');

      // The summary covers whole seconds before "now", so let the last add's second pass.
      await sleep(1100);
      const now = Math.floor(Date.now() / 1000);
      setState(box, { slot: s0.slot - 86400, since: now - 3600 });
      await box.call('health');
      const [q] = await hook.waitFor(1);
      assert.equal(q.json.event, 'digest');
      assert.equal(q.json.title, 'Test Box: 4 new entries');
      assert.match(q.json.message, /^New since \w{3} \d\d:\d\d UTC: 2 ideas, 1 bug, 1 region\.\nIdea: Idea number one\nBug: A bug to fix\nIdea: Idea number two\nRegion: Add Patagonia\n/);
      assert.match(q.json.message, /Waiting for you: 4 pending\./);
      assert.deepEqual({ ...q.json.counts, by_type: undefined }, { new: 4, by_type: undefined, reported_new: 0, pending: 4, flagged: 0, reported: 0 });
      assert.deepEqual(q.json.counts.by_type, { idea: 2, bug: 1, region: 1 });
      assert.equal(q.json.entries.length, 4);
      assert.match(q.json.link, /\/admin\/#pending$/);
      assert.equal(state(box).slot, s0.slot);

      await box.list();
      await sleep(200);
      assert.equal(hook.requests.length, 1, 'once per slot');

      // A new slot with nothing new since the last summary: silent, but the slot is used up.
      setState(box, { slot: s0.slot - 86400, since: Math.floor(Date.now() / 1000) + 5 });
      await box.list();
      await sleep(200);
      assert.equal(hook.requests.length, 1);
      assert.equal(state(box).slot, s0.slot);
    });
  });

  test('a long day lists ten entries and says how many more', async () => {
    await withBox((u) => ({ notify_daily: [`${u}/daily`], notify_daily_hour: 0, limits: { entries_per_hour: 100 } }), async (box, hook) => {
      await box.list();
      const s0 = state(box);
      for (let i = 1; i <= 12; i++) assert.equal((await box.add({ title: `Busy day idea ${i}` }, nextIp())).status, 200);
      await sleep(1100);
      setState(box, { slot: s0.slot - 86400, since: Math.floor(Date.now() / 1000) - 3600 });
      await box.list();
      const [q] = await hook.waitFor(1);
      assert.equal(q.json.entries.length, 10);
      assert.match(q.json.message, /…and 2 more\./);
      assert.match(q.json.message, /New since .*: 12 ideas\./);
    });
  });
});

describe('email through PHP mail()', () => {
  test('instant email: UTF-8 subject, From, quoted-printable body with the admin link', async () => {
    const mail = await startMailCatcher();
    const box = await startArghBox({
      ini: mail.ini,
      config: { notify: ['mailto:owner@example.com'], notify_from: 'Box Bot <box@example.com>' },
    });
    try {
      const r = await box.add({ title: 'Zażółć gęślą jaźń', body: 'Ünïcödé body' }, nextIp());
      assert.equal(r.status, 200);
      const [m] = await mail.waitFor(1);
      const { headers, body } = parseMail(m.raw);
      assert.equal(decodeWords(headers.subject), 'New idea on Test Box');
      assert.equal(headers.from, 'Box Bot <box@example.com>');
      assert.match(headers['content-type'], /text\/plain; charset=UTF-8/);
      assert.equal(headers['content-transfer-encoding'], 'quoted-printable');
      assert.equal(headers['auto-submitted'], 'auto-generated');
      const text = decodeQp(body);
      assert.match(text, /Zażółć gęślą jaźń/);
      assert.match(text, /Ünïcödé body/);
      assert.match(text, /Review it: http:\/\/localhost\/admin\/#pending/);
      if (m.rcpt.length) assert.match(m.rcpt.join(), /owner@example\.com/);
      const st = (await box.admin('admin.stats')).json.notify;
      assert.equal(st.instant[0].format, 'email');
      assert.equal(st.instant[0].target, 'o…@example.com');
      assert.equal(st.last.results[0].ok, true);
    } finally {
      await box.stop();
      await mail.stop();
    }
  });
});

describe('config checks', () => {
  test('services are recognised from the URL; bad items are dropped and the health check says why', async () => {
    const box = await startArghBox({
      config: {
        notify: ['ftp://example.com/x', 'not a url', { url: 'https://ntfy.sh/a', format: 'fax' }, 'https://ntfy.sh/good-topic', { url: 'https://example.com/hook', token: 'bad token' }],
        notify_daily: [
          'https://discord.com/api/webhooks/1/secret', 'https://hooks.slack.com/services/T/B/secret', 'https://api.telegram.org/botSECRET/sendMessage?chat_id=1',
          'https://chat.googleapis.com/v1/spaces/x/messages?key=secret', 'mailto:me@example.com', 'https://ntfy.example.org/team',
        ],
        notify_daily_hour: 99,
        notify_timezone: 'Mars/Olympus_Mons',
        notify_from: 'not an address',
      },
    });
    try {
      const st = (await box.admin('admin.stats')).json.notify;
      assert.deepEqual(st.instant, [{ target: 'ntfy.sh/good…', format: 'ntfy', subscribe: { server: 'https://ntfy.sh', topic: 'good-topic' } }]);
      assert.deepEqual(st.daily.map((t) => t.format), ['discord', 'slack', 'telegram', 'google_chat', 'email']);
      assert.deepEqual(st.daily.map((t) => t.target), ['discord.com/…', 'hooks.slack.com/…', 'api.telegram.org/…', 'chat.googleapis.com/…', 'm…@example.com']);
      assert.doesNotMatch(JSON.stringify(st), /secret|SECRET/);
      assert.equal(st.daily_at, '08:00 UTC');
      const h = (await box.admin('health')).json;
      const w = h.warnings.join('\n');
      assert.match(w, /notify: 4 items were ignored/);
      assert.match(w, /notify_daily: 1 item was ignored/);
      assert.match(w, /notify_timezone "Mars\/Olympus_Mons"/);
      assert.match(w, /notify_from is not a valid email address/);
      const pub = (await box.call('health')).json;
      assert.equal(pub.warnings, undefined, 'visitors never see the notify setup');
    } finally {
      await box.stop();
    }
  });

  test('one URL as a plain string works, and a time zone moves the daily hour', async () => {
    const box = await startArghBox({ config: { notify: 'https://ntfy.sh/solo-topic', notify_daily: 'https://ntfy.sh/solo-topic', notify_daily_hour: 7, notify_timezone: 'Asia/Kolkata' } });
    try {
      const st = (await box.admin('admin.stats')).json.notify;
      assert.equal(st.instant.length, 1);
      assert.equal(st.daily_at, '07:00 Asia/Kolkata');
      const [row] = dbRows(box, "SELECT value FROM meta WHERE key = 'notify_daily'");
      const slot = JSON.parse(row.value).slot;
      // 07:00 in Kolkata (UTC+5:30) is 01:30 UTC.
      assert.equal(new Date(slot * 1000).toISOString().slice(11, 16), '01:30');
      assert.ok(slot <= Date.now() / 1000 && slot > Date.now() / 1000 - 86400);
    } finally {
      await box.stop();
    }
  });
});
