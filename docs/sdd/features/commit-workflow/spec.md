# Feature: Review, clean, and commit changes with push

## Overview
The `commit` skill reviews uncommitted changes, removes Playwright artifacts after confirmation, splits unrelated changes, keeps secrets and debug leftovers out, runs relevant tests and lint, checks related specs under `docs/sdd/features/` (including new feature specs and capability-based splits), and after approval commits and pushes the current branch when a remote exists. It also supports creating a branch with `--branch`.

## Specs

### Branch and Remote Handling

**SP-1 — The skill is named `commit`, is explicitly invoked only, and accepts `[--branch [<name>]]`.**

**SP-2 — `--branch` creates a new branch from the current branch and commits there; when no name is given, the skill proposes one following the repository's convention.**

**SP-3 — On the default branch without `--branch`, the skill asks whether to create a new branch. If the default branch has unpushed commits, it reports that a new branch includes them and they also remain on the default branch.**

**SP-4 — When the repository has a remote, pushing is part of committing: after approval the current branch is pushed, setting its upstream when missing, using the branch's configured remote or `origin`; if neither exists the skill asks. With no remote, it says so and leaves commits local. It never force-pushes and never rewrites history or discards changes.**

**SP-5 — If there is nothing to commit but the branch has unpushed commits and a remote exists, the skill shows those commits and pushes after approval.**

### Working Tree Review

**SP-6 — Step 1 finds Playwright artifacts visible in `git diff` from the session, reports them, asks before deleting, and removes them on confirmation so they are not committed.**

**SP-7 — Step 2 reviews all remaining uncommitted changes and splits unrelated changes into separate commits.**

**SP-8 — Step 3 keeps secrets, debug leftovers, and accidental files out of commits and reports them.**

**SP-9 — Step 4 runs the tests and lint relevant to the changes and reports failures and anything not run.**

### Spec Check

**SP-10 — If `docs/sdd/features/` exists, the skill checks only specs whose described behavior the changes touch.**

**SP-11 — For unchanged behavior it states so in one line; for a clear behavior change it proposes the spec edit for the same commit; for ambiguous changes (unclear intent or possible bug) it lists them as optional with no change by default, applying only items the user picks by name; plan approval does not include optional items.**

**SP-12 — Spec edits never renumber or reuse SP, US, or AC IDs and are written only after approval.**

### Messages, Notes, and Approval

**SP-13 — Each commit message follows the repository's existing style or Conventional Commits and states what changed and why.**

**SP-14 — New config, environment variables, migrations, or manual deployment actions are noted so `/runbook` can capture them.**

**SP-15 — Step 8 shows the planned commits and the push details (remote, branch, and every commit that will be pushed), waits for approval, and then commits and pushes.**

### New Features and Growth

**SP-16 — New behavior not covered by an existing spec that forms an independent user capability is proposed as a new `docs/sdd/features/<kebab-name>/spec.md` for the same commit, derived only from code-confirmed behavior, with IDs starting at `SP-1` and `US-01`; unclear scope or scope spanning multiple independent capabilities is reported with `/deep-spec` or `/load-project-features` suggested and no spec written.**

**SP-17 — Features are split only at capability boundaries, not by a numeric size threshold: an independent user flow, command, actor, or lifecycle becomes a sibling feature instead of growing an existing spec; a feature that mixes independent capabilities or whose name no longer describes it is proposed for a split as a separate `docs:` commit; moved SP/US/AC IDs are kept with gaps allowed, new IDs continue above the original spec's highest ID, and IDs are never renumbered or reused.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want uncommitted changes cleaned and split into meaningful commits so that history stays clean | - AC-01.1 Playwright artifacts from the session are reported and deleted only after confirmation<br>- AC-01.2 Unrelated changes are split into separate commits and secrets, debug leftovers, and accidental files are excluded and reported<br>- AC-01.3 Relevant tests and lint are run and failures or skipped checks are reported | Must have |
| US-02 | As a developer, I want commits to respect branch and remote conventions so that pushing is safe | - AC-02.1 `--branch` creates and commits on a new branch, proposing a name if omitted<br>- AC-02.2 On the default branch without `--branch`, the skill asks before creating a branch and warns about unpushed commits<br>- AC-02.3 Push happens after approval when a remote exists, sets upstream when missing, never force-pushes, and stays local when no remote exists | Must have |
| US-03 | As a team, I want related specs kept in sync without renumbering IDs so that spec history stays stable | - AC-03.1 Only specs whose behavior is touched are checked when `docs/sdd/features/` exists<br>- AC-03.2 Clear behavior changes propose spec edits for the same commit; ambiguous items are optional and excluded from plan approval<br>- AC-03.3 SP, US, and AC IDs are never renumbered or reused and edits are written only after approval | Should have |
| US-04 | As a developer, I want to review the commit and push plan before anything happens so that I stay in control | - AC-04.1 Planned commits use repo style or Conventional Commits and state what changed and why<br>- AC-04.2 The plan shows all commits to be created and pushed with remote and branch, and waits for approval<br>- AC-04.3 Config, env, migration, or deployment actions are noted for `/runbook` | Should have |
| US-05 | As a team, I want new and growing features handled consistently in specs so that specs stay focused without arbitrary size limits | - AC-05.1 New independent capabilities get a new feature spec for the same commit after approval, starting at `SP-1` and `US-01`; unclear scope suggests `/deep-spec` or `/load-project-features`<br>- AC-05.2 Features split only at capability boundaries as a separate `docs:` commit, preserving moved IDs and continuing new IDs above the original maximum | Should have |
