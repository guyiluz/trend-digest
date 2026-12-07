#!/usr/bin/env node
// Print the reader's marks, topics and open research requests as JSON, for the morning digest.
//
//   node scripts/prefs.mjs [--branch data|dev-data]
//
// Reads the rows straight from git (fetching origin/data first). Writes nothing.

import { execFileSync } from 'node:child_process'
import { topicWeights } from '../app/topics.js'

const at = process.argv.indexOf('--branch')
const branch = at === -1 ? 'data' : process.argv[at + 1]
const git = (...list) => execFileSync('git', list, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 })

if (branch === 'data') git('fetch', '--quiet', 'origin', 'data:data')

const rows = (collection) => {
  const names = git('ls-tree', '--name-only', `${branch}:data/${collection}`).split('\n').filter((name) => name.endsWith('.json'))
  return names.map((name) => JSON.parse(git('show', `${branch}:data/${collection}/${name}`)))
}
const safe = (collection) => {
  try {
    return rows(collection)
  } catch {
    return []
  }
}

const marks = safe('marks')
const topics = safe('topics')
const requests = safe('requests')
const brief = ({ title, url, section, day, note }) => ({ title, url, section, day, ...(note ? { note } : {}) })

const markedDays = new Set(marks.map((mark) => mark.day))
const items = new Map(
  safe('days')
    .filter((day) => markedDays.has(day.date))
    .flatMap((day) => day.items.map((item) => [item.key, item])),
)
const weights = [...topicWeights(marks, items)].sort((a, b) => b[1] - a[1])
console.log(
  JSON.stringify(
    {
      liked: marks.filter((mark) => mark.liked).map(brief),
      later: marks.filter((mark) => mark.later && !mark.tried).map(brief),
      tried: marks.filter((mark) => mark.tried).map(brief),
      hidden: marks.filter((mark) => mark.hidden).map(brief),
      follow: topics.filter((topic) => topic.mode === 'follow').map((topic) => topic.name),
      mute: topics.filter((topic) => topic.mode === 'mute').map((topic) => topic.name),
      topicWeights: Object.fromEntries(weights),
      openRequests: requests.filter((request) => request.status === 'open').map(({ id, title, url, day }) => ({ id, title, url, day })),
    },
    null,
    2,
  ),
)
