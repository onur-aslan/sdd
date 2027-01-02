# Feature: Review, clean, and commit changes with push

## Overview
The `commit` skill reviews uncommitted changes, removes Playwright artifacts after confirmation, splits unrelated changes, keeps secrets and debug leftovers out, runs relevant tests and lint, syncs related feature specs only for confirmed decisions (creating a new feature spec for a new business capability when needed, updating an existing spec for confirmed business- or system-level changes, and proposing deletion of obsolete specs), and after approval commits and pushes the current branch when a remote exists. It also supports creating a branch with `--branch`.

## Specs

### Branch and Remote Handling

**SP-1 — The skill is named `commit`, is explicitly invoked only, and accepts `[--branch [<name>]]`.**

**SP-2 — `--branch` creates a new branch from the current branch and commits there; when no name is given, the skill proposes one following the repository's convention.**

**SP-3 — On the default branch without `--branch`, the skill asks whether to create a new branch. If the default branch has unpushed commits, it reports that a new branch includes them and they also remain on the default branch.**

**SP-4 — When the repository has a remote, pushing is part of committing: after approval the current branch is pushed, setting its upstream when missing, using the branch's configured remote or `origin`; if neither exists the skill asks. With no remote, it says so and leaves commits local. It never force-pushes and never rewrites history or discards changes.**

**SP-5 — If there is nothing to commit but the branch has unpushed commits and a remote exists, the skill shows those commits and pushes after approval.**

### Working Tree Review

**SP-6 — Step 1 finds Playwright artifacts visible in the session's uncommitted changes, reports them, asks before deleting, and removes them on confirmation so they are not committed.**

**SP-7 — Step 2 reviews all remaining uncommitted changes and splits unrelated changes into separate commits.**

**SP-8 — Step 3 keeps secrets, debug leftovers, and accidental files out of commits and reports them.**

**SP-9 — Step 4 runs the tests and lint relevant to the changes and reports failures and anything not run.**

### Spec Check

**SP-10 — When the repository maintains feature specs, the skill checks only specs whose described behavior the changes touch.**

**SP-11 — For unchanged or component/implementation-only changes it states so in one line with no spec change; for a confirmed change at an accepted level it proposes the spec edit for the same commit; when the effect is uncertain it makes no spec proposal and says it was left unchanged.**

**SP-12 — Spec edits and deletions never renumber or reuse SP, US, or AC IDs and are written or applied only after approval.**

### Messages, Notes, and Approval

**SP-13 — Each commit message follows the repository's existing style or Conventional Commits and states what changed and why.**

**SP-14 — New config, environment variables, migrations, or manual deployment actions are noted so `/runbook` can capture them.**

**SP-15 — Step 8 shows the planned commits and the push details (remote, branch, and every commit that will be pushed), waits for approval, and then commits and pushes.**

### New Features

**SP-16 — A new business-level feature not covered by an existing spec gets a new feature spec written from the code in the same commit, with IDs starting at `SP-1` and `US-01`.**

**SP-17 — When a business feature is removed or an existing spec becomes obsolete, the skill proposes deleting that spec in the same commit, after approval.**

**SP-18 — The skill proposes spec edits, additions, or deletions only when the code directly confirms the effect; component/implementation-only or uncertain changes get no spec proposal.**

**SP-19 — Creating a new spec or adding a new SP requires a confirmed business-level (L5:Domain) decision; updating an existing spec without adding a new SP may also reflect a confirmed system-level (L4:System) decision.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want uncommitted changes cleaned and split into meaningful commits so that history stays clean | - AC-01.1 Playwright artifacts from the session are reported and deleted only after confirmation<br>- AC-01.2 Unrelated changes are split into separate commits and secrets, debug leftovers, and accidental files are excluded and reported<br>- AC-01.3 Relevant tests and lint are run and failures or skipped checks are reported | Must have |
| US-02 | As a developer, I want commits to respect branch and remote conventions so that pushing is safe | - AC-02.1 `--branch` creates and commits on a new branch, proposing a name if omitted<br>- AC-02.2 On the default branch without `--branch`, the skill asks before creating a branch and warns about unpushed commits<br>- AC-02.3 Push happens after approval when a remote exists, sets upstream when missing, never force-pushes, and stays local when no remote exists | Must have |
| US-03 | As a team, I want related specs kept in sync without renumbering IDs so that spec history stays stable | - AC-03.1 Only specs whose behavior is touched are checked when the repository maintains feature specs<br>- AC-03.2 Confirmed changes at an accepted level propose spec edits for the same commit; component/implementation-only or uncertain changes get no spec proposal<br>- AC-03.3 SP, US, and AC IDs are never renumbered or reused and edits are written only after approval | Should have |
| US-04 | As a developer, I want to review the commit and push plan before anything happens so that I stay in control | - AC-04.1 Planned commits use repo style or Conventional Commits and state what changed and why<br>- AC-04.2 The plan shows all commits to be created and pushed with remote and branch, and waits for approval<br>- AC-04.3 Config, env, migration, or deployment actions are noted for `/runbook` | Should have |
| US-05 | As a team, I want new business capabilities to get a spec so that new behavior is documented | - AC-05.1 New business-level features not covered by existing specs get a new feature spec for the same commit after approval, starting at `SP-1` and `US-01` | Should have |
| US-06 | As a team, I want obsolete specs proposed for deletion so that specs stay in sync with the code | - AC-06.1 A removed business feature or obsolete spec triggers a same-commit deletion proposal<br>- AC-06.2 The deletion is applied only after approval and never renumbers or reuses SP, US, or AC IDs | Should have |
| US-07 | As a team, I want specs synced only for confirmed decisions so that specs stay in sync with the code without technical noise | - AC-07.1 Component/implementation-only changes get no spec proposal<br>- AC-07.2 Spec changes are proposed only when the effect is confirmed by the code; uncertain changes are left unchanged<br>- AC-07.3 New spec files and new SP entries require a business-level decision; existing specs without new SP entries may also be updated for system-level decisions | Should have |
