// The language files (docs/translations.md): every arghbox/i18n/<code>.json is complete and safe, and the
// loader's LABELS and LANGS blocks say exactly what the files say.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { expectedKeys, placeholders, splitPlural } from '../../tools/translate.mjs'
import { en, arghboxDir } from './load.mjs'

const i18n = path.join(arghboxDir, 'i18n')
const codes = fs.readdirSync(i18n).filter((f) => f.endsWith('.json') && !f.startsWith('.')).map((f) => f.slice(0, -5))
const read = (code) => JSON.parse(fs.readFileSync(path.join(i18n, code + '.json'), 'utf8'))
// in these languages "one vote", "two votes" or "no votes" can be said without the number
const mayDropN = (code, key) => ['ar', 'he', 'sl'].includes(code) && ['zero', 'one', 'two'].includes(splitPlural(key)?.cat)

for (const code of codes) {
  test(`${code}.json: meta, keys, placeholders, no markup`, () => {
    const dict = read(code) // throws when the file is not JSON
    const english = en()
    assert.equal(dict._meta.lang, code)
    assert.ok(dict._meta.name, '_meta.name')
    assert.equal(dict._meta.version, english._meta.version)

    const expected = expectedKeys(english, code)
    assert.deepEqual(Object.keys(dict).filter((k) => k !== '_meta').sort(), expected.map((e) => e.key).sort())
    for (const { key, source } of expected) {
      const value = dict[key]
      assert.ok(typeof value === 'string' && value.trim(), `${key}: empty`)
      let want = placeholders(source)
      if (mayDropN(code, key) && !value.includes('{n}')) want = want.filter((p) => p !== '{n}')
      assert.deepEqual(placeholders(value), want, `${key}: placeholders`)
      assert.doesNotMatch(value, /[<>]/, `${key}: markup`)
    }
  })
}

test('LABELS and LANGS in arghbox.js are what the files say: en first, the rest sorted', () => {
  const js = fs.readFileSync(path.join(arghboxDir, 'arghbox.js'), 'utf8')
  const block = (name, variable) => {
    const m = new RegExp(`/\\* arghbox:${name}:start \\*/\\s*var ${variable} = (.*);\\s*/\\* arghbox:${name}:end \\*/`).exec(js)
    assert.ok(m, `the ${name} block`)
    return JSON.parse(m[1])
  }
  const sorted = ['en', ...codes.filter((c) => c !== 'en').sort()]
  const labels = block('labels', 'LABELS')
  assert.deepEqual(block('langs', 'LANGS'), sorted)
  assert.deepEqual(Object.keys(labels), sorted)
  for (const code of sorted) assert.equal(labels[code], read(code)['tab.label'], code)
})
