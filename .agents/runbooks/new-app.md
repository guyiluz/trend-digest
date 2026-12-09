# New app: from nothing to a live URL

Use this when the person asks for a new app built with RepoStack ("build
me a team points app with RepoStack"). You run every command. The person
only answers questions and does the few things that need their browser.

At the end the person has: a GitHub repo holding the app, its data and
its jobs (private unless they chose public in step 7); a live site on
GitHub Pages; and a token that signs them in.

## How to follow this runbook

Say this to the person once, at the start, in your own words:

> I'll install what's missing and set everything up myself. I'll only
> stop when I need you: to hear what the app is for, to sign in to
> GitHub in your browser, to create your sign-in token, and to decide who
> gets access. Say "guided" at any time and I'll ask before each step
> that changes something on your computer or on GitHub, and show you the
> design before I build it.

Then follow the steps in order. Each step heading may carry a mark:

| Mark | Default mode | Guided mode (the person said "guided") |
|---|---|---|
| none | Run it | Run it |
| `[ask in guided]` | Run it, then say in one line what you did | Say what the step does and the exact command, wait for a yes |
| `[always ask]` | Stop and get the answer or action from the person | Same |

Rules in both modes:

- Never delete anything: no `rm` of the person's files, no
  `gh repo delete`, no `git push --force`, no `git branch -D`, no
  `git reset --hard`. If a step seems to need it, stop and ask. The
  example files from the template are not the person's files:
  remove them with `git rm` when step 10 says so.
- Never make a repo public unless the person said so in words.
- Keep a list of every command that changed something on the machine or
  on GitHub. Step 20 prints it.
- Run commands in `bash` or `zsh`. On Windows use Git Bash, which comes
  with Git for Windows; `winget` runs in PowerShell.
- When `sudo` asks for a password, tell the person to type it in the
  terminal. Never ask them to give it to you.

Placeholders: `<app-name>` is the app name from step 7, `<owner>` the
GitHub user or organization from step 7, `<url>` a URL a command printed.

## Steps

### 1. Check Node.js [ask in guided]

Check:

```sh
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"
node --version
```

Passes when the first command exits 0. Node 20 or newer is needed.

If it fails, install Node with the first package manager that exists
(`brew --version`, `winget --version`, `apt-get --version`,
`dnf --version` tell you which), then open a new shell and check again:

| Platform | Install |
|---|---|
| macOS | `brew install node` |
| Windows | `winget install --id OpenJS.NodeJS.LTS -e --source winget` |
| Debian, Ubuntu | `sudo apt-get install -y nodejs` |
| Fedora | `sudo dnf install -y nodejs` |

If the version is still older than 20 after `apt-get` (older Debian and
Ubuntu releases ship old versions), use the installer nodejs.org gives
for Linux:

```sh
curl -o- https://fnm.vercel.app/install | bash
export PATH="$HOME/.local/share/fnm:$PATH"
eval "$(fnm env)"
fnm install --use 24
```

On macOS without Homebrew, or with no package manager at all, tell the
person: "Please install Node.js LTS from https://nodejs.org/en/download
and tell me when it's done." Wait.

### 2. Check git [ask in guided]

Check:

```sh
git --version
```

If it fails, install git:

| Platform | Install |
|---|---|
| macOS | `brew install git` |
| Windows | `winget install --id Git.Git -e --source winget` |
| Debian, Ubuntu | `sudo apt-get install -y git` |
| Fedora | `sudo dnf install -y git` |

### 3. Check the GitHub CLI [ask in guided]

Check:

```sh
gh --version
```

If it fails, install `gh`:

| Platform | Install |
|---|---|
| macOS | `brew install gh` |
| Windows | `winget install --id GitHub.cli --source winget` |
| Fedora (dnf5) | `sudo dnf install dnf5-plugins`, then `sudo dnf config-manager addrepo --from-repofile=https://cli.github.com/packages/rpm/gh-cli.repo`, then `sudo dnf install gh` |
| Fedora (dnf4) | `sudo dnf install 'dnf-command(config-manager)'`, then `sudo dnf config-manager --add-repo https://cli.github.com/packages/rpm/gh-cli.repo`, then `sudo dnf install gh` |

Debian and Ubuntu: the distribution's own `gh` package can be too old to
work. Use GitHub's repository (from GitHub's install guide):

```sh
(type -p wget >/dev/null || (sudo apt update && sudo apt install wget -y)) \
	&& sudo mkdir -p -m 755 /etc/apt/keyrings \
	&& out=$(mktemp) && wget -nv -O$out https://cli.github.com/packages/githubcli-archive-keyring.gpg \
	&& cat $out | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg > /dev/null \
	&& sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
	&& sudo mkdir -p -m 755 /etc/apt/sources.list.d \
	&& echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list > /dev/null \
	&& sudo apt update \
	&& sudo apt install gh -y
```

### 4. Check the GitHub sign-in [ask in guided]

Check:

```sh
gh auth status --hostname github.com
gh api --include user
```

Passes when `gh auth status` exits 0 and the scopes list both `repo`
and `workflow`: the "Token scopes" line of `gh auth status`, or the
`X-Oauth-Scopes` header printed by `gh api --include user`. `workflow`
is needed because RepoStack pushes workflow files; without it GitHub
rejects the push.

If it passes, let git use the same sign-in and skip step 5.

Run:

```sh
gh auth setup-git
```

### 5. Sign in to GitHub [always ask]

If not signed in at all:

```sh
gh auth login --hostname github.com --git-protocol https --web --scopes workflow
```

If signed in but `workflow` is missing from the scopes:

```sh
gh auth refresh --hostname github.com --scopes workflow
```

Tell the person: "A GitHub page opens in your browser. Enter the code
shown in my terminal, then approve. Tell me when it says you're done."

Then let git use the same sign-in.

Run:

```sh
gh auth setup-git
```

Check: run step 4 again. It must pass before you continue.

### 6. Check the git identity [ask in guided]

Check:

```sh
git config user.name
git config user.email
```

Passes when both print a value. If either is empty, set them from the
GitHub account (the email is GitHub's private no-reply address):

```sh
git config --global user.name "$(gh api user --jq .login)"
git config --global user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
```

### 7. Ask about the app [always ask]

Before asking, collect the owner choices and the plans.

Run:

```sh
gh api user --jq '.login + " " + .plan.name'
gh org list
```

For each organization the person might use, `gh api orgs/<org> --jq .plan.name`
prints its plan; it prints nothing unless they own it.

Then check the request against what RepoStack cannot do. The full list
is `limits.md` (next to this folder in the RepoStack docs, and at
`.agents/limits.md` in the repo after step 8). The ones
people ask for most:

| The person wants | Tell them | Propose |
|---|---|---|
| Names, emails, phones or notes about people outside the team (candidates, customers) | Git keeps every version forever and everyone with access reads every row | Store only an id from the system that owns the data |
| Only some people may approve, close or manage | Everyone who uses the app needs write, and write can do anything | Count actions by who created them, and say what that does not stop |
| People must not see each other's entries | Everyone who can write can read every row | A form service |
| Email, chat or push messages | Nothing can send a message | Show it in the app |
| Strangers or email sign-up | Every user needs a GitHub account with access | A hosted service |

Ask these, in one message:

1. "What should the app do, and who will use it?" One or two sentences
   is enough. From the answer you design the data and the screens.
2. "I'd call it `<app-name>`. OK?" Propose a short lowercase name with
   dashes. It becomes the folder, the repo and the site address.
3. "Should it live under your account `<login>` or one of these
   organizations: ...?" Recommend an organization when teammates will
   use the app: on a personal account every teammate gets write access,
   and they must sign in with a classic token ([share.md](share.md) explains why).
   With no organization, use the personal account; do not suggest
   creating one: a free organization does not give a private site
   either.
4. "Who should be able to use it, and can they change data or only look?"
   GitHub usernames or a team name. The answer can wait until step 19.

Add a question only when the app needs it:

- It has a role (approvers, admins, an organizer): "Who are the
  `<role>`s? GitHub usernames."
- Something happens on a schedule: "When should it run, and in which
  time zone?"
- The chosen owner's plan is `free`: GitHub Pages on a private repo
  needs a paid plan (GitHub Pro for a personal account, Team for an
  organization). Ask: "Make the repo public, or upgrade the plan?" and
  explain public in plain words: "Anyone on the internet can open the
  repo and read everything in it: the app's code, every entry, who wrote
  it, and the full history, including things later changed or deleted.
  Only the people you add can change anything." Never choose public for
  them.

In the same message, name each limit from the table above that the
request hits and the alternative you propose. Build the alternative only
after they agree.

Do not ask about hosting, databases, frameworks or anything else. Those
are decided.

### 8. Create the repo from the template [ask in guided]

If you are already inside a copy of the template (`repostack.mjs` and
`app/repostack.js` exist, and `git remote get-url origin` prints the
person's repo), the person made it with GitHub's "Use this template"
button: skip Run and do Check.

Otherwise go to the folder where the project should live (not inside
another git repo). Use `--public` instead of `--private` only if the
person chose public in step 7.

Run:

```sh
gh repo create <owner>/<app-name> --template guyiluz/repostack-app --private --clone
cd <app-name>
```

Check:

```sh
gh repo view <owner>/<app-name> --json visibility --jq .visibility
ls app functions
node repostack.mjs --help
```

Expect `PRIVATE` (or `PUBLIC`); `app.js`, `index.html`,
`repostack.config.js` and `repostack.js` in `app`; and the list of
commands. If `app` is missing, GitHub was still copying the template
when `gh` cloned: run `git pull origin main` and check again. If the
name is taken, ask the person for another name; never reuse or delete
the existing repo.

All later commands run inside `<app-name>`. Nothing needs installing:
RepoStack is two files in the repo, `app/repostack.js` (the library) and
`repostack.mjs` (the command line). The docs are in `.agents/`.

### 9. Create the data branch

Run:

```sh
node repostack.mjs init-data
```

Check:

```sh
git log --oneline -1 data
```

Expect one commit on `data`. Rows will live there as
`data/<collection>/<id>.json`. Your current branch stays `main`.

### 10. Design the app [ask in guided]

In guided mode, first show the person the collections, the screens and
who can do what, and wait for a yes.

Read `.agents/README.md`, then `data.md`,
`html.md`, `functions.md` and `limits.md` next to it, and `recipes.md`
when the app has a role. From the person's answer in step 7, edit:

- `app/repostack.config.js`: one collection per kind of record, each a
  `z.object(...)` with the fields the person described. A field that
  points at a person holds their GitHub login (`data.md`, "Users are
  GitHub logins").
- `app/index.html` and `app/app.js`: the screens. Keep the sign-in form
  and both token links. If the repo will be public (step 7), change
  `scopes=repo` to `scopes=public_repo` in the classic token link in
  `app/app.js`, so friends' tokens cannot reach their private repos.
- `functions/`: a job only if the person asked for something that
  happens later or on a schedule (see [jobs.md](jobs.md)). If you removed the
  `notes` collection, rewrite the example `functions/note-added.js` or
  remove it with `git rm functions/note-added.js` (git then removes the
  empty `functions/` folder; `mkdir -p functions` before writing a new
  job): a change job for a
  missing collection makes `functions sync` fail at step 13 with
  `collection "notes" is not defined in the config`.
- `AGENTS.md`: rewrite its "Files" section, which still describes the
  notes example, for the files and screens you made.
- `README.md`: put the app's name in the title, and replace the
  paragraph under it with one or two sentences on what the app does and
  who uses it. Replace the "Start" section with how to run it here
  (`node repostack.mjs dev`) and how to ask for changes
  (`.agents/runbooks/change-app.md`).

Check:

```sh
node --input-type=module -e "const { default: config } = await import('./app/repostack.config.js'); console.log(Object.keys(config.collections).join(' '))"
node --check app/app.js
node --input-type=module -e "
import { existsSync, readdirSync, readFileSync } from 'node:fs'
const { default: config } = await import('./app/repostack.config.js')
const known = [...Object.keys(config.collections), 'batch', 'subscribe']
const files = ['app', 'functions'].filter((dir) => existsSync(dir)).flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith('.js') && name !== 'repostack.js').map((name) => dir + '/' + name))
const used = []
for (const file of files) {
  for (const match of readFileSync(file, 'utf8').matchAll(/\b(?:db|tx)\.(\w+)/g)) used.push([file, match[1]])
  if (file.startsWith('functions/')) {
    const { default: job } = await import('./' + file)
    if (job?.on?.change) used.push([file, job.on.change])
  }
}
const missing = new Set(used.filter(([, name]) => known.includes(name) === false).map(([file, name]) => file + ': ' + name + ' is not a collection in app/repostack.config.js'))
for (const line of missing) console.log(line)
process.exit(missing.size > 0 ? 1 : 0)
"
```

Expect your collection names, no error from `node --check` (run it on
every other `.js` file you wrote too), and no output from the last
command. `node --check` checks syntax only. The last command catches
what it misses: a `db.<name>` in `app/` or `functions/`, or a change
job, whose collection is not in the config. Fix each line it prints.

### 11. Show it on this machine [ask in guided]

Start it in the background; it keeps running and prints the local
address on its first line. Add `--port 0` if port 5173 is taken.

Run:

```sh
node repostack.mjs dev
```

Check, with the address it printed:

```sh
node -e "fetch(process.argv[1]).then((response) => { console.log(response.status); process.exit(response.ok ? 0 : 1) })" <url>
```

Expect `200`. Tell the person: "Your app is running at `<url>`. You are
signed in as your GitHub account. What you add here is only for trying
it out: it stays on this computer and never reaches the live app. Try
it." In guided mode wait for their feedback and change the app until
they are happy; otherwise go on.

Rows added here are commits on the local `dev-data` branch. Nothing
pushes that branch, so test freely. To try the app as someone else,
start another server with `node repostack.mjs dev --port 0 --as <login>`.

Before the person tries it, check the screens and the data yourself:
follow "Check your work" in `.agents/html.md`
while the server runs. Then stop the dev server (stop the background
process).

### 12. Save the design

Run:

```sh
git add -A
git commit -m "Design <app-name>"
```

Check:

```sh
git status --short
```

Expect no output.

### 13. Publish the workflows and the data branch [ask in guided]

Run:

```sh
node repostack.mjs functions sync
git add -A
git diff --cached --quiet || git commit -m "Sync RepoStack workflows"
git push origin main data
```

Check:

```sh
git ls-remote --exit-code origin main
git ls-remote --exit-code origin data
```

Expect one line for each branch. If GitHub refuses the push
because of the `workflow` scope, do step 5 again.

### 14. Deploy the site [ask in guided]

Run:

```sh
node repostack.mjs deploy
```

Check:

```sh
git ls-remote --exit-code origin gh-pages
```

Expect one line for `gh-pages`.

### 15. Turn on GitHub Pages [ask in guided]

Run:

```sh
gh api --method POST repos/{owner}/{repo}/pages -f "source[branch]=gh-pages" -f "source[path]=/"
```

`{owner}` and `{repo}` are filled in by `gh` from the `origin` remote;
type them exactly like that.

Check, only when the Run command succeeded:

```sh
gh api repos/{owner}/{repo}/pages --jq .source.branch
```

Expect `gh-pages`.

If the Run command fails:

- The site already exists: set its source instead with
  `gh api --method PUT repos/{owner}/{repo}/pages -f "source[branch]=gh-pages" -f "source[path]=/"`.
- GitHub says the plan does not allow Pages: Pages on a private repo
  needs a paid plan (GitHub Pro for a personal account, Team or
  Enterprise for an organization). Stop and ask the person to choose,
  with the plain explanation of public from step 7: upgrade the plan
  (they do it in the browser, then you run this step again), or make
  the repo public. Never make it public without their clear yes. After
  the yes:

  ```sh
  gh repo edit <owner>/<app-name> --visibility public --accept-visibility-change-consequences
  ```

  Then run this step again.

### 16. Wait for the site

Run:

```sh
for attempt in $(seq 1 40); do pages_status=$(gh api repos/{owner}/{repo}/pages --jq .status); echo "$pages_status"; [ "$pages_status" = built ] && break; [ "$pages_status" = errored ] && break; sleep 15; done
gh api repos/{owner}/{repo}/pages --jq .html_url
```

The second command prints the site URL, normally
`https://<owner>.github.io/<app-name>/` (lowercase owner).

Check:

```sh
node -e "fetch(process.argv[1]).then((response) => { console.log(response.status); process.exit(response.ok ? 0 : 1) })" <url>
```

Expect `200`. A first build can take a few minutes. If the status is
`errored`, see [troubleshoot.md](troubleshoot.md).

### 17. Protect the branches [ask in guided]

Anyone with write access can push to any branch. These two rulesets
let only repo admins push to `main` (the app and its jobs) and
`gh-pages` (the site), and stop anyone but admins from deleting or
rewriting the history of `data`. People with write can still add and
change rows, which is what the app needs.

Run:

```sh
gh api --method POST repos/{owner}/{repo}/rulesets --input - <<'JSON'
{
  "name": "RepoStack app code",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH", "refs/heads/gh-pages"], "exclude": [] } },
  "rules": [{ "type": "update" }, { "type": "deletion" }, { "type": "non_fast_forward" }],
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }]
}
JSON
gh api --method POST repos/{owner}/{repo}/rulesets --input - <<'JSON'
{
  "name": "RepoStack data history",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/data"], "exclude": [] } },
  "rules": [{ "type": "deletion" }, { "type": "non_fast_forward" }],
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }]
}
JSON
```

Check:

```sh
gh api repos/{owner}/{repo}/rulesets --jq '.[].name'
```

Expect `RepoStack app code` and `RepoStack data history`. If a command
says the name is already in use, the ruleset exists; go on. If GitHub
says rulesets need a paid plan, the repo is private on a free plan;
tell the person the branches stay open to everyone with write and go
on.

From now on only an admin can deploy, sync jobs or change the app.
Tell the person: "Only admins of the repo can change the app itself.
Everyone with write access can use it and change its data."

### 18. Create the sign-in token [always ask]

Make the token link for this repo.

Run:

```sh
node --input-type=module -e "import { tokenSetupUrl } from './app/repostack.js'; console.log(tokenSetupUrl({ owner: process.argv[1], repo: process.argv[2] }))" <owner> <app-name>
```

Tell the person, with the link and the site URL filled in:

> 1. Open this link: `<token link>`. GitHub opens a new fine-grained
>    token with the name, the owner and "Contents: Read and write"
>    already filled in.
> 2. Under "Repository access" choose "Only select repositories" and
>    pick `<app-name>`.
> 3. Click "Generate token" and copy it. GitHub shows it only once.
> 4. Open `<site URL>`, paste the token and click "Sign in".
> 5. Tell me what you see.

They should see "Signed in as" and their login. If the owner is an
organization, the token may show as pending until an organization owner
approves it; until then sign-in fails. An owner approves pending tokens
at `https://github.com/organizations/<owner>/settings/personal-access-token-requests`;
if the person owns the organization, tell them to approve their own
token there. The site's sign-in form also
links to a classic token for collaborators on a personal account's
repo ([share.md](share.md), step 4). See [troubleshoot.md](troubleshoot.md) for other
sign-in errors.

The site is public; anyone with the URL sees the sign-in page. On a
private repo the data is only readable after signing in with a token
that has access to the repo. On a public repo anyone can read it.

### 19. Give the team access [always ask]

Ask who should use the app and whether each person or team may change
data or only look, if step 7 did not answer it. Then follow [share.md](share.md).

### 20. Summary

If you wrote a job, first follow [jobs.md](jobs.md) steps 5 and 6: run it once and
tell the person when it runs.

Tell the person:

- The site URL and the repo URL (`gh repo view --json url --jq .url`).
- Every command from your list that changed something on this machine
  (installs, `git config --global`, `gh auth`) or on GitHub (repo
  created, branches pushed, Pages turned on, people added).
- How to ask for changes later: "Tell me what to change; I'll follow
  [change-app.md](change-app.md)." Jobs: [jobs.md](jobs.md). Data fixes: [data.md](data.md).
