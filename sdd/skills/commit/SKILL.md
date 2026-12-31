---
name: commit
description: Invoke only when the user explicitly calls the "commit" skill. Review, clean, and commit changes, pushing when a remote exists.
disable-model-invocation: true
---

# Commit

Usage: `[--branch [<name>]]`

- `--branch`: create a new branch from the current one and commit there. If no name is given, propose one following the repo's convention.
- On the default branch without `--branch`, ask whether to create one.
- If the default branch has unpushed commits, report that a new branch includes them and they also stay on the default branch.
- When the repository has a remote, pushing is part of committing: after approval, push the current branch, setting its upstream when missing. Use the branch's configured remote, or `origin`; ask if neither exists. If the repo has no remote, say so and leave the commits local. Never force-push.
- If there is nothing to commit but the branch has unpushed commits and a remote exists, show those commits and push after approval.

1. Find Playwright artifacts visible in `git diff` from this session, report them, and ask before deleting. If the user confirms, remove them (e.g. with `git clean`) so they are not committed.
2. Review all remaining uncommitted changes and split unrelated ones into separate commits.
3. Keep secrets, debug leftovers and accidental files out, and report them.
4. Run the tests and lint relevant to the changes. Report failures and anything not run.
5. Spec check: if `docs/sdd/features/` exists, check only specs whose described behaviour these changes touch. Unchanged behaviour: say so in one line. Clear behaviour change: propose the spec edit for the same commit. New behaviour not covered by any existing spec that forms an independent user capability: propose a new `docs/sdd/features/<kebab-name>/spec.md` for the same commit, derived only from behaviour the code confirms, with IDs starting at `SP-1` and `US-01`; if the scope is unclear or spans multiple independent capabilities, do not write a spec, report it, and suggest `/deep-spec` or `/load-project-features`. Ambiguous (unclear intent, possible bug): list as optional, default no change, apply only items the user picks by name; plan approval does not include them. Split features only at capability boundaries, not by a numeric size threshold: an independent user flow, command, actor, or lifecycle becomes a sibling feature instead of growing an existing spec; if a feature mixes independent capabilities or its name no longer describes it, propose a split as a separate `docs:` commit. On split, keep moved SP/US/AC IDs with gaps allowed, continue new IDs above the original spec's highest ID, and never renumber or reuse IDs. Write spec edits only after approval.
6. Write each message in the repo's existing style, or Conventional Commits. State what changed and why.
7. For any new config, env, migration or manual deployment action, note it so `/runbook` can capture it.
8. Show the planned commits and the push (remote, branch, every commit that will be pushed), and wait for approval. Then commit and push.

Do not rewrite history or discard changes.
