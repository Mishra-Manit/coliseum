---
description: Review the diff on the current branch against main and open a PR against main.
allowed-tools: [Bash, Read, Agent]
---

You are preparing and opening a pull request for the current branch against `main`. Only run this when the user asked for a PR; the user commits their own work, so stop and ask if the working tree is dirty.

## Step 1 — Gather context

Run these in parallel:
1. `git branch --show-current` — current branch name (features use `manit/<description>`)
2. `git log main..HEAD --oneline` — commits being proposed
3. `git diff main...HEAD` — full diff against main
4. `git status` — confirm working tree is clean

## Step 2 — Summarize the changes

Read the diff carefully. Identify:
- What area is affected (collector, agent, Kalshi client, schema, tooling)
- What changed (new behavior, bug fix, refactor, etc.)
- Whether the change touches order placement, mode, or limits, or needs a migration the user must run

## Step 3 — Derive the PR title and body

**Title format:** conventional commit, `feat(area): short description`, under 72 characters.

**Body format:**

```
## Summary
- <bullet 1>
- <bullet 2>

## What Changed
- <file or area>: <what and why>

## Trading Impact
<If order placement, mode, or limits changed: describe it and the mode tested in. Otherwise: "None.">

## Migration
<If schema.ts changed: the user runs `bun run db:generate` / `db:migrate`; list the steps. Otherwise: "None.">

## Test Plan
- [ ] <step 1>
- [ ] <step 2>
```

Do not include plan docs from `plans/` in the PR.

## Step 4 — Push and open the PR

1. Push the branch explicitly: `git push -u origin <branch>`
2. Open the PR against `main`:

```bash
gh pr create --base main --title "<title>" --body "<body>"
```

3. Read `gh pr checks` and confirm the gating jobs actually executed; a skipped job is not a passing job.

Return the PR URL when done.
