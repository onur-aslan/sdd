---
name: commit
description: Review current changes, clean up Playwright artifacts, commit them as clean commits, and push when a remote exists.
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
5. Write each message in the repo's existing style, or Conventional Commits. State what changed and why.
6. For any new config, env, migration or manual deployment action, add a `Deploy:` line to the commit message.
7. Show the planned commits and the push (remote, branch, every commit that will be pushed), and wait for approval. Then commit and push.

Do not rewrite history or discard changes. When the change is ready to ship, suggest `/release`.
