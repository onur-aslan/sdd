---
name: release
description: Prepare and tag a release from the changes since the last tag, with test and security checks.
disable-model-invocation: true
---

# Release

Usage: `[<version>] [--lang <code>]`

Converse in the user's language; `--lang` sets the language of written documents.

1. Release only committed changes. If the working tree is dirty (modified, staged or untracked files, ignoring gitignored ones), stop and ask the user to run `/commit`; do not continue until it is clean. Stop if the branch is behind its remote; say so if it has none.
2. Review the changes since the last tag. If no version is given, propose one following the repo's existing scheme, or SemVer.
3. Run the repo's own tests and build. Scan the changes for secrets and check dependencies for known vulnerabilities. Report any check that could not run; never count it as passed.
4. Stop on failures or critical findings and report them.
5. Draft the changes to the version files and the repo's changelog.
6. Show the version, changelog and check results. Wait for approval, then write, commit and tag. A rejected release leaves no changes.
7. Ask separately before pushing, showing every commit and tag that will be pushed. If the repo defines image build and publishing (for example a workflow triggered by a published GitHub Release, npm publish or an image registry push), include it in this step: detect the concrete trigger and commands, show them, and after approval perform them and verify the result. If a publish step cannot run because of missing tools or credentials, report that clearly; do not silently leave it to the user. Never overwrite an existing tag or force-push.
8. Report the result and suggest `/merge <target-branch>` as the next step, then `/merge --land`, `/runbook <previous> <new>` and `/deploy`.
