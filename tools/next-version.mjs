// The next version for the Release workflow: the last stable release (the highest of the git tags vX.Y.Z and
// package.json) with one part raised. Pre-release tags are skipped.
// Usage: node tools/next-version.mjs <major|minor|patch>     prints e.g. "0.2.0 0.3.0" (last, next)
// The workflow's dropdown passes "minor (new features)" and friends: only the first word counts.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compareVersions } from './set-version.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STABLE = /^v?(\d+)\.(\d+)\.(\d+)$/

/** "minor (new features)" -> "minor". Throws for anything else. */
export function bumpKind(input) {
  const kind = String(input || '').trim().split(/\s+/)[0].toLowerCase()
  if (!['major', 'minor', 'patch'].includes(kind)) throw new Error(`"${input}" is not major, minor or patch`)
  return kind
}

/** 0.2.0 + minor -> 0.3.0 */
export function bumpVersion(version, kind) {
  const m = STABLE.exec(version)
  if (!m) throw new Error(`"${version}" is not a released version like 1.2.3`)
  const [maj, min, pat] = m.slice(1).map(Number)
  if (kind === 'major') return `${maj + 1}.0.0`
  if (kind === 'minor') return `${maj}.${min + 1}.0`
  return `${maj}.${min}.${pat + 1}`
}

/** The highest stable version among the tags and package.json's version. */
export function lastRelease(tags, pkgVersion) {
  const all = [...tags, pkgVersion].map((t) => String(t || '').trim()).filter((t) => STABLE.test(t)).map((t) => t.replace(/^v/, ''))
  if (!all.length) return '0.0.0'
  return all.sort(compareVersions).pop()
}

function main(argv) {
  let kind
  try {
    kind = bumpKind(argv[2])
  } catch (e) {
    console.error(`next-version: ${e.message}. Usage: node tools/next-version.mjs <major|minor|patch>`)
    return 2
  }
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { cwd: REPO, encoding: 'utf8' }).split(/\r?\n/)
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).version
  const last = lastRelease(tags, pkg)
  console.log(`${last} ${bumpVersion(last, kind)}`)
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv)
