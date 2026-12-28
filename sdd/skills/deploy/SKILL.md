---
name: deploy
description: Deploy a target commit, version or release to a connected environment, asking the user only what cannot be discovered.
disable-model-invocation: true
---

# Deploy

Usage: `<target> [<current>] [--lang <code>]`

Assumes access to the target environment. Converse in the user's language; `--lang` sets the language of written documents.

1. Find the connection method in the repo; ask if it is not there. Read the deployed version from the environment. Stop if it differs from a given `<current>`. If nothing is installed yet, confirm with the user and treat this as a first install.
2. Require the runbook in `docs/runbooks/` for the exact commits of this deployment. If it is missing or does not match, stop and ask the user to run `/runbook` (`--install` for a first install) and review it. Never create or change it. For a first install there is nothing to back up, and rollback means stopping the installation.
3. Check the environment against the runbook (versions, config keys, disk, service health) without changing anything.
4. Ask only what neither the repo nor the environment can answer, all at once. Never ask for secret values in chat; have the user set them on the environment and check that they exist without printing them.
5. Show the plan: target environment (ask if ambiguous), versions, steps, downtime, risks. State that the deployment record will be committed and pushed at the end, and wait for approval.
6. Take and verify the backup, then run the steps in order, checking each expected result. Ask again before any step that cannot be rolled back. If a step has to deviate from the runbook, stop, explain, get approval and record it.
7. On failure, stop, report the current state and propose rollback. Roll back only after approval.
8. Verify the deployment, then watch logs and health for new errors compared with before the deploy. If found, report and propose rollback. Report: versions, result, steps run, backup location, open items.
9. Record every deployment, successful or not, in `docs/deployments/`: time, environment, versions, result, deviations, backup location. No secrets or sensitive details. Show the record; commit only the record file and push when the repository has a remote, following the commit rules in `/commit`. If the record commit was not part of the approved plan, ask before committing. If problems appear, suggest `/incident`.

Never run commands that delete persisted data. If the steps or plan must change, explain why and get approval again.
