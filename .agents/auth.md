# Auth

A user signs in by pasting a GitHub personal access token: a
fine-grained one, or a classic one where fine-grained tokens cannot
reach the repo (below).
The app acts as that GitHub account. What the account can do in the repo
is what it can do in the app. There is no user table and no roles to set
up.

## Who can do what

| Repo access of the token's account | In the app |
|---|---|
| None, private repo | Sign-in works, but every read fails with `ForgeError` |
| None, public repo | Same as Read: every GitHub account can read a public repo |
| Read | `list` and `get` work; writes fail with `ForgeError` |
| Write | Everything, on every row of every collection |

The token itself must also allow it: **Repository access** must include
the app's repo, and **Contents** must be **Read and write**. A token never
gets more than its account has. Give people access with the repo's collaborator or
team settings; [runbooks/share.md](runbooks/share.md) has the commands.

Anyone with write access can change any row and the app's code. There are
no per-collection or per-row permissions in v1. Treat the app as a tool
for a team that trusts each other.

`createdBy` is not just a label. The validate workflow reverts any push to
the `data` branch that adds a row whose `createdBy` is not the GitHub
account that pushed, or that changes `createdBy` on an existing row (see
[deploy.md](deploy.md), which also says how someone with the `workflow`
scope can get around it).

## Sign-in flow

```js
import { tokenSetupUrl } from './repostack.js'

const link = document.querySelector('#new-token')
link.href = tokenSetupUrl({ owner: 'acme', repo: 'points' })
```

`tokenSetupUrl({ owner, repo })` returns a link to GitHub's new token
page with the name, description, owner and **Contents: Read and write**
filled in. GitHub cannot preselect a repository, so tell the user to pick
**Only select repositories** and choose the app's repo. If the owner is an
organization, it may need to approve the token before it works.

A fine-grained token can only reach repos owned by its own account or by
an organization the account belongs to. A collaborator on another
person's personal repo must use a classic token instead:
`https://github.com/settings/tokens/new?scopes=repo&description=<app-name>`
(`scopes=public_repo` for a public repo). `signIn` accepts both kinds.
The scaffold's sign-in form links to both.

```js
const identity = await client.auth.signIn(pastedToken)
```

| Call | What it does |
|---|---|
| `auth.signIn(token)` | Trims the token, checks it with GitHub, stores it, returns `{ login, name, avatarUrl }`. A rejected token throws `AuthError` and changes nothing |
| `auth.restore()` | Signs in again with the stored token. Returns the identity, or `null` if there is no token or GitHub rejects it (the token is then removed). Other failures, such as no network, throw and keep the token |
| `auth.signOut()` | Removes the token and ends the session |
| `auth.current()` | `{ identity, forge }` or `null` |
| `auth.subscribe(listener)` | Calls `listener(session or null)` after each sign-in, restore and sign-out; returns a function that stops it |

Call `restore()` once when the page loads. [html.md](html.md) has the
full page.

## Where the token lives

The token is kept in `sessionStorage` under `repostack.token`, so it is
gone when the tab closes, and it is sent only to `api.github.com`. Every
read and write uses it directly; there is no RepoStack server. An error
message that contains the token has it replaced with `[token]`.

## In `repostack dev`

The client is always signed in as your GitHub account, which
`repostack dev` reads with `gh api user`. If `gh` is not signed in it
falls back to `git config user.name` and prints a warning. `restore()`
signs in, and `signOut()` lasts until the page reloads. No token is
involved.

## What auth cannot do

- No anonymous users. Every user needs a GitHub account with access to
  the repo.
- No "Sign in with GitHub" button. A GitHub OAuth login needs a server
  to hold a client secret, and RepoStack has none.
- No users outside GitHub: no email and password, no magic links.
- No per-row or per-collection rules. Anyone who can write can write
  everything.
- No public read access to a private repo's data. The Pages site is
  public, but the data is only readable with a token.
- No private data in a public repo. Anyone can read it, with or without
  the app.
