---
name: merge
description: Merge a branch into a reviewable integration branch off the target, resolve conflicts there, then land the integration branch onto the target after your approval. The target is untouched until you approve the landing.
argument-hint: "<branch> [target-branch] [--lang <language>]"
disable-model-invocation: true
---

# merge

Merges the **source** branch from `$ARGUMENTS` with the **target** branch into a reviewable integration branch, reconciling conflicts on the way, and leaves the target branch itself untouched. After the integration branch is built, it presents the result and the landing plan for a single approval; on approval it lands the integration branch onto the target with a PR or MR via `gh` or `glab`. When those are unavailable it reports the steps the user needs to run instead of touching the target.

## Input

- **source**: the branch merged in. With two branch arguments it is the first one, e.g. `feature/login`; with a single branch argument it is the current branch.
- **target**: the branch merged into. With two branch arguments it is the second one; with a single branch argument that argument is the target.
- **language** (optional, `--lang <language>`): the language the session runs in — the plan table, the questions and the reports; default is the language the user writes in.

At least one branch argument is required; with none, report and stop. `--lang` is not counted as a branch argument.

## Flow

```mermaid
flowchart TD
    A[Resolve source and target refs] --> B{Working tree clean?}
    B -- no --> Z1[Stop: ask the user to run /commit]
    B -- yes --> C{Target has no commit<br/>the source lacks?}
    C -- yes --> M[Merge the source into a new branch off the target]
    C -- no --> D[Dry-run the merge,<br/>touching the working tree not at all]
    D --> F[Review each conflict and the merged result]
    F --> G{riskless?}
    G -- yes --> H[Resolve directly]
    G -- no --> I[Show options + a recommendation,<br/>wait for the user's choice]
    H --> M
    I --> M
    M -->|fails| Z2[Abort the merge, drop the branch, report]
    M --> P[Present the built integration branch for review,<br/>every resolution and the landing plan]
    P --> J{Approved?}
    J -- no --> Z3[Stop: integration branch kept, target untouched]
    J -- yes --> L{gh or glab ready<br/>for the remote?}
    L -- no --> Z4[Change nothing: report the steps<br/>the user needs to run]
    L -- yes --> R[Open PR/MR, wait for checks, merge it]
    R --> K[Sync target from remote, delete integration branch, report]
```

## Rules

**Setup** — Resolve the refs as described in Input (a single branch argument means the current branch is the source and that argument is the target). Both refs must resolve to branches and the working tree must be clean; otherwise report and stop, asking the user to run `/commit` when the tree is dirty.

**Branch** — All the merge work goes on `merge/<source>-into-<target>`, branched from the target; the target branch itself is never modified until the landing is approved.

**Classify** — every conflict (base / ours / theirs), and the merged result as a whole:
- *Riskless* — resolve it yourself: the sides do not interact, or the change is mechanical.
- *Risky* — the user decides: the sides touch the same behavior or contract, or the merge leaves something broken or inconsistent. Unsure counts as risky.

**Ask when it is the user's call** — one per turn, never batched: base/ours/theirs, then 2-3 options with the one you recommend, then the user's choice. Never decide it for them.

**Build, then present** — Resolve the riskless conflicts directly and collect the user's choice for the risky ones, then build the integration branch and leave the working tree on it so the user can review the merged result. Present **every** decision — the ones you resolved and the ones the user chose — in a table: *Area / file | Status | Finding | Decision | Risky?* (`Risky?` is yes when the user decided, no when you did). Together with the table show the landing plan: the integration branch, the target, the commits that will land, the PR/MR title and body, and the deletion that follows. Wait for a single approval.

**Land** — On approval, if the remote is GitHub or GitLab and `gh` or `glab` is available and authenticated: push the integration branch, open the PR/MR, wait for the checks (never merge while they are pending or failing), merge it with a method the repository allows, sync the local target from the remote, delete the integration branch, and report the result. If `gh`/`glab` is missing or not authenticated, or the remote is neither GitHub nor GitLab, change nothing and report the push, PR/MR and merge steps the user needs to run. When there is no remote, fast-forward the target locally, delete the integration branch, and report. Never force-push.

**Limits** — Never push and never touch the target branch before the landing is approved; the only commits before approval are the ones the merge itself writes on the integration branch, and what the merge breaks is fixed with it, never deferred as a follow-up. In the landing, never force-push and never merge a PR/MR whose checks are not passing.
