# Troubleshooting

Every error RepoStack throws is one of six classes exported from
`repostack`. All extend `RepoStackError`, which has a `code` string. Check
with `instanceof`, not by matching messages.

```js
import { AuthError, ConflictError, ForgeError, HeadMismatchError, PermissionError, ValidationError } from './repostack.js'

export const explain = (error) => {
  if (error instanceof ValidationError) return error.issues.map((issue) => issue.message).join('; ')
  if (error instanceof PermissionError) return error.message
  if (error instanceof ConflictError) return 'Someone else changed this. Reload and try again.'
  if (error instanceof HeadMismatchError) return 'Too many people are saving at once. Try again.'
  if (error instanceof AuthError) return 'Please sign in again.'
  if (error instanceof ForgeError) return error.message
  return String(error)
}
```

For failures while setting up or publishing an app (`gh`, Pages, the
first push), see [runbooks/troubleshoot.md](runbooks/troubleshoot.md).

## `ValidationError` (`code: 'validation'`)

`error.issues` is a list of `{ path, message }`. Nothing was written.
`path` is the row file, and `message` starts with the field when one
field is wrong (`to: must be a GitHub username`). Show `issue.message`,
not `error.message`, which repeats every path. [data.md](data.md)
("Validation") shows how to put a label in place of the field.

| Message or path | Cause | Fix |
|---|---|---|
| `data/points/<id>.json` with `amount: Expected number, received string` | Input to `create`, `update` or `batch` does not match the schema | Fix the input; show `issue.message` to the user |
| Same path, `Unrecognized key(s) in object` | A field that is not in the schema | Add it to the schema or drop it |
| From `list()` or `get()`, naming a file | A stored row is invalid: someone edited the `data` branch by hand, or the schema changed | Fix or delete the file on the `data` branch, or make the schema accept the old rows |
| From `update()` of a row that is already invalid | `update` parses the stored row first | Fix the file on the `data` branch |
| `row id must use only letters, digits, dashes and underscores` | An id with `/`, `.` or a space | Use the `id` from a row |
| `id: "<id>" does not match the file name "<name>"`, `createdAt: must be an ISO 8601 UTC timestamp ...`, `<field>: missing` | A row file written by hand breaks a row rule | Fix the file: [data.md](data.md), "Rows written by hand" |
| `unknown collection "<name>", it is not declared in the config` or `not a row file, expected data/<collection>/<id>.json` | A file under `data/` that is not a row of a defined collection | Move or delete the file, or add the collection to the config |
| `createdBy: "<login>" is not the GitHub user who pushed this row` | In the validate workflow's issue: a new row names someone other than the pusher | Push rows only with your own login as `createdBy` |
| `only a maintainer can add rows to <collection>; "<login>" has the write role`, `only the row's creator ("<login>") or a maintainer can change <collection>/<id>; ...` | In the validate workflow's issue: the push broke a collection rule, so it was reverted. The same text as a `PermissionError` in the app | Make the change as someone the rule allows, or change the rule in `app/repostack.config.js` ([data.md](data.md), "Who can change a row") |
| `collections.<name>` with `unknown rule "<key>"` or `rule <action> must be one of ...` | The second argument to `collection` has a key other than `create`, `update`, `delete`, or a value the action does not take | Fix the rules: [data.md](data.md), "Who can change a row" |
| `collections.<name>` | Bad collection name, a schema declaring `id`, `createdAt`, `createdBy` or `updatedAt`, or a collection named `batch` or `subscribe` | Rename or remove the field |
| A file in `functions/`, `default export must be defineFunction(...)` | A file in `functions/` that is not a function | Move it out of `functions/` |
| `functions/<name>`, cron or collection message | Cron is not five fields, or `change` names an unknown collection | Fix `on` and run `repostack functions sync` |

Changing a schema does not change stored rows. If you add a required
field, old rows fail validation on read. Add new fields as `.optional()`,
or update every row in one `db.batch`.

## `PermissionError` (`code: 'permission'`)

A collection rule does not let the signed-in user make this write
([data.md](data.md), "Who can change a row"). Nothing was written; in a
`db.batch`, none of the writes were. `error.message` names the rule and
the user's role, for example
`only the row's creator ("dana") or a maintainer can change notes/<id>; "omer" has the write role`.
Show it. `error.collection`, `error.id` and `error.action` (`'create'`,
`'update'` or `'delete'`) say which write. Use `can()` to hide the
button next time. If the user should be allowed, the repo owner gives
them the role (Maintain needs an organization repo,
[runbooks/share.md](runbooks/share.md)), or you change the rule.

## `ConflictError` (`code: 'conflict'`)

Another write changed or deleted the same row between your read and your
write. `error.collection`, `error.id` and `error.current` (the row now, or
`null` if deleted) say which. Also thrown by `update` or `delete` of an id
that does not exist, with `current` `null`. Show `current` and let the
user redo the change. Do not retry blindly; that would overwrite their
work.

## `HeadMismatchError` (`code: 'head_mismatch'`)

Five attempts in a row lost the race to other writes, even though none of
them touched your rows. Too many writers at once. Retry after a few
seconds. If it keeps happening, the app writes more than RepoStack is
built for (see [limits.md](limits.md)).

## `AuthError` (`code: 'auth'`)

| Message | Cause | Fix |
|---|---|---|
| `GitHub did not accept the token` | `signIn` with a wrong, expired or revoked token | Create a new token with `tokenSetupUrl` |
| `GitHub rejected the token; sign in again` | The token expired or was revoked while signed in | Call `client.auth.signOut()` and show sign-in |
| `sign in before using the database` | `client.db()` while signed out | Wait for `restore()` or `signIn()` first |

## `ForgeError` (`code: 'forge'`)

Anything between RepoStack and where the data lives. The message says
what to do.

| Message starts with | Cause | Fix |
|---|---|---|
| `repository ... was not found or the token has no access` | Wrong owner or repo, or the token does not include the repo | Recreate the token with the repo selected; check the user has access |
| `GitHub refused the request` | The token or account cannot write | Give the token Contents: Read and write; give the user write access |
| `GitHub rejected the request:` | GitHub refused a read or write, usually for the same reason | Same as above |
| `branch "data" was not found` | The repo has no `data` branch yet | Run `node repostack.mjs init-data` (see [deploy.md](deploy.md)) |
| `GitHub rate limit reached` | Too many API calls by this user | Wait the time in the message |
| `could not reach GitHub` | No network | Retry |
| `GitHub is unavailable` | GitHub returned 5xx | Retry later |
| `could not load .../repostack-site.json` | The page was opened as a file or from another server | Use `repostack dev` locally; publish with `repostack deploy` |
| `repostack dev bridge unreachable` | The dev server stopped | Start `node repostack.mjs dev` again |
| `git ... failed:` | A git command failed in `repostack dev` | Read git's message in the error |

## Not an exception

| Symptom | Cause | Fix |
|---|---|---|
| A GitHub issue "RepoStack: the scheduled check of the data branch failed" | Rows on `data` are invalid, or someone changed, deleted or added a `repostack-*.yml` workflow on `data` | Read the issue. Fix the rows; put the workflows back with `node repostack.mjs functions sync && git push origin data`; `git log data -- .github/workflows` shows who changed them. Close the issue |
| A GitHub issue "RepoStack: invalid data pushed to data" | Someone pushed invalid rows or rows with a forged `createdBy`; the push was reverted | Read the issue; fix the rows and push again |
| Other users' changes do not appear | Nothing pushes updates to the browser | Call `list()` again |
| A function never ran | `functions sync` not run, or not pushed | See [functions.md](functions.md) |
| Every function fails at load | One file in `functions/` is not a valid function | Read the run log; move or fix that file |
