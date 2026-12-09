# The page (HTML and JavaScript)

An app is static files in `app/` that the browser runs as written: HTML,
CSS and JavaScript modules. No framework, no bundler, no build step. RepoStack
itself is one file next to the page, `app/repostack.js`, imported by
relative path.

## `app/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Points</title>
    <link rel="icon" href="data:," />
  </head>
  <body>
    <form id="sign-in" hidden>
      <input name="username" autocomplete="username" aria-hidden="true" tabindex="-1" style="position: absolute; width: 1px; height: 1px; opacity: 0" />
      <input name="token" type="password" autocomplete="current-password" aria-label="GitHub token" required />
      <label><input name="remember" type="checkbox" /> Keep me signed in on this device</label>
      <button>Sign in</button>
    </form>
    <main id="app" hidden>
      <form id="add-point">
        <input name="to" aria-label="Teammate (GitHub username)" required />
        <input name="amount" type="number" min="1" aria-label="Points" required />
        <input name="reason" aria-label="Reason" required />
        <button>Add</button>
      </form>
      <ul id="points"></ul>
    </main>
    <p id="status" role="status"></p>
    <script type="module">
      import { createClient } from './repostack.js'
      import config from './repostack.config.js'
      import { start } from './app.js'

      start(document, await createClient({ config }))
    </script>
  </body>
</html>
```

- Import RepoStack from `./repostack.js` and your own files the same
  way: a relative path with the `.js` extension. Never edit
  `app/repostack.js`; `.agents/runbooks/upgrade.md` replaces it.
- Other packages from npm do not work in the page, because nothing
  bundles them. Use what the browser has.
- The sign-in form has three fields. `token` is the GitHub token, marked
  `current-password` so the browser's password manager can save and fill
  it. `username` is hidden; `app.js` sets it to `<owner>/<repo>` so the
  saved token is filed under the app's repo. `remember` is "Keep me
  signed in", unticked by default. Read [auth.md](auth.md) ("Where the
  token lives") before you tick it for people.

## The client

`await createClient({ config })` returns `{ auth, db, mode, github }`. It reads
`./repostack-site.json` to decide where data lives: the local `dev-data`
branch under `repostack dev` (`mode: 'dev'`), or the GitHub repo the site
was deployed from (`mode: 'github'`). You do not pass the owner or repo.

`client.github` is `{ owner, repo, branch }` of the data repo in GitHub
mode, and `null` in dev mode or when only `connect` is given. Use it for
the token link: `if (client.github !== null) link.href = tokenSetupUrl(client.github)`
(see [auth.md](auth.md)).

Opening `index.html` as a file, or from another static server, fails with
`ForgeError` "could not load .../repostack-site.json". Use
`node repostack.mjs dev`.

Two options replace the site file:

- `github: { owner, repo, branch }` points the client at a repo
  directly. `branch` defaults to `data`.
- `connect: (token) => forge` replaces GitHub entirely. With
  `createMemoryStore` it gives a demo or test page with no network; any
  token signs in as the account you open, and rows vanish on reload.

```js
import { createClient, createMemoryStore } from './repostack.js'
import config from './repostack.config.js'

const store = createMemoryStore()
export const demo = await createClient({ config, connect: () => store.open({ login: 'demo' }) })
```

## `app/app.js`

The pattern: sign in, take one `db` from the client, subscribe to it,
and redraw from `list()` after every write.

```js file=app/app.js
import { ConflictError, PermissionError, ValidationError } from './repostack.js'

const describe = (error) => {
  if (error instanceof ValidationError) return error.issues.map((issue) => issue.message).join(', ')
  if (error instanceof ConflictError) return 'Someone else changed this. The list is up to date now.'
  if (error instanceof PermissionError) return `Not allowed: ${error.message}`
  return error.message
}

export function start(page, client) {
  const signIn = page.querySelector('#sign-in')
  const app = page.querySelector('#app')
  const form = page.querySelector('#add-point')
  const list = page.querySelector('#points')
  const status = page.querySelector('#status')
  let db = null

  if (client.github !== null) signIn.elements.username.value = `${client.github.owner}/${client.github.repo}`

  const show = (message) => {
    status.textContent = message
  }

  const offerToPasswordManager = async (token) => {
    if (!('PasswordCredential' in window)) return
    try {
      await navigator.credentials.store(new PasswordCredential({ id: signIn.elements.username.value, password: token }))
    } catch {}
  }

  const render = async () => {
    try {
      const rows = await db.points.list()
      list.replaceChildren(
        ...rows.map((row) => {
          const item = page.createElement('li')
          item.textContent = `${row.to} +${row.amount} for ${row.reason} (from ${row.createdBy})`
          return item
        }),
      )
    } catch (error) {
      show(describe(error))
    }
  }

  client.auth.subscribe((session) => {
    signIn.hidden = session !== null
    app.hidden = session === null
    db = session ? client.db() : null
    if (db) {
      db.subscribe(render)
      render()
    }
  })

  signIn.addEventListener('submit', async (event) => {
    event.preventDefault()
    show('Signing in…')
    try {
      const token = signIn.elements.token.value.trim()
      await client.auth.signIn(token, { remember: signIn.elements.remember.checked })
      show('')
      offerToPasswordManager(token)
    } catch (error) {
      show(describe(error))
    }
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const button = form.querySelector('button')
    button.disabled = true
    show('Saving…')
    try {
      await db.points.create({
        to: form.elements.to.value.trim(),
        amount: Number(form.elements.amount.value),
        reason: form.elements.reason.value,
      })
      form.reset()
      show('')
    } catch (error) {
      show(describe(error))
    } finally {
      button.disabled = false
    }
  })

  client.auth.restore().then(
    (identity) => {
      if (identity === null) signIn.hidden = false
    },
    (error) => {
      show(describe(error))
      signIn.hidden = false
    },
  )
}
```

```js file=app/repostack.config.js
import { z, collection, defineConfig } from './repostack.js'

export default defineConfig({
  collections: {
    points: collection(
      z.object({
        to: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/, 'must be a GitHub username'),
        amount: z.number().int().min(1),
        reason: z.string().max(200),
      }),
    ),
  },
})
```

`to` is the teammate's GitHub login: a user is always a login (see
[data.md](data.md), "Users are GitHub logins"). `describe` shows each
`issue.message`, which starts with the field (`to: must be a GitHub username`);
[data.md](data.md) ("Validation") shows how to swap in a label.

## Rules for the page

- Everything in `app/` is published on a public site, even when the repo
  is private. Never put tokens, personal data or secrets in it, and know
  that a list of logins in the code (who are the leads) is public too.
- `client.db()` returns the same `db` for the whole session, so one
  `db.subscribe` hears every write this tab makes. After a sign-out and
  a new sign-in it returns a new `db`; subscribe again, as `app.js` does.
- `db.subscribe` fires after your own writes only. To see other users'
  writes, call `list()` again: on a button, on `visibilitychange`, or on
  a timer of a minute or more. Every `list()` is a GitHub API call.
- Draw row values with `textContent`, never `innerHTML`. Rows are written
  by other people.
- Form values are strings. Convert them (`Number(...)`, `=== 'on'`)
  before writing, or the schema rejects them.
- Show that a write is in progress. A write makes several GitHub API
  calls in a row, so it is not instant.
- When a collection has rules ([data.md](data.md), "Who can change a
  row"), hide the buttons a person cannot use with
  `await db.<collection>.can(action, row)`. A write that breaks a rule
  throws `PermissionError`.
- Writes can fail after you show them. Catch every write and show the
  error. [recipes.md](recipes.md) has an instant add that rolls back.

## Signed-in user

`client.auth.current()` is `{ identity, forge }` or `null`, where
`identity` is `{ login, name, avatarUrl }` from GitHub. Compare
`identity.login` with a row's `createdBy` to mark the user's own rows.
See [auth.md](auth.md) for the sign-in calls and the token link.

## Check your work

An app has no test runner and needs none. Do not add one or any other
dependency. Check a change with what the project already has, from the
app's folder:

1. Syntax: `node --check app/app.js`, and the same for every other `.js`
   file you wrote. It does not catch a wrong collection or property
   name.
2. Collection names: [runbooks/new-app.md](runbooks/new-app.md) step 10
   has a command that lists every `db.<name>` in `app/` and
   `functions/`, and every change job, whose collection is not in the
   config.
3. Logic: keep sums, dates and filters in their own module that takes
   rows and returns values, like `leaderboard` in
   [recipes.md](recipes.md), and run it in Node with sample rows:
   `node --input-type=module -e "import { leaderboard } from './app/leaderboard.js'; console.log(leaderboard([{ to: 'Dana', amount: 2 }, { to: 'dana', amount: 3 }]))"`
   prints `[ { login: 'dana', total: 5 } ]`.
4. The page: `node repostack.mjs dev --port 0` in the background, then use
   it as the person would. You are signed in as your GitHub account, so
   the sign-in form is skipped. Add, change and delete rows, and submit
   a bad value to see its message: one the HTML input accepts but the
   schema rejects, because the browser blocks values that break the
   input's own limits (`required`, `maxlength`) before your code runs. Rows you add go to the local
   `dev-data` branch and never reach the live app. If you can drive a
   browser, do it yourself. If not, use happy-dom from a scratch folder
   outside the app (never install it in the app):

   ```sh
   mkdir ../<app-name>-check && cd ../<app-name>-check
   npm init -y && npm pkg set type=module && npm install happy-dom
   ```

   `check.mjs`, run with `node check.mjs <url>`, loads the real page,
   fills the scaffold's note form and prints what
   the page shows. Change the selectors to your screens:

   ```js
   import { Browser } from 'happy-dom'

   const local = (url) => url.startsWith('http://127.0.0.1')
   const browser = new Browser({
     settings: {
       enableJavaScriptEvaluation: true,
       suppressInsecureJavaScriptEnvironmentWarning: true,
       fetch: { interceptor: { beforeAsyncRequest: async ({ request }) => (local(request.url) ? undefined : new Response('blocked', { status: 599 })) } },
     },
   })
   const page = browser.newPage()
   await page.goto(process.argv[2])
   await page.waitUntilComplete()
   const document = page.mainFrame.document
   const settle = () => new Promise((resolve) => setTimeout(resolve, 1000))
   const show = (label) => console.log(`${label}:`, document.querySelector('main').textContent.replace(/\s+/g, ' ').trim(), '| status:', document.querySelector('#status').textContent)

   await settle()
   show('loaded')
   const form = document.querySelector('#add-note')
   form.elements.text.value = 'hello from the check'
   form.requestSubmit()
   await settle()
   show('after add')
   console.log(page.virtualConsolePrinter.readAsString())
   await browser.close()
   ```

   happy-dom is not a browser: it has no layout or CSS. Ask the person
   to look at the page too.
5. The data: every write in dev is a commit on `dev-data`.
   `git log --oneline -5 dev-data` and
   `git show dev-data:data/<collection>/<id>.json` show what was stored.
   [deploy.md](deploy.md) "The dev bridge" lists the calls you can make
   with `curl`. `node repostack.mjs validate` checks the real rows on `data`
   against the config; run it after each schema change.
6. Other people: start a second server as them,
   `node repostack.mjs dev --port 0 --as <login>`, and use the app there. Both
   servers share `dev-data`, so each sees the other's rows after a
   reload. `node repostack.mjs validate --branch dev-data` checks those rows
   against the config.

A job does not run on this machine (`functions run` works only in
Actions). Check its logic as in point 3, then run it on GitHub with
`gh workflow run` ([runbooks/jobs.md](runbooks/jobs.md) step 5).
