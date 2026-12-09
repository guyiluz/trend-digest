# Share: give people access to the app

Use this when the person wants teammates to use the app, or wants to
change or check who has access. Access to the app is access to the
GitHub repo; there is no user list in the app.

Run every command inside the project folder, so `gh` fills in `{owner}`
and `{repo}` from the `origin` remote. Follow the marks and rules in
[new-app.md](new-app.md) ("How to follow this runbook"). Never remove anyone's access
unless the person asked for exactly that.

## What each permission lets someone do

| GitHub permission | API value | In the app |
|---|---|---|
| Read | `pull` | Sign in and see every row. Every write fails |
| Write | `push` | Sign in, see, add, change and delete any row. Can also change the app's code and redeploy it |
| Maintain, Admin | `maintain`, `admin` | Same as write, plus repo settings, plus what the collection rules keep for maintainers or admins |

By default anyone with write can change any row; git history shows who
did what. A collection can keep creating, changing or deleting rows for
the row's creator, maintainers or admins ([data.md](data.md), "Who can
change a row"). GitHub cannot block such a push, so the validate
workflow reverts it seconds later.

On a public repo every GitHub account can read: anyone can sign in and
see every row. Read access only matters on a private repo.

Apps with roles (only leads approve, only the organizer closes a vote):
give the leads the Maintain role and set the rule on the collection,
for example `create: 'maintain'` (`.agents/recipes.md`, "Approval by a
role"). Maintain exists only in an organization repo; on a personal repo
only the owner is above write. Tell the person what the rule does and
does not stop. To also stop others from changing the rules or the site,
the owner can add a branch ruleset on `main` and `gh-pages` (repo
Settings, Rules, Rulesets).
Rulesets exempt roles and teams, not single people: in an organization,
make a team of the leads and put it on the bypass list. Then only the
leads can run `repostack deploy`. On a private repo rulesets need a paid
plan.

## Ask the person first

1. Who: GitHub usernames, or the name of a team in the organization.
2. For each: read (look only) or write (look and change)? If the app
   keeps something for maintainers (a `'maintain'` rule in
   `app/repostack.config.js`), also: who gets maintain?

## Steps

### 1. See who owns the repo

Run:

```sh
gh repo view --json owner,isInOrganization
```

`isInOrganization` decides the next step:

- `true`: steps 2 to 4 apply. Read and write both work.
- `false` (a personal account): every collaborator gets write; GitHub
  has no read-only collaborator on a personal repo. If the person wants
  read-only users, tell them, and suggest moving the repo to an
  organization (the owner does it in the repo settings under "Transfer
  ownership"). Then skip step 3.

### 2. Add a person [ask in guided]

Organization repo, read or write:

```sh
gh api --method PUT repos/{owner}/{repo}/collaborators/<login> -f permission=pull
gh api --method PUT repos/{owner}/{repo}/collaborators/<login> -f permission=push
```

Personal repo (always write):

```sh
gh api --method PUT repos/{owner}/{repo}/collaborators/<login>
```

Check:

```sh
gh api repos/{owner}/{repo}/invitations --jq '.[] | .invitee.login + " " + .permissions'
gh api repos/{owner}/{repo}/collaborators/<login>/permission --jq .permission
```

A new person appears in the invitations list until they accept: GitHub
sends them an email and a notification, and they must click "Accept
invitation". After that the second command prints `read` or `write`.
Organization members are added at once, with no invitation. GitHub
allows 50 invitations per repo per day.

### 3. Add a team [ask in guided]

Only for organization repos.

Run:

```sh
gh api orgs/{owner}/teams --jq '.[].slug'
```

Pick the team's slug from the list, then give it read or write:

```sh
gh api --method PUT orgs/{owner}/teams/<team-slug>/repos/{owner}/{repo} -f permission=pull
gh api --method PUT orgs/{owner}/teams/<team-slug>/repos/{owner}/{repo} -f permission=push
```

For a team of leads that a `'maintain'` rule is for, use
`-f permission=maintain` instead. A single person in an organization
repo gets maintain the same way in step 2.

Check:

```sh
gh api orgs/{owner}/teams/<team-slug>/repos/{owner}/{repo} -H "Accept: application/vnd.github.v3.repository+json" --jq .role_name
```

Expect `read`, `write` or `maintain`.

### 4. Tell each new user how to sign in [always ask]

Get the site URL.

Run:

```sh
gh api repos/{owner}/{repo}/pages --jq .html_url
```

For an organization repo, also make the token link:

```sh
node --input-type=module -e "import { tokenSetupUrl } from './app/repostack.js'; console.log(tokenSetupUrl({ owner: process.argv[1], repo: process.argv[2] }))" <owner> <app-name>
```

Give the person this message to send, filled in:

> You now have access to `<app-name>`: `<site URL>`.
> 1. Accept the GitHub invitation if you got one.
> 2. Create a sign-in token: `<token link>`. Under "Repository access"
>    choose "Only select repositories" and pick `<app-name>`. Generate
>    it and copy it.
> 3. Open the site, paste the token, click "Sign in".

Send this step 2 instead to everyone on a personal-account repo, and to
anyone who got an invitation to an organization repo (an outside
collaborator, not a member). A fine-grained token can only reach repos
of its own account or of organizations the person belongs to. Use
`public_repo` in the link when the repo is public and `repo` when it is
private. An organization can forbid classic tokens; then make the person
a member instead:

> 2. Create a classic token:
>    `https://github.com/settings/tokens/new?scopes=public_repo&description=<app-name>`.
>    Keep the ticked scope, click "Generate token" and copy it. It can
>    reach your other repos too, so keep it private.

### 5. List who has access

Run:

```sh
gh api repos/{owner}/{repo}/collaborators --jq '.[] | .login + " " + .role_name'
gh api repos/{owner}/{repo}/invitations --jq '.[] | .invitee.login + " " + .permissions'
```

The first list includes people with access through a team or the
organization. The second shows invitations not yet accepted.

### 6. Change or remove access [always ask]

To change a permission, run step 2 or 3 again with the new value. To
remove a person, only when the person explicitly asked for it:

```sh
gh api --method DELETE repos/{owner}/{repo}/collaborators/<login>
```

Check: step 5 no longer lists them. Removing someone also deletes their
forks of the repo; say so before running it.
