# RepoStack app

A RepoStack app: plain HTML and JavaScript on GitHub Pages, with its data,
sign-in and background jobs in this GitHub repo. No build step and nothing
to install besides Node.js, git and the GitHub CLI.

## Develop

```bash
node repostack.mjs dev
```

Rows you add here go to the local `dev-data` git branch and are never
published.

## Publish

Ask your AI coding agent to follow `.agents/runbooks/new-app.md`, or
follow it yourself. It publishes the data branch and the site, and turns
on GitHub Pages.

`AGENTS.md` explains the code to AI coding agents and to people.
