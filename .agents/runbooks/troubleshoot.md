# Troubleshoot

Use this when a step in another runbook fails. Find the symptom, run the
command that confirms the cause, apply the fix, then go back to the step
that failed. Follow the marks and rules in [new-app.md](new-app.md) ("How to follow
this runbook"); a fix that changes GitHub or needs the person says so.

## Tools and sign-in

| Symptom | Confirm | Fix |
|---|---|---|
| `node: command not found`, or Node older than 20 | `node --version` | [new-app.md](new-app.md) step 1 |
| `git: command not found` | `git --version` | [new-app.md](new-app.md) step 2 |
| `gh: command not found` | `gh --version` | [new-app.md](new-app.md) step 3 |
| `gh` says you are not logged in, or `gh auth status` exits 1 | `gh auth status --hostname github.com` | [new-app.md](new-app.md) step 5 (needs the person) |
| A push is refused with a message about the `workflow` scope | `gh api --include user` shows `X-Oauth-Scopes` without `workflow` | `gh auth refresh --hostname github.com --scopes workflow` (the person approves in the browser), then push again |
| `git push` asks for a username or password, or gets 403 | `git config --get-all credential.https://github.com.helper` prints nothing | `gh auth setup-git`, then push again |
| `Author identity unknown` or `Please tell me who you are` | `git config user.name` and `git config user.email` | [new-app.md](new-app.md) step 6 |

## Creating the project

| Symptom | Confirm | Fix |
|---|---|---|
| `gh repo create` says the name already exists | `gh repo view <owner>/<app-name>` | Pick another name with the person. Never reuse or delete the existing repo |
| `gh repo create` says the template is not found | `gh repo view guyiluz/repostack-app` | The person's account cannot see the template repo; ask them to check they are signed in to the right account |
| The clone is empty or has no `app/` | `git log --oneline -1 origin/main` | GitHub was still copying the template. `git pull origin main` |
| `Cannot find module .../repostack.mjs` or `app/repostack.js not found` | `ls repostack.mjs app/repostack.js` | Run commands from the project folder. If a file is gone, follow [upgrade.md](upgrade.md) to get it back |

## Running on this machine

| Symptom | Confirm | Fix |
|---|---|---|
| `repostack dev` refuses to start because `dev-data` is checked out | `git worktree list` | Commit the rows you wrote there, then `git worktree remove <folder>`; or `git switch main` if `dev-data` is checked out in the project itself |
| `functions sync` refuses because `data` is checked out | `git worktree list` | Finish the work in that folder ([data.md](data.md) step 3), then `git worktree remove <folder>`; or `git switch main` |
| `repostack dev` says the port is already in use | The message names the port | `node repostack.mjs dev --port 5174`, or stop the other server |
| `repostack dev` says `cannot tell who you are`, or warns that `gh api user` failed | `gh auth status --hostname github.com` | [new-app.md](new-app.md) step 5 (needs the person), then start `repostack dev` again |
| A command says the data branch is missing | `git branch --list data` | `node repostack.mjs init-data`, or `git fetch origin data:data` if GitHub already has it |
| The page is blank or shows an error in dev | Open the browser console; `node --check app/app.js` | Fix the reported file and line. Every import in `app/` is a relative path with `.js`, or `repostack` |
| `repostack validate` lists rows | The output names each file and field | [data.md](data.md) step 3 for the rows, or [change-app.md](change-app.md) step 3 for the schema |

## Creating the repo and publishing

| Symptom | Confirm | Fix |
|---|---|---|
| `gh repo create` says the name already exists | `gh repo view <owner>/<app-name> --json url` | Ask the person for another name. Never reuse or delete the existing repo |
| `gh repo create` is refused for an organization | `gh api user/memberships/orgs/<owner> --jq .role` | The organization does not let this account create repos. Ask the person: an owner creates it, or use their personal account |
| `git push` is refused as non-fast-forward | `git fetch origin` then `git status` | Someone pushed first. For `main`: `git pull --no-rebase origin main`, then push. For `data`: [data.md](data.md) step 4. Never force |
| `repostack deploy` says it cannot read the owner and repo | `git remote get-url origin` | The `origin` remote must be the GitHub repo: `git remote add origin https://github.com/<owner>/<app-name>.git` if it is missing |
| `repostack deploy` is refused as non-fast-forward | `git ls-remote origin gh-pages` | Another deploy landed first. Run `node repostack.mjs deploy` again |
| `functions sync` reports a name, cron or collection problem | The message names the file | Fix `functions/<name>.js` ([jobs.md](jobs.md) step 2) and run it again |

## GitHub Pages

| Symptom | Confirm | Fix |
|---|---|---|
| Turning on Pages fails because the site already exists | `gh api repos/{owner}/{repo}/pages --jq .source` | `gh api --method PUT repos/{owner}/{repo}/pages -f "source[branch]=gh-pages" -f "source[path]=/"` |
| Turning on Pages fails with a plan or upgrade message | `gh repo view --json visibility` says `PRIVATE` | Pages on a private repo needs GitHub Pro (personal) or Team or Enterprise (organization). Ask the person: upgrade, or make the repo public so anyone can read the data. Never make it public without their clear yes |
| A push, `deploy` or `functions sync` fails with `push declined due to repository rule violations` | `gh api repos/{owner}/{repo}/collaborators/$(gh api user --jq .login)/permission --jq .role_name` | Only admins can push to `main` and `gh-pages` ([new-app.md](new-app.md) step 17). Ask an admin to run the command, or to make the person an admin. Never delete the ruleset to get past it |
| Turning on Pages fails with 403 or 404 | `gh repo view --json viewerPermission` | Needs admin on the repo. Ask an owner to run [new-app.md](new-app.md) step 15 |
| Pages status stays `building` for more than 10 minutes, or is `errored` | `gh api repos/{owner}/{repo}/pages/builds/latest --jq .error.message` | Deploy again (`node repostack.mjs deploy`); if the error repeats, show the message to the person |
| The site URL gives 404 | `gh api repos/{owner}/{repo}/pages --jq .source.branch` and `git ls-remote origin gh-pages` | The source must be `gh-pages` and the branch must exist. Deploy, then wait for `built` |
| The site loads but says it cannot find `repostack.js` or the site settings | `git ls-remote origin gh-pages` | Deploy with `node repostack.mjs deploy`; never publish `app/` another way |

## Signing in to the app

| Symptom | Confirm | Fix |
|---|---|---|
| "GitHub did not accept the token" | Ask the person when the token was made and for which repo | The token expired, was revoked, or was not given this repo. Make a new one ([new-app.md](new-app.md) step 18) |
| Sign-in fails for a member of an organization | The token page on github.com shows the token as pending | An organization admin must approve the token in the organization settings. `gh api "orgs/<owner>/members?role=admin" --jq '.[].login'` lists the admins to ask |
| Sign-in fails for a collaborator on a personal-account repo | `gh repo view --json isInOrganization` prints `false` | Fine-grained tokens cannot reach a repo where you are only a collaborator. Use a classic token with the `repo` scope ([share.md](share.md) step 4) |
| Sign-in fails for a new teammate | `gh api repos/{owner}/{repo}/invitations --jq '.[].invitee.login'` lists them | They have not accepted the invitation yet. Ask them to accept it |
| The organization is missing from the token page's "Resource owner" list | Ask the person to check the list | The organization blocks fine-grained tokens. Ask its admin to allow them, or use a classic token with the `repo` scope |

## Using the app

| Symptom | Confirm | Fix |
|---|---|---|
| Every save fails for one person, reading works | `gh api repos/{owner}/{repo}/collaborators/<login>/permission --jq .permission` prints `read` | Give write if the person wants that ([share.md](share.md) step 2) |
| "Someone else changed this" (`ConflictError`) | The app shows the other version | Expected when two people edit one row. Reload and redo the edit |
| Rows disappeared right after a push | `gh issue list --state open --search "RepoStack invalid data"` | The validate workflow undid the push. [data.md](data.md) step 6 |
| A job did not run | `gh run list --limit 10` | Push `main` and `data` after `functions sync` ([jobs.md](jobs.md) step 4). Cron runs can be late or skipped; `gh workflow run repostack-fn-<name>.yml` starts it now |
| A job run failed | `gh run view <run-id> --log-failed` | Fix the job ([jobs.md](jobs.md)). `Cannot find package` means the job imports an npm package: jobs import only `../app/repostack.js`, their own files and `node:` modules |
| No workflow runs at all | `gh api repos/{owner}/{repo}/actions/permissions --jq .enabled` prints `false` | Actions is turned off for the repo or the organization. Ask the person to turn it on in the repo settings, or ask an organization admin |
