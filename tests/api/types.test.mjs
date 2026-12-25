// The site's own entry types: config.php "types" (docs/SPEC.md section 3, "Entry types"), on every endpoint that takes or lists a type.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { ARGHBOX_DIR, nextIp, startArghBox } from '../helpers/server.mjs';
import { phpArgs, phpPath } from '../helpers/php.mjs';

const BUILTIN = [{ id: 'idea' }, { id: 'bug' }, { id: 'question' }];
const REGION = { id: 'region', label: 'Region', title: 'Suggest a region', placeholder: 'Which region?', details: 'Where is it?', submit: 'Suggest it' };
const FLAG = { id: 'flag', label: { en: 'Flag', pl: 'Flaga' } };

describe('default types', () => {
  let box;
  before(async () => { box = await startArghBox(); });
  after(async () => { await box.stop(); });

  test('list, admin.me and admin.queue name the three built-ins', async () => {
    assert.deepEqual((await box.list()).json.types, BUILTIN);
    const labels = [{ id: 'idea', label: 'Idea' }, { id: 'bug', label: 'Bug' }, { id: 'question', label: 'Question' }];
    assert.deepEqual((await box.admin('admin.me')).json.types, labels);
    assert.deepEqual((await box.admin('admin.queue')).json.types, labels);
  });

  test('an unknown type is refused with the list of types', async () => {
    const r = await box.add({ type: 'region' }, nextIp());
    assert.equal(r.status, 400);
    assert.equal(r.json.field, 'type');
    assert.equal(r.json.message, 'The type must be idea, bug or question.');
  });
});

describe('custom types', () => {
  let box;
  before(async () => { box = await startArghBox({ config: { moderation: 'publish', types: ['idea', 'bug', REGION, FLAG] } }); });
  after(async () => { await box.stop(); });

  test('list sends the types in order, with the owner\'s texts; a custom title defaults to its label', async () => {
    assert.deepEqual((await box.list()).json.types, [{ id: 'idea' }, { id: 'bug' }, REGION, { ...FLAG, title: FLAG.label }]);
    assert.deepEqual((await box.admin('admin.me')).json.types.map((t) => t.label), ['Idea', 'Bug', 'Region', 'Flag']);
  });

  test('visitors add a custom type; a built-in left out of the list is refused', async () => {
    const r = await box.add({ type: 'region', title: 'Add the Faroe Islands' }, nextIp());
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.entry.type, 'region');
    const listed = (await box.list()).json.entries.find((e) => e.id === r.json.entry.id);
    assert.equal(listed.type, 'region');
    const q = await box.add({ type: 'question', title: 'How do I zoom?' }, nextIp());
    assert.equal(q.status, 400);
    assert.equal(q.json.message, 'The type must be idea, bug, region or flag.');
  });

  test('the owner creates, retypes and filters by custom types', async () => {
    const c = await box.admin('admin.create', { body: { type: 'flag', title: 'Nepal flag shape is wrong' } });
    assert.equal(c.status, 200, c.text);
    assert.equal(c.json.entry.type, 'flag');
    const u = await box.admin('admin.update', { body: { id: c.json.entry.id, type: 'region' } });
    assert.equal(u.status, 200, u.text);
    assert.equal((await box.admin('admin.update', { body: { id: c.json.entry.id, type: 'question' } })).status, 400);
    const f = await box.admin('admin.entries', { query: { type: 'region', state: 'private' } });
    assert.deepEqual(f.json.entries.map((e) => e.id), [c.json.entry.id]);
    // a type that is no longer configured can still be filtered by (old entries keep it); junk cannot
    assert.equal((await box.admin('admin.entries', { query: { type: 'question' } })).status, 200);
    assert.equal((await box.admin('admin.entries', { query: { type: 'Bad Type!' } })).status, 400);
  });

  test('triage may correct a pending entry to a custom type, never to an unlisted one', async () => {
    await box.stop();
    box = await startArghBox({ config: { types: ['idea', 'bug', REGION] } });
    const a = (await box.add({ type: 'idea', title: 'Please add Greenland' }, nextIp())).json.entry.id;
    const b = (await box.add({ type: 'idea', title: 'Please add Iceland' }, nextIp())).json.entry.id;
    const queue = (await box.admin('admin.queue')).json;
    const fp = (id) => queue.pending.find((e) => e.id === id).fingerprint;
    const r = await box.admin('admin.apply', { body: { run: { reviewer: 'Test', digest: '- two' }, decisions: [
      { id: a, fingerprint: fp(a), action: 'publish', confidence: 95, reason: 'A region request.', type: 'region' },
      { id: b, fingerprint: fp(b), action: 'publish', confidence: 95, reason: 'A region request.', type: 'question' },
    ] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.applied.map((x) => x.id), [a]);
    assert.equal(r.json.skipped[0].id, b);
    assert.equal((await box.admin('admin.entry', { query: { id: String(a) } })).json.entry.type, 'region');
  });

  test('the MCP tools offer the configured types', async () => {
    const r = await box.mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    const tool = (n) => r.json.result.tools.find((t) => t.name === n);
    assert.deepEqual(tool('arghbox_create_task').inputSchema.properties.type.enum, ['idea', 'bug', 'region']);
    assert.deepEqual(tool('arghbox_list_entries').inputSchema.properties.type.enum, ['idea', 'bug', 'region']);
  });
});

describe('config: types are cleaned', () => {
  const script = 'define("ARGHBOX_BOOT", true); foreach (["version","http","entries","config"] as $p) require $argv[1] . "/lib/" . $p . ".php"; echo json_encode(ab_config_load()["types"]);';
  const run = async (types) => {
    const box = await startArghBox({ config: { types }, turnstile: false });
    try {
      const r = spawnSync(phpPath(), phpArgs(['-r', script, ARGHBOX_DIR]), { encoding: 'utf8', env: { ...process.env, ARGHBOX_CONFIG: box.configPath }, windowsHide: true });
      assert.equal(r.status, 0, r.stderr + r.stdout);
      return JSON.parse(r.stdout);
    } finally {
      await box.stop();
    }
  };

  test('nothing usable means the built-ins', async () => {
    assert.deepEqual(await run([]), BUILTIN);
    assert.deepEqual(await run('idea'), BUILTIN);
    assert.deepEqual(await run([{ id: 'region' }, 'x', 'Not An Id', 42, null]), BUILTIN); // no label, too short, bad id
  });

  test('order is kept, repeats and bad items are dropped, ids are lowercased, at most 8', async () => {
    assert.deepEqual(await run(['question', 'IDEA', 'question', { id: 'bug', label: 'Problem' }]), [{ id: 'question' }, { id: 'idea' }, { id: 'bug', label: 'Problem' }]);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, label: `T${i}` }));
    assert.equal((await run(many)).length, 8);
  });

  test('texts: invisible characters and extra spaces go, lengths are capped, language maps keep good codes only', async () => {
    const [t] = await run([{ id: 'region', label: '  Re​gion \n x ', title: 'y'.repeat(200), submit: '', placeholder: ['not', 'a', 'map'],
      details: { EN: 'Where?', 'pt-BR': 'Onde?', 'bad code': 'x', de: '' } }]);
    assert.equal(t.label, 'Region x');
    assert.equal(t.title.length, 80);
    assert.equal('submit' in t, false);
    assert.equal('placeholder' in t, false);
    assert.deepEqual(t.details, { en: 'Where?', 'pt-br': 'Onde?' });
  });

  test('texts: a line break or a tab keeps the words apart', async () => {
    const [t] = await run([{ id: 'region', label: 'New\nregion', details: { en: 'Where?\tA link helps.' } }]);
    assert.equal(t.label, 'New region');
    assert.deepEqual(t.details, { en: 'Where? A link helps.' });
  });
});
