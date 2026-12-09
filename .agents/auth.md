# Auth

A user signs in by pasting a GitHub personal access token: a
fine-grained one, or a classic one where fine-grained tokens cannot
reach the repo (below).
The app acts as that GitHub account. What the account can do in the repo
is what it can do in the app. There is no user table: roles are GitHub's
repository roles (read, triage, write, maintain, admin).

## Who can do what

| Repo access of the token's account | In the app |
|---|---|
| None, private repo | Sign-in works, but every read fails with `ForgeError` |
| None, public repo | Same as Read: every GitHub account can read a public repo |
| Read | `list` and `get` work; writes fail with `ForgeError` |
| Write | Everything the collection's rules allow ([data.md](data.md), "Who can change a row") |
| Maintain, Admin | Also what rules keep for maintainers or admins |

The token itself must also allow it: **Repository access** must include
the app's repo, and **Contents** must be **Read and write**. A token never
gets more than its account has. Give people access with the repo's collaborator or
team settings; [runbooks/share.md](runbooks/share.md) has the commands.

Write access to the repo is write access to every file in it. Two
things narrow it:

- Rules per collection, like "only the creator changes a row" or "only
  maintainers add approvals" ([data.md](data.md), "Who can change a
  row"). The app refuses a write that breaks one with `PermissionError`.
  Someone who pushes around the app gets the push reverted by the
  validate workflow seconds later, with an issue naming them.
- The branch rulesets from [runbooks/new-app.md](runbooks/new-app.md)
  step 17: only admins can push the app's code, and nobody else can
  delete or rewrite the `data` history.

Neither stops a bad push from happening, only from staying. Treat the
app as a tool for a team, not for strangers.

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
const identity = await client.auth.signIn(pastedToken, { remember: rememberBox.checked })
```

| Call | What it does |
|---|---|
| `auth.signIn(token, { remember })` | Trims the token, checks it with GitHub, stores it for this tab, returns `{ login, name, avatarUrl }`. `remember: true` also keeps it on this device; without it, a token kept earlier is removed. A rejected token throws `AuthError` and changes nothing |
| `auth.restore()` | Signs in again with the stored token: this tab's first, then the one kept on this device. Returns the identity, or `null` if there is no token or GitHub rejects it (the token is then removed from both). Other failures, such as no network, throw and keep the token |
| `auth.signOut()` | Removes the token from the tab and the device and ends the session |
| `auth.current()` | `{ identity, forge }` or `null` |
| `auth.subscribe(listener)` | Calls `listener(session or null)` after each sign-in, restore and sign-out; returns a function that stops it |

Call `restore()` once when the page loads. [html.md](html.md) has the
full page.

## Where the token lives

The token is sent only to `api.github.com`. Every read and write uses it
directly; there is no RepoStack server. An error message that contains
the token has it replaced with `[token]`.

The browser keeps it under the key `repostack.token:<owner>/<repo>`
(`repostack.token` when the client has only `connect`):

| Sign-in | Kept in | Gone when |
|---|---|---|
| Default | `sessionStorage` | The tab closes, Sign out, or GitHub rejects it |
| "Keep me signed in on this device" ticked (`remember: true`) | `sessionStorage` and `localStorage` | Sign out, GitHub rejects it, or the person clears site data |

### Before you offer "Keep me signed in"

Every Pages site of one owner is served from `<owner>.github.io`. They
share one origin, so they share one `localStorage`. JavaScript from any
other Pages site of that owner can read a kept token. The key per repo
stops two apps from picking up each other's token by accident. It does
not stop a page that goes looking for it. The tab copy has the same risk
on a smaller scale: a page of that origin opened in the same tab can
read it.

- Tick it only when the owner controls every Pages site under that
  account or organization.
- Or give the app a custom domain. Then it has an origin of its own.
- Ask people to use a fine-grained token limited to the app's repo, with
  an expiry. A stolen token then reaches one repo for a limited time.
- Sign out removes the kept token. If a device is lost, delete the token
  on GitHub at `https://github.com/settings/personal-access-tokens`.

### The browser's password manager

The sign-in form marks the token field `autocomplete="current-password"`
and has a hidden `username` field that `app.js` sets to `<owner>/<repo>`.
Browsers that save passwords offer to save the token and fill it next
time. Where the browser has `PasswordCredential` (Chrome, Edge), `app.js`
also calls `navigator.credentials.store` after a sign-in; if the person
says no, or the call fails, sign-in goes on. The password manager files
the token under `<owner>.github.io`, so it may offer it on the owner's
other Pages sites too. The username tells the person which repo it is
for. Nothing is kept in `localStorage` this way.

## In `repostack dev`

The client is always signed in as your GitHub account, which
`repostack dev` reads with `gh api user`. If `gh` is not signed in it
falls back to `git config user.name` and prints a warning. `restore()`
signs in, and `signOut()` lasts until the page reloads. No token is
involved.

## What auth cannot do

- No anonymous users. Every user needs a GitHub account with access to
  the repo.
- No "Sign in with GitHub" button. GitHub's OAuth token endpoints do not
  answer requests from a web page (no CORS), and the web flow needs a
  client secret. Both need a server, and RepoStack has none.
- No users outside GitHub: no email and password, no magic links.
- No per-row or per-collection rules. Anyone who can write can write
  everything.
- No public read access to a private repo's data. The Pages site is
  public, but the data is only readable with a token.
- No private data in a public repo. Anyone can read it, with or without
  the app.
