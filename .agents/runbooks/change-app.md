# Change the app

Use this when the person wants something different in an app that is
already live: a new kind of record, a new field, a new or changed
screen, or a changed job. Run every command inside the project folder.
Follow the marks and rules in [new-app.md](new-app.md) ("How to follow this runbook").

## Ask the person first

Only what the change is, in their words. If the change removes or
renames a field that already holds data, ask whether the old values may
be dropped (see step 3).

## Steps

### 1. Start from what is published

Run:

```sh
git switch main
git pull --ff-only origin main
git fetch origin data:data
git branch -f dev-data data
```

Check:

```sh
git status --short
git log --oneline -1 data
```

Expect a clean working tree. `git fetch origin data:data` brings the
live rows to your local `data` branch, and `git branch -f dev-data data`
gives `repostack dev` a fresh copy of them to try things on; rows you
add in dev are never published. If `git branch -f` says `dev-data` is
checked out in a worktree, stop `repostack dev` work there and remove
that worktree first. If it refuses because the local `data` branch has commits GitHub
does not have, see [data.md](data.md) step 4 before going on; never force it.

### 2. Read the docs for the part you change

`.agents/data.md` for collections and
fields, `html.md` for screens, `functions.md` and [jobs.md](jobs.md) for jobs.

### 3. Make the change

- New collection: add it to `app/repostack.config.js`. Nothing else is
  needed; the folder appears with the first row.
- New field: make it `.optional()` in the schema. Existing rows do not
  have it, and every read validates every row.
- Renamed, removed or retyped field: existing rows no longer match the
  schema. Ask the person, then either keep the old field as
  `.optional()`, or fix the old rows on the `data` branch in the same
  change ([data.md](data.md) step 3).
- Renamed or removed collection: change every `db.<name>` in `app/` and
  `functions/`, and any job with `on: { change: '<name>' }`.
- Screens: edit `app/index.html`, `app/app.js`, or add `.js` and `.css`
  files under `app/`.
- Jobs: follow [jobs.md](jobs.md) instead of the rest of this runbook.
- `AGENTS.md` ("Files") and `README.md`: update them when what the app
  does or its files change.

Check:

```sh
node --input-type=module -e "const { default: config } = await import('./app/repostack.config.js'); console.log(Object.keys(config.collections).join(' '))"
node --check app/app.js
node repostack.mjs validate
```

Then run the collection check, the last command in the Check of
[new-app.md](new-app.md) step 12.

Expect the collection names, no syntax error, `validate` passing on
the local `data` branch with the new schema, and no output from the
collection check. If `validate` fails, the listed rows do not match the
new schema: go back to the field rules above. If the collection check
prints lines, fix each `db.<name>` or job it names.

### 4. Try it on this machine [ask in guided]

Run:

```sh
node repostack.mjs dev
```

Open the address it prints, try the change, then stop the server. In
guided mode show the person and wait for a yes. "Check your work" in
`.agents/html.md` lists what to try.

### 5. Save and publish the code [ask in guided]

Run:

```sh
git add -A
git commit -m "<what changed, in a few words>"
git push origin main
```

Check:

```sh
git status --short
git log --oneline -1 origin/main
```

Expect no output from `git status` and your commit on `origin/main`.

### 6. Deploy [ask in guided]

Run:

```sh
node repostack.mjs deploy
```

Check:

```sh
git ls-remote origin gh-pages
gh api repos/{owner}/{repo}/pages --jq .status
```

Expect `built` after a minute or two; then reload the site. Tell the
person what changed and that they may need to reload the page.

### 7. Undo a bad deploy [always ask]

If the new version is broken and the person wants the previous one back:

Run:

```sh
node repostack.mjs rollback
```

Check: the site shows the previous version after the Pages build
(`gh api repos/{owner}/{repo}/pages --jq .status` prints `built`).
Running rollback again brings the newer version back. Then fix the code
and deploy again.
