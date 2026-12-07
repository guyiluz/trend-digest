# Agent guide

This is a RepoStack app. Its GitHub repo is the whole backend: rows are
JSON files on the `data` branch, sign-in is a GitHub token, permissions are
access to the repo, background jobs are GitHub Actions, hosting is GitHub
Pages. The app is plain HTML, CSS and JavaScript modules: no framework,
bundler, build step, TypeScript or npm packages.

RepoStack is two files in this repo: `app/repostack.js` (the library; the
page, the config and the jobs import it by relative path) and
`repostack.mjs` (the command line: `node repostack.mjs --help`). Install
nothing. Docs: `.agents/README.md`. Runbooks, in `.agents/runbooks/`:

- `new-app.md`: from nothing to a live URL. Start here for a new app.
- `change-app.md`: change an app that is already live.
- `data.md`: look at, fix or restore the live rows.
- `jobs.md`: add or change a background job.
- `share.md`: give people access to the app.
- `upgrade.md`: get a newer RepoStack.
- `troubleshoot.md`: a step in another runbook failed.

## Files

- `app/index.html`: the page. It imports `./repostack.js`, `./repostack.config.js` and `./app.js`.
- `app/app.js`: the code. `start(document, client)` signs in with a token, lists notes and adds them.
- `app/repostack.config.js`: the collections and their schemas. The only config file.
- `functions/*.js`: background jobs, one per file, named after the file.

## Data

Add a collection: a key in `collections` in `app/repostack.config.js`, like
`tasks: collection(z.object({ title: z.string(), done: z.boolean() }))`. `z`
comes from `./repostack.js`. Names use lowercase letters, digits and
dashes. Never declare `id`, `createdAt`, `createdBy` or `updatedAt`: every row gets them.

`const db = client.db()` after sign-in. `db.tasks` has `list()`, `get(id)`,
`create(input)`, `update(id, patch)` and `delete(id)`; `db.batch((tx) => { ... })`
makes several writes in one commit. `db.subscribe(render)` calls `render` after
every write through this `db`; other people's writes show after the next `list()`.

## Errors from writes (import from `./repostack.js`, check with `instanceof`)

- `ValidationError`: the data does not match the schema; nothing was written. `error.issues`
  is `{ path, message }`: `path` the row file, `message` starting with the field (`to: ...`). Show `message`.
- `ConflictError`: someone else changed or deleted the row since it was read.
  `error.current` is their row or `null`: show it, let the user decide, never overwrite blindly.

## Add a background job

Create `functions/<name>.js` with `export default defineFunction({ on, run })`, importing from
`../app/repostack.js`: `on` is `{ change: 'tasks' }` or `{ cron: '0 9 * * 1' }`, `run({ db, event })`
does the work. Then run `node repostack.mjs functions sync` and commit. Jobs run in Actions seconds to minutes later.

## Run and deploy

- `node repostack.mjs dev`: the app on your machine. Rows go to the local `dev-data` branch and are never pushed; you are signed in as your GitHub account (`gh api user`).
- `node repostack.mjs deploy`: publish `app/` to the `gh-pages` branch; `node repostack.mjs rollback` publishes the previous deploy again.
- `node repostack.mjs validate`: check every row on the local `data` branch against the schemas. To check your work: "Check your work" in `.agents/html.md`.

## Hard limits

- Every user is a GitHub account with access to the repo; a row points at a person by their login. No anonymous users.
- No server endpoints, no incoming webhooks, no real-time updates.
- A few thousand rows per collection and a few hundred writes per hour.
- Git history is permanent and the Pages site is public: never store secrets or personal data. All limits: `.agents/limits.md`.
