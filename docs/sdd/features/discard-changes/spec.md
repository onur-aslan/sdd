# Feature: Discard uncommitted changes or undo commits with side-effect rollback

## Overview
The `discard-commits` skill discards uncommitted changes or undoes commits while detecting and rolling back local side effects. It inspects read-only, presents a plan table, waits for approval, creates a backup branch, undoes side effects and code changes in order, restores files and services, and verifies the result. It supports soft or hard modes and a dry run, never force-pushes, and acts only on the local environment.

## Specs

### Arguments and Targets

**SP-1 — The skill is named `discard-commits`, is explicitly invoked only, and accepts `[<count> | <commit> | <range>] [--soft | --hard] [--dry-run]`.**

**SP-2 — With no arguments, the targets are all staged, unstaged, and untracked changes; commits and ignored files are kept. If the tree is clean, the skill says so and stops.**

**SP-3 — `count` targets the last N commits, `<commit>` targets that commit and everything after it, and `<range>` targets the range.**

**SP-4 — `--soft` keeps the commits' changes staged and `--hard` removes them; a target without a mode or a mode without a target triggers a question.**

**SP-5 — `--dry-run` stops after the report and changes nothing.**

### Safety Rules

**SP-6 — Nothing is changed before approval, even under `/afk`.**

**SP-7 — The skill acts only on the local environment confirmed from config; for shared or deployed environments it only reports the required steps.**

**SP-8 — The skill never force-pushes; for pushed commits or commits not at the branch tip it offers `git revert` (newest first) or stops.**

**SP-9 — The skill undoes only what the targets caused, avoiding `git clean` and never dropping a whole database or volume, and never prints secret values, only key names.**

**SP-10 — If a step fails, the skill stops before the next step and reports the state and how to recover.**

**SP-11 — Questions are asked one at a time with 2–3 options, the recommended option first with a one-line reason based on findings, recommending the option that loses the least; the skill never chooses for the user.**

### Inspection and Side Effects

**SP-12 — Step 1 inspects read-only: it lists the targets (commits with hash, author, date, and subject, or every file) and for commits checks whether they are pushed, merge commits, other branches or tags containing them, and uncommitted work.**

**SP-13 — Step 2 detects side effects from the diff and actual local state across database migrations/schema/seeds (downgrade to before the targets), config `.env*`/settings/ignored local copies (restore, add, or delete keys), dependencies and runtime versions (reinstall from restored lockfile, remove leftovers), generated data such as codegen/builds/caches/records/uploads (delete or regenerate), local services such as containers/volumes/queues/indexes/cron (stop, remove, or rebuild), submodules/Git hooks/LFS (resync), and external tags/packages/deployments/webhooks (report only).**

### Report and Plan

**SP-14 — Step 3 reports a table with columns Area, Evidence, Current state, Action, Data loss?, and Reversible?, marks unconfirmed items `Verify manually`, and shows the commands in order, the backups, and what will not be undone.**

**SP-15 — The plan proposes undoing all side effects; with `--soft` it keeps them and lets the user pick. Missing downgrades, data loss, or migrations outside the targets are offered as options that each need explicit approval. Reverting a pushed migration keeps its file and adds a new migration that reverses it.**

### Execution and Verification

**SP-16 — Step 4 backups first: creates branch `backup/discard-<timestamp>` while staying on the current branch, backs up affected data and ignored config files, and with a commit target stashes uncommitted work including untracked files.**

**SP-17 — Step 4 then undoes side effects that need the current code (downgrades, service teardown) before the code disappears; with a commit target runs the approved `reset` or `revert`, otherwise runs `git stash push --include-untracked` and keeps the stash; restores config, dependencies, generated files, and services; and with a commit target restores the stash, reporting conflicts and never discarding to resolve them.**

**SP-18 — Step 5 verifies Git status and log, migration status, dependency install, and tests or app start; reports what was undone, what remains, and how to restore each backup; keeps backups and does not push.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want to discard uncommitted changes or undo commits only after reviewing a plan so that destructive work stays controlled | - AC-01.1 No arguments targets all staged, unstaged, and untracked changes; count, commit, and range arguments target commits<br>- AC-01.2 Nothing changes before approval and `--dry-run` stops after the report<br>- AC-01.3 The plan table shows area, evidence, state, action, data loss, and reversibility with ordered commands and backups | Must have |
| US-02 | As a developer, I want local side effects undone consistently with the code changes so that the environment stays usable | - AC-02.1 Side effects are detected from the diff and actual local state across database, config, dependencies, generated data, services, Git metadata, and external systems<br>- AC-02.2 Side effects needing current code are undone before code disappears and config, dependencies, generated files, and services are restored afterward<br>- AC-02.3 Only effects caused by the targets are undone; shared or deployed environments receive only reported steps | Must have |
| US-03 | As a developer, I want backups and safe Git operations so that changes can be recovered | - AC-03.1 A `backup/discard-<timestamp>` branch is created before changes and kept afterward<br>- AC-03.2 Pushed or non-tip commits offer `git revert` or stop, and the skill never force-pushes<br>- AC-03.3 Uncommitted work is stashed with untracked files for commit targets and restored without discarding conflicts | Must have |
| US-04 | As a developer, I want `--soft` and `--hard` modes with verification so that I can choose how commits are undone | - AC-04.1 `--soft` keeps changes staged and lets the user choose side-effect handling; `--hard` removes changes<br>- AC-04.2 Missing mode or target triggers a question<br>- AC-04.3 Verification checks Git state, migrations, dependencies, and tests or app start and reports recovery steps | Should have |
