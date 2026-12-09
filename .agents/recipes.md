# Recipes

Each recipe uses this config. Copy the parts you need.

```js file=app/repostack.config.js
import { z, collection, defineConfig } from './repostack.js'

const login = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'must be a GitHub username')

export default defineConfig({
  collections: {
    points: collection(
      z.object({
        to: login,
        amount: z.number().int().min(1).max(100),
        reason: z.string().min(1).max(200),
      }),
    ),
    approvals: collection(z.object({ point: z.string() }), { create: 'maintain', update: 'maintain', delete: 'maintain' }),
    summaries: collection(z.object({ week: z.string(), totals: z.record(z.string(), z.number()) })),
  },
})
```

A point goes to a teammate by GitHub login (`to`); there is no players
collection, because users are GitHub accounts (see
[data.md](data.md), "Users are GitHub logins").

## Leaderboard

There are no queries, so read the points and add up in the browser.
Group by the lowercased login: `Dana` and `dana` are one account.

```js file=app/leaderboard.js
export const leaderboard = (points) => {
  const totals = new Map()
  for (const point of points) {
    const login = point.to.toLowerCase()
    totals.set(login, (totals.get(login) ?? 0) + point.amount)
  }
  return [...totals]
    .map(([login, total]) => ({ login, total }))
    .sort((left, right) => right.total - left.total || left.login.localeCompare(right.login))
}
```

Call it with `leaderboard(await db.points.list())`, or with only the
approved points (below). It takes rows, not
`db`, so you can check it in Node with sample rows (see
[html.md](html.md), "Check your work"). Reading every point is fine up
to a few thousand rows. Past that, have a job write totals to a collection and
read that instead (see the weekly summary below).

## Form with instant add

Show the row at once, marked as saving, and take it out again if the
write fails. When the write succeeds, `db.subscribe` redraws the list
from `list()` and the real row replaces the placeholder.

```js file=app/add-point.js
export const addPoint = async (db, list, input) => {
  const placeholder = list.ownerDocument.createElement('li')
  placeholder.textContent = `${input.to} +${input.amount} for ${input.reason} (saving…)`
  placeholder.setAttribute('aria-busy', 'true')
  list.prepend(placeholder)
  try {
    return await db.points.create(input)
  } catch (error) {
    placeholder.remove()
    throw error
  }
}
```

The caller catches the error and shows it (see [html.md](html.md)). A
`ValidationError` here means the input broke the schema; nothing was
saved.

## Approval by a role

A point counts once a lead approves it. GitHub has a role for this:
make the leads a team with the Maintain role on the repo
([runbooks/share.md](runbooks/share.md)). In the config above, only
maintainers and admins may create, change or delete `approvals` rows
([data.md](data.md), "Who can change a row"). Each approval is its own
row; a field like `approvedBy` on the point would prove nothing, since
anyone with write can type any login into it.

Count only approvals by someone other than the point's creator:

```js file=app/approvals.js
export const approvedIds = (points, approvals) => {
  const byId = new Map(points.map((point) => [point.id, point]))
  const ids = new Set()
  for (const approval of approvals) {
    const point = byId.get(approval.point)
    if (point === undefined) continue
    if (approval.createdBy.toLowerCase() === point.createdBy.toLowerCase()) continue
    ids.add(point.id)
  }
  return ids
}

export const approve = (db, pointId) => db.approvals.create({ point: pointId })

export const canApprove = (db) => db.approvals.can('create')
```

```js file=app/approved-leaderboard.js
import { approvedIds } from './approvals.js'
import { leaderboard } from './leaderboard.js'

export const approvedLeaderboard = async (db) => {
  const points = await db.points.list()
  const approved = approvedIds(points, await db.approvals.list())
  return leaderboard(points.filter((point) => approved.has(point.id)))
}
```

Show the approve button only when `await canApprove(db)` is `true`. A
writer who calls `approve` anyway gets `PermissionError` and nothing is
saved. Tell the person plainly what the rule does not stop:

- GitHub cannot block a push per row, so the rule holds seconds after
  the push, not before it. A writer can push an approval with git; the
  validate workflow reverts it and opens an issue naming them. Until
  then the approval is on the `data` branch, and a page or a job that
  reads in those seconds counts it.
- Maintain exists only in an organization repo. On a personal repo only
  the owner can approve, and the owner's own points can never be
  approved. Say so, or move the repo to an organization.
- A lead never approves their own point. With two leads, a point by one
  lead needs the other.
- The validate workflow reads the rule from `app/repostack.config.js` on
  `main`. Anyone with write can remove it there first. A ruleset that
  lets only the leads' team push to `main` and `gh-pages` stops that
  ([runbooks/share.md](runbooks/share.md)).
- The validate workflow lives on the `data` branch, and GitHub runs the
  copy in the pushed commit. Someone who pushes with git and a token
  with the `workflow` scope can change the check in the same push as a
  forged approval. Tokens made from the app's token links cannot (they
  have no workflow permission), and `git log data -- .github/workflows`
  shows who changed it.

If approval must be impossible to fake, RepoStack v1 cannot do it: keep
approvals in a separate app whose repo only the leads can write, or use
a hosted database (see [limits.md](limits.md)).

## Weekly summary job

A cron function adds up last week's approved points into one
`summaries` row. The page then reads one small row instead of every
point.

```js file=functions/weekly-summary.js
import { defineFunction } from '../app/repostack.js'
import { approvedIds } from '../app/approvals.js'

const DAY = 24 * 60 * 60 * 1000

const startOfWeek = (time) => {
  const day = new Date(time)
  day.setUTCHours(0, 0, 0, 0)
  return day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY
}

export default defineFunction({
  on: { cron: '0 6 * * 1' },
  run: async ({ db }) => {
    const end = startOfWeek(Date.now())
    const start = end - 7 * DAY
    const week = new Date(start).toISOString().slice(0, 10)
    if ((await db.summaries.list()).some((summary) => summary.week === week)) return
    const points = await db.points.list()
    const approved = approvedIds(points, await db.approvals.list())
    const totals = {}
    for (const point of points) {
      const time = Date.parse(point.createdAt)
      if (!approved.has(point.id) || time < start || time >= end) continue
      const login = point.to.toLowerCase()
      totals[login] = (totals[login] ?? 0) + point.amount
    }
    await db.summaries.create({ week, totals })
  },
})
```

- It summarizes the full ISO week before the run's week: Monday 00:00
  UTC up to, not including, the next Monday 00:00 UTC. `week` is that
  first Monday: `2026-11-23` for a run on `2026-11-30` or `2026-12-01`.
- It runs Mondays at 06:00 UTC, or later: GitHub can delay scheduled
  runs. A late run, or a manual
  `gh workflow run repostack-fn-weekly-summary.yml` on any day of the
  week, summarizes the same previous week, and does nothing if that
  week's row exists. Runs of one function never overlap, so two runs
  cannot both write it.
- It skips a week that already has a row because that week is over. A
  job that summarizes a period still going on (this Friday's orders)
  must update its row instead, or an early manual run freezes it with
  too few rows. `create` makes its own id, so find the row by a field:

  ```js
  const existing = (await db.summaries.list()).find((summary) => summary.week === week)
  if (existing) await db.summaries.update(existing.id, { totals })
  else await db.summaries.create({ week, totals })
  ```
- A run covers only the week before it. If GitHub skipped the Monday
  run, start it by hand before the next Monday, or that week gets no
  summary.
- Run `node repostack.mjs functions sync` after adding the file, then push
  (see [functions.md](functions.md)).
- To act on each new row instead of on a schedule, use
  `on: { change: 'points' }` and read `event.added`.
