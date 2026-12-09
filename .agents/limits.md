# Limits

RepoStack is a git repo used as a database by a small team. Check the app
the person wants against this list before you build it
([runbooks/new-app.md](runbooks/new-app.md) step 7 sends you here). If one of these
is a hard requirement, say so to the person and suggest the alternative
instead of working around it. Tell them before you build, not after.

## Cannot do

| Need | Why not | Use instead |
|---|---|---|
| Anonymous or public users writing | Every write is a commit by a GitHub account with write access | A form service or a hosted database |
| Sign-up with email or another login | Identity is the GitHub account behind the token | A hosted auth service |
| Listing the people who can use the app, in the app | RepoStack has no call for it, and GitHub lists collaborators only to accounts with write access or more | A login text input with suggestions from the logins in the rows ([data.md](data.md), "Users are GitHub logins") |
| Blocking a forbidden write per row or per collection | GitHub permissions are per repo: anyone with write can push any file, code included. Collection rules ([data.md](data.md), "Who can change a row") are checked in the browser and enforced after the push: the validate workflow reverts a forbidden push seconds later and opens an issue | Collection rules, if a forbidden row may exist for a few seconds and stay in history; for a hard rule, a separate app whose repo only that group can write, or a hosted database |
| Roles beyond GitHub's (approvers in one collection, organizers of one event) | RepoStack's only roles are GitHub's: read, triage, write, maintain, admin. Maintain needs an organization repo | Give the group the Maintain role and a `'maintain'` rule ([recipes.md](recipes.md), "Approval by a role"); for several groups, a separate app per group |
| People who must not see each other's entries (blind feedback, secret ballots) | Every account that can write can also read every row | A form service that only the owner reads. If the person accepts that it is not a lock, hide others' entries in the screen and say on the page that everyone with access can still read them |
| Telling a person something happened (email, chat, a push message) | Jobs have no secrets and only `contents: write`; nothing can send a message | Show it in the app (a job can write a summary row) and tell the person they need to open the app to see it |
| A server endpoint the page calls and waits on | There is no server; jobs run later in Actions | A serverless function host |
| Incoming webhooks from other systems | Nothing listens for HTTP | A serverless function host that writes to the repo |
| Real-time updates | Nothing pushes changes to the browser | Call `list()` again on a timer or a button |
| Search, joins, aggregates on the server | There are no queries; `list()` returns every row | Filter and sort in the browser; a job can write summary rows |
| Secrets in the browser | The site is static and public | Keep them out of the app |
| Secrets in jobs | The generated workflow passes only `GITHUB_TOKEN` | Not available in v1 |
| Sending email or payments | No server and no secrets | An outside service |
| File uploads | Rows are JSON; there is no file API | Store a link to the file elsewhere |
| Deleting data for good | Git keeps every version in history | Do not store personal data you may have to erase |
| Personal data about people outside the team (candidates, customers: names, emails, phones, HR or health notes) | Git history is permanent, everyone with read access reads every row, and a public repo shows it to the world | Store only an id from the system that owns the data (a recruiting or CRM system) and keep the details there. Notes about a person tied to that id are still personal data that git cannot erase: keep them short and factual, keep long notes in the owning system, and tell the person to check with whoever handles privacy before going live. Free text can still hold names; say so on the page |
| Public commercial sites | GitHub Pages terms forbid them | Another host |

## Size and speed

| Limit | Value | What happens past it |
|---|---|---|
| Rows per collection | A few thousand | `list()` returns every file in one request; it slows down and GitHub may time out |
| Writes | A few hundred per hour per user | GitHub rate limits return `ForgeError` "GitHub rate limit reached" |
| Concurrent writers | A handful | Each write retries up to 5 times on a moved head, then throws `HeadMismatchError` |
| Job start delay | Seconds to minutes | Cron runs can be late or skipped |
| Cron interval | Every 5 minutes at most | GitHub does not run shorter schedules |

The row and write numbers are estimates from GitHub's documented API
limits, not measurements.

## Things that are true and surprise people

- The Pages site is public even when the repo is private. Only the data
  needs a token. Everything in `app/` is on that public site, including
  any list of logins in the code.
- GitHub Pages on a private repo needs a paid plan (Pro for a personal
  account, Team or Enterprise for an organization). On the free plan the
  repo must be public, and then everyone on the internet can read the
  rows, the code and the whole history.
- Rows you add while trying the app in `repostack dev` stay on the local
  `dev-data` branch and are never pushed.
- Git history is permanent. A deleted row stays in history and anyone
  with read access can see it.
- Every write is a commit, so the `data` branch grows with every change.
- A user with write access can edit rows directly on GitHub. The validate
  workflow then checks the push and reverts it if it is invalid or breaks
  a collection rule.
- Reads are not cached. Each `list()` or `get()` asks GitHub.
- In the browser, writes by other users show up only after you read again.
