# Feature: Merge a branch through a reviewable integration branch with PR/MR landing

## Overview
The `merge` skill merges a source branch into a target branch by building a reviewable `merge/<source>-into-<target>` integration branch. It resolves riskless conflicts directly, asks the user for risky conflicts, presents every decision and the landing plan for one approval, and then lands via `gh` or `glab` PR/MR when available, or reports manual steps. The target branch is not modified before approval.

## Specs

### Input and Setup

**SP-1 — The skill is named `merge`, is explicitly invoked only, and accepts `<branch> [target-branch] [--lang <language>]`.**

**SP-2 — With two branch arguments, the source is the first and the target is the second; with one branch argument, the current branch is the source and the argument is the target. At least one branch argument is required, and `--lang` is not counted as a branch argument; with none the skill reports and stops.**

**SP-3 — `--lang <language>` sets the language for the plan table, questions, and reports; the default is the language the user writes in.**

**SP-4 — Both refs must resolve to branches and the working tree must be clean; otherwise the skill reports and stops, asking the user to run `/commit` when the tree is dirty.**

### Integration Branch and Conflicts

**SP-5 — All merge work happens on `merge/<source>-into-<target>`, branched from the target; the target branch itself is never modified until landing is approved.**

**SP-6 — When the target has no commit the source lacks, the skill merges the source into a new branch off the target; otherwise it dry-runs the merge without touching the working tree, reviews each conflict and the merged result, and classifies them.**

**SP-7 — Every conflict (base/ours/theirs) and the merged result as a whole is classified as riskless when the sides do not interact or the change is mechanical (resolved directly), or risky when the sides touch the same behavior or contract, the merge leaves something broken or inconsistent, or the agent is unsure (the user decides).**

**SP-8 — Risky decisions are asked one per turn, never batched: show base/ours/theirs, then 2–3 options with the recommended one, then wait for the user's choice; the skill never decides for the user.**

**SP-9 — Once conflicts are resolved, the skill builds the integration branch and leaves the working tree on it for review; if the merge fails, it aborts the merge, drops the branch, and reports.**

### Review and Approval

**SP-10 — The skill presents a table of every decision (the ones it resolved and the ones the user chose) with columns Area/file, Status, Finding, Decision, and Risky? (yes when the user decided, no when the skill did), together with a landing plan containing the integration branch, target, commits that will land, PR/MR title and body, and the deletion that follows.**

**SP-11 — The skill waits for a single approval; if approval is denied, it stops with the integration branch kept and the target untouched.**

### Landing

**SP-12 — On approval, when the remote is GitHub or GitLab and `gh` or `glab` is available and authenticated, the skill pushes the integration branch, opens the PR/MR, waits for checks (never merging while pending or failing), merges it with a method the repository allows, syncs the local target from the remote, deletes the integration branch, and reports the result.**

**SP-13 — If `gh`/`glab` is missing or not authenticated, or the remote is neither GitHub nor GitLab, the skill changes nothing and reports the push, PR/MR, and merge steps the user must run.**

**SP-14 — When there is no remote, the skill fast-forwards the target locally, deletes the integration branch, and reports.**

**SP-15 — The skill never pushes and never touches the target branch before approval; the only commits before approval are those written by the merge on the integration branch; problems caused by the merge are fixed with it, not deferred as follow-ups; in landing it never force-pushes and never merges a PR/MR whose checks are not passing.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want to merge a branch into a target through a reviewable integration branch so that the target stays untouched until I approve | - AC-01.1 One branch argument uses the current branch as source and the argument as target; two arguments use the first as source and second as target<br>- AC-01.2 Both refs must resolve and the working tree must be clean, otherwise the skill reports and stops<br>- AC-01.3 Merge work happens on `merge/<source>-into-<target>` and the target is never modified before approval | Must have |
| US-02 | As a developer, I want riskless conflicts resolved automatically and risky conflicts decided by me so that merge decisions stay intentional | - AC-02.1 Riskless conflicts are resolved directly and risky ones are presented with base/ours/theirs and options<br>- AC-02.2 Risky questions are asked one per turn and never decided by the skill<br>- AC-02.3 Every decision is presented in the review table with the landing plan before a single approval | Must have |
| US-03 | As a developer, I want landing handled through PR/MR tooling or clear manual steps so that merging is safe | - AC-03.1 On approval with authenticated `gh`/`glab` on GitHub/GitLab, the skill pushes, opens a PR/MR, waits for checks, merges, syncs the target, deletes the integration branch, and reports<br>- AC-03.2 Without ready tooling or a supported remote, nothing changes and the user gets the manual push/PR/merge steps<br>- AC-03.3 With no remote, the target is fast-forwarded locally and the integration branch deleted | Must have |
| US-04 | As a developer, I want hard safety limits so that merging never rewrites shared history | - AC-04.1 The skill never force-pushes and never pushes before approval<br>- AC-04.2 It never merges a PR/MR while checks are pending or failing<br>- AC-04.3 `--lang` localizes the plan table, questions, and reports; default is the user's language | Should have |
