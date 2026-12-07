// tools/next-version.mjs: the Release workflow's "minor / patch / major" dropdown.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bumpKind, bumpVersion, lastRelease } from '../../tools/next-version.mjs'
import { compareVersions } from '../../tools/set-version.mjs'

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'next-version.mjs')

test('the dropdown text counts by its first word', () => {
  assert.equal(bumpKind('minor (new features)'), 'minor')
  assert.equal(bumpKind('patch (fixes only)'), 'patch')
  assert.equal(bumpKind('major (breaking changes)'), 'major')
  assert.equal(bumpKind(' Minor '), 'minor')
  assert.throws(() => bumpKind(''), /not major, minor or patch/)
  assert.throws(() => bumpKind('v0.3.0'), /not major, minor or patch/)
})

test('one part goes up and the parts after it start again at 0', () => {
  assert.equal(bumpVersion('0.2.0', 'minor'), '0.4.0')
  assert.equal(bumpVersion('0.2.0', 'patch'), '0.2.1')
  assert.equal(bumpVersion('0.2.7', 'minor'), '0.4.0')
  assert.equal(bumpVersion('0.9.3', 'major'), '1.0.0')
  assert.equal(bumpVersion('1.9.9', 'patch'), '1.9.10')
  assert.throws(() => bumpVersion('0.3.0-rc.1', 'patch'), /not a released version/)
})

test('the last release is the highest stable tag or package.json, pre-releases and junk skipped', () => {
  assert.equal(lastRelease(['v0.1.1', 'v0.1.2', 'v0.2.0', ''], '0.2.0'), '0.2.0')
  assert.equal(lastRelease(['v0.1.10', 'v0.1.9'], '0.1.0'), '0.1.10', 'compared as numbers, not text')
  assert.equal(lastRelease(['v0.2.0', 'v0.3.0-rc.1', 'vnext', 'v1.0'], '0.2.0'), '0.2.0')
  assert.equal(lastRelease(['v0.2.0'], '0.2.1'), '0.2.1', 'package.json ahead of the tags (a tag deleted) still wins')
  assert.equal(lastRelease([], '0.0.0'), '0.0.0')
  assert.equal(lastRelease([], undefined), '0.0.0')
})

test('the command prints the last and the next version, newer than the last', () => {
  const r = spawnSync(process.execPath, [SCRIPT, 'minor (new features)'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const [last, next] = r.stdout.trim().split(' ')
  assert.match(last, /^\d+\.\d+\.\d+$/)
  assert.ok(compareVersions(next, last) > 0)
  assert.equal(next, bumpVersion(last, 'minor'))
  const bad = spawnSync(process.execPath, [SCRIPT, 'huge'], { encoding: 'utf8' })
  assert.equal(bad.status, 2)
  assert.match(bad.stderr, /Usage/)
})
