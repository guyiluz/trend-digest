# Data: look at, fix or restore rows

Use this when the person asks what is in the app's data, who changed
something, wants a row fixed, wants a change undone, or GitHub opened a
"RepoStack: invalid data pushed to data" issue. Rows are JSON files on
the `data` branch, `data/<collection>/<id>.json`; every change is a git
commit by the person who made it. Run every command inside the project
folder. Follow the marks and rules in [new-app.md](new-app.md) ("How to follow this
runbook").

Rules for rows, checked on every push to `data` by the validate
workflow: each row matches its schema, a new row's `createdBy` is the
GitHub login that pushed it, and an edit never changes `createdBy`. A
push that breaks a rule is undone by a new commit and reported in an
issue.

## Steps

### 1. Get the live data

Run:

```sh
git fetch origin data:data
```

Check:

```sh
git log --oneline -5 data
```

Expect the latest commits on `data`. If the fetch is refused, the local
`data` branch has commits GitHub does not have (from step 3): see
step 4.

### 2. Look at rows and history

List a collection, show one row, and see who changed it:

Run:

```sh
git ls-tree --name-only data data/<collection>/
git show data:data/<collection>/<id>.json
git log --format="%h %an %ad %s" --date=iso data -- data/<collection>/<id>.json
```

The author of each commit is the GitHub user who made the change. To
show the person the rows in their browser:

```sh
gh browse data/<collection> --branch data --no-browser
```

It prints a github.com link to the folder; each file has a History
button.

### 3. Fix rows [ask in guided]

The simplest way is the app itself: fix the row in the live app. Rows
changed in `repostack dev` stay on the local `dev-data` branch and are
never published.

For many rows, or rows the app cannot show, edit the files in a separate
folder. Keep `createdBy`, `id` and `createdAt` as they are, and set
`updatedAt` to now (`date -u +%Y-%m-%dT%H:%M:%SZ`). A new file must
follow every rule in "Rows written by hand" in
`.agents/data.md`, among them:

- The file is `data/<collection>/<id>.json` and its `id` field equals
  `<id>`: letters, digits, `-` and `_`, starting with a letter or digit,
  not used by another row of that collection.
- It has `id`, `createdAt`, `createdBy` and `updatedAt`, plus only the
  collection's fields. Timestamps look like `2026-12-05T09:30:00Z`.
- `createdBy` is the login that will push it:
  `gh api user --jq .login`.

Run:

```sh
git worktree add ../<app-name>-data data
```

Edit the files under `../<app-name>-data/data/`, then:

```sh
git -C ../<app-name>-data add -A
git -C ../<app-name>-data commit -m "Fix <what>"
node repostack.mjs validate
git -C ../<app-name>-data push origin data
git worktree remove ../<app-name>-data
```

Check:

```sh
git ls-remote origin data
gh run list --branch data --limit 1
```

Expect the push on GitHub and the `repostack validate` run succeeding.
`git worktree remove` only removes the extra folder; the commits stay on
`data`. `repostack dev` refuses to start while that folder exists.

### 4. Publish local data commits [ask in guided]

Commits on the local `data` branch that GitHub does not have come from
step 3. Rows made in `repostack dev` are on `dev-data`, not here; to put
such rows into the live app, add them in the live app or write them as
in step 3. GitHub accepts new rows only when `createdBy` is the login
that pushes them, so push with the same `gh` account.

Run:

```sh
git push origin data
```

Check:

```sh
gh run list --branch data --limit 1
```

If the push is refused because GitHub has newer commits, bring them in
and push again (never force):

```sh
git worktree add ../<app-name>-data data
git -C ../<app-name>-data pull --no-rebase origin data
git -C ../<app-name>-data push origin data
git worktree remove ../<app-name>-data
```

### 5. Undo a change [always ask]

Find the commit (step 2), show it to the person, and get a yes. Then:

Run:

```sh
git worktree add ../<app-name>-data data
git -C ../<app-name>-data revert --no-edit <commit>
git -C ../<app-name>-data push origin data
git worktree remove ../<app-name>-data
```

Check:

```sh
git log --oneline -3 origin/data
gh run list --branch data --limit 1
```

Expect a "Revert ..." commit and a passing `repostack validate` run.

Limit: undoing a delete brings the row back as a new row, and GitHub
accepts it only when you are the row's `createdBy`. To restore someone
else's deleted row, ask that person to do it, or create a new row with
the same values in the app.

### 6. Handle an "invalid data" issue

Run:

```sh
gh issue list --state open --search "RepoStack invalid data"
gh issue view <number>
```

The issue names who pushed, each commit and each bad file with the
reason. GitHub already undid the push, so the live data is the data
before it. Tell the person what was rejected and why. If the rows should
be kept, fix them (step 3) or fix the schema ([change-app.md](change-app.md)), then:

```sh
gh issue close <number> --comment "<what was done>"
```

If the issue says nothing was reverted because the data was already
invalid, fix the listed rows with step 3 first.

### 7. Restore everything to an earlier point [always ask]

Every clone of the repo is a full backup. To put all rows back as they
were at a commit, without losing history, revert each later commit with
step 5, newest first. Ask the person before each one; never reset or
force-push the branch.
