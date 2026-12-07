# Jobs: add or change a background job

Use this when the person wants something to happen after data changes
("when someone gives points, ...") or on a schedule ("every Monday,
..."). A job is a file in `functions/` that GitHub Actions runs seconds
to minutes later, never while a user waits. Run every command inside
the project folder. Follow the marks and rules in [new-app.md](new-app.md) ("How to
follow this runbook").

## Ask the person first

1. What should happen, and when: after which kind of record changes, or
   on which days and times? Times are UTC; convert from the person's
   time zone and tell them the UTC time you used. If their clock
   changes for summer, see "Cron triggers" in
   `.agents/functions.md`.

Do not promise exact timing: scheduled runs can be late or, when GitHub
is busy, skipped.

## Steps

### 1. Start from what is published

Run:

```sh
git switch main
git pull --ff-only origin main
git fetch origin data:data
```

Check:

```sh
git status --short
```

Expect no output.

### 2. Write the job

Read `.agents/functions.md`, then create
`functions/<name>.js`:

- After changes: `on: { change: '<collection>' }`.
- On a schedule: `on: { cron: '<minute> <hour> <day> <month> <weekday>' }`,
  for example `'0 8 * * 1'` for Mondays 08:00 UTC.

Helpers go in another folder (for example `lib/`), imported with the
`.js` extension. Every `.js` file directly in `functions/` is loaded as
a job.

Check:

```sh
node --check functions/<name>.js
node --input-type=module -e "const { default: job } = await import('./functions/' + process.argv[1] + '.js'); console.log(JSON.stringify(job.on), typeof job.run)" <name>
```

Expect the trigger and `function`.

### 3. Generate the workflows

Run:

```sh
node repostack.mjs functions sync
```

Check:

```sh
git status --short .github
git log --oneline -1 data
```

`functions sync` writes `.github/workflows/repostack-fn-<name>.yml` in
your working tree and commits the workflow files the `data` branch needs
to the local `data` branch. A cron job's workflow lives on `main`, a
change job's on `data`. If it reports a problem with the name, the cron
or the collection, fix the file and run it again.

### 4. Publish [ask in guided]

Run:

```sh
git add -A
git commit -m "Add job <name>"
git push origin main data
```

Check:

```sh
git ls-remote origin main data
git log --oneline -1 origin/main
```

Expect both branches on GitHub and your commit on `origin/main`. If
GitHub refuses the push because of the `workflow` scope, run
`gh auth refresh --hostname github.com --scopes workflow` (the person
approves in the browser) and push again.

### 5. Run it once [ask in guided]

Change job: make a change in the app (or ask the person to), then wait
a minute. Cron job: start it now instead of waiting for the schedule.

This run is real: it reads and writes the live data on GitHub, and the
rows it writes stay in history. Tell the person before you start it. A
job that writes a summary for a period still going on must update its
row on the next run, not skip it, or this early run freezes it
(`.agents/recipes.md`, "Weekly summary job").

Run:

```sh
gh workflow run repostack-fn-<name>.yml
```

Check:

```sh
gh run list --workflow repostack-fn-<name>.yml --limit 5
```

For a change job, whose workflow is on the `data` branch, list by branch
instead:

```sh
gh run list --branch data --limit 5
```

Expect a run named `repostack fn <name>`. Wait for it to finish, then
read its result:

```sh
gh run watch <run-id> --exit-status
gh run view <run-id> --log-failed
```

`<run-id>` is the number in the list (`databaseId` in
`gh run list --json databaseId,workflowName,status,conclusion`). A
failed run shows the error in `--log-failed`; fix the job and go back to
step 2.

### 6. Tell the person

Say what the job does, when it runs (in their time zone and in UTC),
that it can run a few minutes late, and where to see runs:
`gh run list` or the repo's Actions tab
(`gh browse --no-browser` prints the repo URL; add `/actions`).

### 7. Change a job

Edit the file, then do steps 2 to 5 again.

### 8. Stop a job [always ask]

Move the file out of `functions/` (for example to `lib/disabled/`), then
do steps 3 and 4. `functions sync` removes the job's generated workflow;
the history of its runs stays on GitHub.
