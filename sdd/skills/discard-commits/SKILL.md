---
name: discard-commits
description: Discard uncommitted changes (no arguments) or undo commits (soft, hard, or revert when pushed), with their local side effects such as migrations, config, dependencies and generated data. Reports first, acts after approval.
argument-hint: "[<count> | <commit> | <range>] [--soft | --hard] [--dry-run]"
disable-model-invocation: true
---

# Discard Commits

## Arguments

- No arguments: the targets are all staged, unstaged and untracked changes. Keep commits and ignored files. If the tree is clean, say so and stop.
- `<count> | <commit> | <range>`: the targets are the last N commits, a commit and everything after it, or the range.
- `--soft` keeps the commits' changes staged; `--hard` removes them. A target without a mode, or a mode without a target: ask.
- `--dry-run`: stop after the report.

## Rules

- Change nothing before approval, even under `/afk`.
- Never force-push. For pushed commits or ones not at the branch tip, offer `git revert` (newest first) or stop.
- Act only on the local environment, confirmed from config; for shared or deployed ones, only report the steps.
- Undo only what the targets caused: no `git clean`, no dropping a whole database or volume.
- Never print secret values, only key names.
- If a step fails, stop before the next one and report the state and how to recover.
- Ask one question at a time: 2-3 options, the recommended one first with a one-line reason based on what you found. Recommend the option that loses the least. Never choose for the user.

## Workflow

### 1. Inspect (read-only)

List the targets (commits with hash, author, date, subject; or every file). For commits, also check: pushed, merge commits, other branches or tags containing them, uncommitted work.

### 2. Detect side effects

From the diff **and** the actual local state:

| Area | Undo |
| --- | --- |
| Database: migrations, schema, seeds (check which are applied) | downgrade to before the targets |
| Config: `.env*`, settings, ignored local copies | restore, add or delete keys |
| Dependencies and runtime versions | reinstall from the restored lockfile, remove leftovers |
| Generated data: codegen, builds, caches, records, uploads | delete or regenerate |
| Local services: containers, volumes, queues, indexes, cron | stop, remove or rebuild |
| Submodules, Git hooks, LFS | resync |
| External: tags, packages, deployments, webhooks | report only |

### 3. Report and plan

Table: *Area | Evidence | Current state | Action | Data loss? | Reversible?* Mark unconfirmed items "Verify manually". Show the commands in order, the backups and what will not be undone.

- Propose undoing all side effects; with `--soft`, keep them and let the user pick.
- Missing downgrades, data loss, or migrations outside the targets: offer options, each needs explicit approval.
- Reverting a pushed migration: keep its file and add a new one that reverses it.

### 4. Execute, in order

1. Back up: `git branch backup/discard-<timestamp>` (stay on the current branch; the discard happens there), affected data, ignored config files; with a commit target, also stash uncommitted work (including untracked).
2. Undo side effects that need the current code (downgrades, service teardown), **before** the code disappears.
3. With a commit target, run the approved `reset` or `revert`; otherwise `git stash push --include-untracked` and keep the stash.
4. Restore config, dependencies, generated files and services.
5. With a commit target, restore the stash; report conflicts, never discard to resolve them.

### 5. Verify and report

Check Git status and log, migration status, dependency install, tests or app start. Report what was undone, what remains, and how to restore each backup. Keep backups; do not push.