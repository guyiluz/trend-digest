#!/usr/bin/env node
// Publish digest pages as `days` and `editions` rows on the data branch.
//
//   node scripts/publish-day.mjs [--branch data|dev-data] [--push] [--close <requestId,...>] <page.html> ...
//
// It writes the rows in a temporary worktree, commits once, checks every row with
// `repostack validate`, and pushes only with --push and only when the check passes.
// Run it from the app folder.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { htmlToDay } from '../lib/html-to-day.mjs'

const args = process.argv.slice(2)
const take = (flag) => {
  const at = args.indexOf(flag)
  if (at === -1) return undefined
  const [value] = args.splice(at, 2).slice(1)
  return value
}
const push = args.includes('--push')
if (push) args.splice(args.indexOf('--push'), 1)
const branch = take('--branch') ?? 'data'
const close = (take('--close') ?? '').split(',').filter(Boolean)
const pages = args
if (pages.length === 0 && close.length === 0) {
  console.error('usage: node scripts/publish-day.mjs [--branch data|dev-data] [--push] [--close ids] <page.html> ...')
  process.exit(1)
}

const run = (command, list, options = {}) => execFileSync(command, list, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim()
const git = (...list) => run('git', list)

if (branch === 'data') {
  try {
    git('fetch', 'origin', 'data:data')
  } catch (error) {
    console.error(`could not fetch origin/data: ${error.stderr || error.message}`)
    process.exit(1)
  }
} else if (!git('branch', '--list', branch)) {
  git('branch', branch, 'data')
}

const login = run('gh', ['api', 'user', '--jq', '.login'])
const now = new Date().toISOString()
const tree = mkdtempSync(join(tmpdir(), 'trend-digest-'))
git('worktree', 'add', '--quiet', tree, branch)

const writeRow = (collection, id, fields) => {
  const dir = join(tree, 'data', collection)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${id}.json`)
  const old = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
  const row = { id, createdAt: old?.createdAt ?? now, createdBy: old?.createdBy ?? login, updatedAt: now, ...fields }
  writeFileSync(path, `${JSON.stringify(row, null, 2)}\n`)
}

let message = []
try {
  for (const page of pages) {
    const day = htmlToDay(readFileSync(page, 'utf8'))
    // A file named YYYY-MM-DD-HHMM.html is one edition of several that day.
    const stamp = page.match(/(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\.html$/)
    const id = stamp && stamp[1] === day.date ? `${day.date}-${stamp[2]}${stamp[3]}` : day.date
    if (stamp && stamp[1] === day.date) day.time = `${stamp[2]}:${stamp[3]}`
    writeRow('days', id, day)
    const briefs = day.items.filter((item) => item.section === 'brief').map((item) => item.title)
    const headline = (briefs.join('. ') || day.title).slice(0, 300)
    writeRow('editions', id, { date: day.date, ...(day.time ? { time: day.time } : {}), headline, count: day.items.filter((item) => item.section !== 'brief').length })
    message.push(id)
    console.log(`${id}: ${day.items.length} items`)
  }
  for (const id of close) {
    const path = join(tree, 'data', 'requests', `${id}.json`)
    if (!existsSync(path)) {
      console.error(`no request ${id}`)
      continue
    }
    const { id: _id, createdAt: _c, createdBy: _b, updatedAt: _u, ...fields } = JSON.parse(readFileSync(path, 'utf8'))
    writeRow('requests', id, { ...fields, status: 'done' })
    console.log(`request ${id}: done`)
  }
  run('git', ['-C', tree, 'add', '-A'])
  const changed = run('git', ['-C', tree, 'status', '--porcelain'])
  if (changed) {
    const subject = message.length ? `Digest ${message.join(', ')}` : 'Close research requests'
    run('git', ['-C', tree, 'commit', '--quiet', '-m', subject])
  } else {
    console.log('nothing changed')
  }
} finally {
  git('worktree', 'remove', '--force', tree)
}

try {
  console.log(run('node', ['repostack.mjs', 'validate', ...(branch === 'data' ? [] : ['--branch', branch])]))
} catch (error) {
  console.error(`validate failed, not pushed:\n${error.stdout}${error.stderr}`)
  process.exit(1)
}

if (push) {
  if (branch !== 'data') {
    console.error('--push only works with the data branch')
    process.exit(1)
  }
  git('push', '--quiet', 'origin', 'data')
  console.log('pushed data')
}
