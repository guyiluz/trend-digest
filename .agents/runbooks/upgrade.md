# Upgrade: get a newer RepoStack

Use this when the person asks for a newer RepoStack, or when a fix in
the RepoStack docs says to upgrade. RepoStack is three things in the
app's repo, all copied from the template repo `guyiluz/repostack-app`:
`repostack.mjs` (the command line), `app/repostack.js` (the library) and
`.agents/` (these docs). Upgrading copies the newer ones over them.
Nothing else in the app changes. Run every command inside the project
folder. Follow the marks and rules in [new-app.md](new-app.md) ("How to
follow this runbook").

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

Expect no output. If files are changed, commit or finish that work
first.

### 2. Copy the newer files [ask in guided]

Run:

```sh
upgrade=$(mktemp -d)
gh api repos/guyiluz/repostack-app/tarball/main > "$upgrade/template.tar.gz"
tar -xzf "$upgrade/template.tar.gz" -C "$upgrade" --strip-components=1
cp "$upgrade/repostack.mjs" repostack.mjs
cp "$upgrade/app/repostack.js" app/repostack.js
cp -R "$upgrade/.agents/." .agents/
```

Check:

```sh
git status --short
node repostack.mjs --help
```

Expect only `repostack.mjs`, `app/repostack.js` and files in `.agents/`
in the list (or nothing, when the app already had the newest), then the
list of commands. Never copy the template's `app/index.html`,
`app/app.js`, `app/repostack.config.js` or `functions/`: those are the
app.

### 3. Check the app with the new files

Run:

```sh
node repostack.mjs validate
node repostack.mjs functions sync
```

Check:

```sh
git status --short
```

`validate` must print `No problems`. `functions sync` rewrites the
workflows when the new version changed them. Then follow "Check your
work" in `.agents/html.md` with `node repostack.mjs dev`. If something
broke, read what changed in `.agents/` (`git diff .agents/`) and fix the
app, or undo the upgrade with `git checkout -- .` and stop.

### 4. Publish [ask in guided]

Run:

```sh
git add -A
git commit -m "Upgrade RepoStack"
git push origin main data
node repostack.mjs deploy
```

Check:

```sh
git ls-remote --exit-code origin main
git ls-remote --exit-code origin gh-pages
```

Expect one line for each branch. Tell the person the upgrade is live,
and that signed-in users see it after a reload.
