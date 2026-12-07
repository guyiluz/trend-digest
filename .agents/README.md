# RepoStack docs for agents

RepoStack turns one GitHub repo into a small web app. The repo holds the
page, the data, the permissions and the background jobs:

- The app is plain HTML and JavaScript modules in `app/`. No build step.
- Rows are JSON files on the `data` branch, one file per row.
- A user signs in with a GitHub token. What they can do in the app is
  what they can do in the repo.
- Background jobs are GitHub Actions workflows generated from `functions/*.js`.
- The site is published to GitHub Pages from the `gh-pages` branch.

**Building a new app?** Follow [runbooks/new-app.md](runbooks/new-app.md)
step by step. The pages below are reference.

## Quick start

```sh
gh repo create my-app --template guyiluz/repostack-app --private --clone
cd my-app
node repostack.mjs init-data
node repostack.mjs dev
```

Open `http://127.0.0.1:5173/`. Nothing is installed: RepoStack is two
files the template puts in the repo. It stores rows as commits on the local `dev-data` branch, a copy of `data` that is never pushed, and signs you in as
your GitHub account, taken from `gh api user` (run `gh auth login` first). Edit
`app/repostack.config.js` to define the data and `app/app.js` to draw
the page. Publishing to GitHub is in [deploy.md](deploy.md).

## Files in an app

| Path | What it is |
|---|---|
| `app/index.html` | The page. It imports `./repostack.js`, `./repostack.config.js` and `./app.js` |
| `app/app.js` | The app code: sign-in, reads, writes, rendering |
| `app/repostack.config.js` | The collections and their schemas. The only config file |
| `app/repostack.js` | RepoStack: the library, with `z` (zod) inside. Never edit it |
| `functions/*.js` | Background jobs, one per file. They import `../app/repostack.js` |
| `repostack.mjs` | The command line: `node repostack.mjs --help`. Never edit it |
| `.agents/` | These docs and the runbooks |
| `package.json` | `"type": "module"` and nothing else: no dependencies |

To get a newer RepoStack, follow [runbooks/upgrade.md](runbooks/upgrade.md).

## Pages

| Page | Read it for |
|---|---|
| [html.md](html.md) | The page: imports, client, sign-in, rendering, forms, errors, checking your work |
| [data.md](data.md) | Collections, schemas, users as GitHub logins, reading and writing rows, batches, conflicts, validation messages, rows written by hand |
| [auth.md](auth.md) | Token sign-in, who can read and write, what auth cannot do |
| [functions.md](functions.md) | Change and cron jobs, when they run, their limits |
| [deploy.md](deploy.md) | Dev server, deploy, rollback, validate, the `data` branch |
| [limits.md](limits.md) | What RepoStack cannot do and what to use instead |
| [recipes.md](recipes.md) | Leaderboard, form with instant add, approval flag, weekly summary |
| [troubleshooting.md](troubleshooting.md) | Every error, its cause and the fix |

## Rules that save time

- Apps are ES modules: `package.json` has `"type": "module"`.
- Import everything from `app/repostack.js` (`./repostack.js` in `app/`,
  `../app/repostack.js` in `functions/`), including `z` for schemas.
  Install nothing: no `npm install`, no `zod`, React, Vite or TypeScript.
- Every `.js` file directly in `functions/` is loaded as a job. Put
  helpers and tests somewhere else.
- Git history is permanent and the Pages site is public. Never put
  secrets or personal data in rows or code.
