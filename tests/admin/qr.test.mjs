// The admin page's QR encoder (arghbox/admin/qr.js), used for the ntfy code on the Notifications card.
// tests/fixtures/qr-codes.json was read back with a real decoder (OpenCV 5) when it was written. A change that
// alters a code must be checked the same way before the fixtures are replaced.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { loadScript } from '../widget/load.mjs'

const qr = loadScript('admin/qr.js').ArghBoxQr
const fixtures = JSON.parse(fs.readFileSync(new URL('../fixtures/qr-codes.json', import.meta.url), 'utf8'))
// Array.from: the code comes from the vm realm, whose arrays strict deepEqual would not count as equal.
const hexRows = (q) => Array.from(q.modules, (r) => BigInt('0b' + r.join('')).toString(16).padStart(Math.ceil(q.size / 4), '0'))

test('qr: the codes match the fixtures a real decoder read (versions 1, 5 and 8, with version information)', () => {
  assert.deepEqual(fixtures.map((f) => f.version), [1, 5, 8])
  for (const f of fixtures) {
    const q = qr.encode(f.text)
    assert.equal(q.version, f.version, f.text)
    assert.equal(q.size, f.size)
    assert.deepEqual(hexRows(q), f.rows, f.text)
  }
})

test('qr: the smallest version that holds the bytes (UTF-8), and null past version 10', () => {
  const v = (s) => qr.encode(s)?.version ?? null
  assert.deepEqual([1, 14, 15, 26, 27, 42, 43, 62, 84, 106, 122, 152, 180, 213, 214].map((n) => v('x'.repeat(n))),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10, null])
  assert.equal(v('ż'.repeat(7)), 1, '14 bytes')
  assert.equal(v('ż'.repeat(8)), 2, '16 bytes')
})

test('qr: finders, timing, the dark module and both format copies (level M, the mask) for every version and mask', () => {
  const formatOk = (bits) => {
    let rem = bits >> 10
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
    return ((bits >> 10) << 10 | rem) === bits
  }
  for (const len of [5, 20, 40, 60, 80, 100, 120, 150, 170, 200]) {
    for (let mask = 0; mask < 8; mask++) {
      const q = qr.encode('a'.repeat(len), mask)
      const n = q.size, m = q.modules
      assert.equal(n, 17 + 4 * q.version)
      for (const [x0, y0] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
        for (let dy = 0; dy < 7; dy++) {
          for (let dx = 0; dx < 7; dx++) assert.equal(m[y0 + dy][x0 + dx], Math.max(Math.abs(dx - 3), Math.abs(dy - 3)) === 2 ? 0 : 1)
        }
      }
      for (let i = 8; i < n - 8; i++) {
        assert.equal(m[6][i], i % 2 ? 0 : 1)
        assert.equal(m[i][6], i % 2 ? 0 : 1)
      }
      assert.equal(m[n - 8][8], 1, 'dark module')
      let a = 0, b = 0
      for (let i = 0; i < 15; i++) {
        const [x1, y1] = i < 6 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8]
        const [x2, y2] = i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i]
        a |= m[y1][x1] << i
        b |= m[y2][x2] << i
      }
      assert.equal(a, b, 'the two format copies agree')
      const f = a ^ 0x5412
      assert.ok(formatOk(f), 'valid BCH code')
      assert.equal(f >> 13, 0, 'level M')
      assert.equal((f >> 10) & 7, mask)
    }
  }
})
