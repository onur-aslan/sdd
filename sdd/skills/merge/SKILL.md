---
name: merge
description: Merge a branch into a reviewable integration branch off the target — resolve conflicts there, then land the integration branch onto the target with --land. The target is left untouched by the merge itself.
argument-hint: "<branch> [target-branch] [--lang <language>] | --land [<integration-branch>] [<target>] [--lang <language>]"
disable-model-invocation: true
---

# merge

Merges the **source** branch from `$ARGUMENTS` with the **target** branch into a reviewable integration branch, reconciling conflicts on the way, and leaves the target branch itself untouched. With `--land`, fast-forwards the target to the existing integration branch, deletes the integration branch, and pushes the target when a remote exists.

## Input

- **source**: the branch merged in. With two branch arguments it is the first one, e.g. `feature/login`; with a single branch argument it is the current branch.
- **target**: the branch merged into. With two branch arguments it is the second one; with a single branch argument that argument is the target.
- **--land**: land mode. The integration branch is the first branch argument when two are given, otherwise the current branch; the target is the last branch argument, or, when none is given, the target derived from the current `merge/<source>-into-<target>` branch name. If the integration branch or target cannot be resolved, ask and stop.
- **language** (optional, `--lang <language>`): the language the session runs in — the plan table, the questions and the reports; default is the language the user writes in.

In merge mode at least one branch argument is required; with none, report and stop. `--lang` is not counted as a branch argument.

## Merge flow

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
    H --> P[Print every decision as a table, ask approval]
    I --> P
    P --> J{Approved?}
    J -- no --> Z2[Stop: nothing was merged]
    J -- yes --> M
    M -->|fails| Z3[Abort the merge, drop the branch, report]
    M --> K[Report the branch and every resolution]
```

## Land flow

```mermaid
flowchart TD
    A[Resolve integration branch and target] --> B{Working tree clean?}
    B -- no --> Z1[Stop: ask the user to run /commit]
    B -- yes --> C{Target is an ancestor<br/>of the integration branch?}
    C -- no --> Z2[Stop: target has diverged, run /merge first]
    C -- yes --> P[Show commits, deletion and push, ask approval]
    P --> J{Approved?}
    J -- no --> Z3[Stop: nothing was landed]
    J -- yes --> L[Fast-forward target, delete integration branch]
    L --> K[Push target when a remote exists; report]
```

## Rules

**Setup** — Resolve the refs as described in Input (a single branch argument means the current branch is the source and that argument is the target). Both refs must resolve to branches and the working tree must be clean; otherwise report and stop, asking the user to run `/commit` when the tree is dirty.

**Branch** — All the merge work goes on `merge/<source>-into-<target>`, branched from the target; the target branch itself is never modified by the merge.

**Classify** — every conflict (base / ours / theirs), and the merged result as a whole:
- *Riskless* — resolve it yourself: the sides do not interact, or the change is mechanical.
- *Risky* — the user decides: the sides touch the same behavior or contract, or the merge leaves something broken or inconsistent. Unsure counts as risky.

**Ask when it is the user's call** — one per turn, never batched: base/ours/theirs, then 2-3 options with the one you recommend, then the user's choice. Never decide it for them.

**Plan, then merge** — Show **every** decision — the ones you resolved and the ones the user chose — in a table: *Area / file | Status | Finding | Decision | Risky?* (`Risky?` is yes when the user decided, no when you did). Then wait for approval, and on approval build the merge on the integration branch.

**After** — Report the integration branch and every resolution. Suggest `/merge --land` as the next step; landing is a fast-forward since the branch descends from the target.

**Land mode** — With `--land`, skip the dry-run and conflict resolution: the integration branch must descend from the target. Stop if the working tree is dirty (ask for `/commit`), if either ref is not a branch, or if the target has commits the integration branch lacks (point back to `/merge`). Show the integration branch, target, commits and files that will land, deletion of the integration branch, and the push that follows when a remote exists. Wait for approval. On approval check out the target, fast-forward it to the integration branch, delete the integration branch, and push the target when the repository has a remote (set upstream when missing; use the configured remote or `origin`, and ask if neither exists). Never force-push. If the push fails, report that the target advanced locally and the push failed. Report the result and suggest `/runbook <previous> <new>`.

**Limits** — In merge mode, never push and never touch the target branch; the only commits are the ones the merge itself writes on the integration branch, and what the merge breaks is fixed with it, never deferred as a follow-up. In land mode, never create a merge commit and never force-push.
