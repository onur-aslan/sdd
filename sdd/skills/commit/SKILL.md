---
name: commit
description: Review current changes and commit them as clean, well-described commits.
disable-model-invocation: true
---

# Commit

Usage: `[--branch [<name>]] [--push]`

- `--branch`: create a new branch from the current one and commit there. If no name is given, propose one following the repo's convention.
- On the default branch without `--branch`, ask whether to create one.
- `--push`: push the current branch after committing. Never force-push.
- If the default branch has unpushed commits, report that a new branch includes them and they also stay on the default branch.

1. Review all uncommitted changes and split unrelated ones into separate commits.
2. Keep secrets, debug leftovers and accidental files out, and report them.
3. Run the tests and lint relevant to the changes. Report failures and anything not run.
4. Write each message in the repo's existing style, or Conventional Commits. State what changed and why.
5. For any new config, env, migration or manual deployment action, add a `Deploy:` line to the commit message.
6. Show the planned commits and commit after approval.

Do not push without `--push`, rewrite history or discard changes.
