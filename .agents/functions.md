# Functions (background jobs)

A function is a file `functions/<name>.js` that runs in GitHub Actions,
either after rows of a collection change or on a schedule. It gets the
same `db` as the app. It never runs inside a user's request: it starts
seconds to minutes later.

## Write one

```js file=functions/award-bonus.js
import { defineFunction } from '../app/repostack.js'

export default defineFunction({
  on: { change: 'points' },
  run: async ({ db, event }) => {
    for (const id of event.added) {
      const row = await db.points.get(id)
      if (row === null || row.amount < 10) continue
      await db.points.create({ to: row.to, amount: 1, reason: `Bonus for ${id}` })
    }
  },
})
```

- The default export must be `defineFunction({ on, run })`.
- The function's name is the file name without `.js`: letters, digits,
  `-` and `_`, starting with a letter or digit.
- `on` is `{ change: '<collection>' }` for a collection in
  `app/repostack.config.js`, or `{ cron: '<five fields>' }`.
- `run({ db, event })` may be `async`. If it throws, the Actions run
  fails and nothing retries it.

After adding, renaming or deleting a function, or changing its `on`, run
`node repostack.mjs functions sync` (see [deploy.md](deploy.md)). Without that
GitHub has no workflow for it and it never runs.

## Files in `functions/`

Every `.js` file directly in `functions/` is loaded as a function, and a
file whose default export is not a function definition makes every
function fail. Put helpers and tests elsewhere, for example `lib/`, and
import them with the full file name, extension included:

```js file=lib/dates.js
export const weekStart = (now) => {
  const day = new Date(now)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}
```

```js file=functions/weekly-report.js
import { defineFunction } from '../app/repostack.js'
import { weekStart } from '../lib/dates.js'

export default defineFunction({
  on: { cron: '0 8 * * 1' },
  run: async ({ db }) => {
    const rows = await db.points.list()
    console.log(`week of ${weekStart(Date.now())}: ${rows.length} rows`)
  },
})
```

Functions are plain JavaScript modules run by Node: no TypeScript, no
JSX, no build. `.ts` files in `functions/` are ignored. Import RepoStack from
`../app/repostack.js`; npm packages are not installed in Actions.

## Change triggers

`{ change: 'points' }` runs after each push to the `data` branch that
touches `data/points/`. Every app write is such a push.

`event` is `{ type: 'change', collection, added, changed, removed }`.
The last three are arrays of row ids: the net change across the whole
push. A row added and deleted in the same push is in none of them.

`db` reads the branch as it is when the function runs, which may be
later than the push. A row in `added` can already be gone, so check
`get` for `null`.

## Cron triggers

`{ cron: '0 8 * * 1' }` uses five-field cron in UTC: minute, hour, day
of month, month, day of week. The shortest interval GitHub runs is every
five minutes. `event` is `{ type: 'cron' }`.

Cron has no time zones and no daylight saving. When the person's
clock moves during the year (Israel is UTC+2 in winter and UTC+3 in
summer), one UTC time is an hour off for half the year. Either tell the
person, or list both UTC hours (`'30 6,7 * * 5'`) and have the job check
the local hour with `Intl.DateTimeFormat` and return early on the wrong
one.

GitHub runs schedules only from the repo's default branch, so the
function must be pushed there. Scheduled runs can start late and, when
GitHub is busy, can be skipped. Do not rely on an exact time.

To run a cron function by hand:
`gh workflow run repostack-fn-weekly-report.yml`. That run is real: it
writes the live data.

To try a job on this machine first, run it against a memory store with
sample rows:

```sh
node --input-type=module -e "
import { createDb, createMemoryStore } from './app/repostack.js'
import config from './app/repostack.config.js'
import job from './functions/weekly-report.js'
const store = createMemoryStore()
const asDana = createDb(config, store.open({ login: 'dana' }))
await asDana.points.create({ to: 'omer', amount: 3, reason: 'sample' })
await job.run({ db: createDb(config, store.open({ login: 'github-actions[bot]' })), event: { type: 'cron' } })
console.log(store.files())
"
```

## How runs behave

- Each run checks out the repo and runs the function with Node 24 and
  `node repostack.mjs functions run`. Nothing is installed: the job
  imports only `../app/repostack.js`, its own files and `node:` modules.
- Runs of one function never overlap: a new run waits for the one in
  progress. Different functions can run at the same time, so two of them
  writing the same row can get `ConflictError`.
- Writes from a function are commits made with the workflow's
  `GITHUB_TOKEN`. GitHub starts no workflows for those, so a function's
  writes do not trigger change functions or the validate workflow. A
  function that writes to the collection it watches does not loop.
- Rows a function creates get `createdBy: 'github-actions[bot]'`, the
  account behind the workflow's `GITHUB_TOKEN`, not a person. A filter
  for the user's own rows (`row.createdBy === identity.login`) never
  includes them; to credit a person, store their login in a field, as
  `to` above does ([data.md](data.md), "Users are GitHub logins"). An
  `update` from a function keeps the row's `createdBy`.
- A function passes every collection rule, even `'admin'`
  ([data.md](data.md), "Who can change a row").
- Logs are in the Actions tab: `gh run list --workflow repostack-fn-award-bonus.yml`,
  then `gh run view <run-id> --log`.

## Limits

- Not for anything a user waits on. There are no HTTP endpoints and no
  incoming webhooks.
- The token can write repo contents only. It cannot open issues, call
  other repos or read your own Actions secrets: the generated workflow
  passes only `GITHUB_TOKEN`. Do not edit the generated
  `.github/workflows/repostack-*.yml` files; `functions sync` rewrites
  them.
- A function may call outside services with `fetch`, but has no secret
  to authenticate with.
- Each run counts against the repo's Actions minutes.
