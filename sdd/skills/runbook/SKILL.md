---
name: runbook
description: Generate an HTML upgrade runbook between two commits, versions or releases. Use for upgrade or deployment runbooks.
disable-model-invocation: true
---

# Upgrade Runbook

Usage: `<current> <target> [--lang <code>]` or `--install <target> [--lang <code>]`

`--lang` sets the runbook language (e.g. `--lang tr`, `--lang de`). Default: `en`. Keep commands, file names and identifiers untranslated.

With `--install`, write a first-install runbook: skip steps 1 and 2, apply step 3 to everything at target (prerequisites, config, secrets, data initialization), use `install` as current in the title and file name, and make Rollback the steps to stop the installation.

1. Resolve current and target. If target is missing, use `HEAD`. If current is missing, use the latest tag before target and mark this assumption at the top of the runbook.
2. Compare them using git history and diff, without modifying the working tree. Warn if current is not an ancestor of target.
3. Find everything that must happen outside the new code for the target to run correctly. Do not rely on deployment files having been updated.
   - For every changed file, determine what it adds to or removes from what the environment, existing data or other systems must provide.
   - Verify each item against how the repo actually builds, configures and deploys at the target ref.
   - Turn each gap or manual action into a runbook step with a file or commit reference. Mark what the repo cannot prove as "Verify on site".
   - Before writing, confirm no changed file was skipped.
4. Write `docs/runbooks/runbook-<current>-<target>-<lang>.html`, self-contained, using the repo's own deployment method. A human follows it, so keep it as short as possible: one action per step, command and expected result, no background explanation. Keep evidence to a file or commit reference. Omit empty sections. Record the full commit SHAs of current and target. Use `template.html` (next to this file) as the structure: repeat its step block, fill every `{{...}}` placeholder with HTML-escaped text (`{{lang}}` with the language code, default `en`), translate all visible template text to `--lang` — the title, headings, labels, and both the button text and the `Copy`/`Copied` strings in the script — remove the template HTML comments from the output, and do not add sections or restyle.
   - Warnings and assumptions
   - Backup
   - Upgrade steps
   - Verify
   - Rollback
5. Show the runbook path and a short summary, and wait for approval. Then commit only the runbook file and push when the repository has a remote, following the commit rules in `/commit` (never force-push). Leave other uncommitted changes untouched. Suggest `/deploy <target> [<current>]`.

Keep the runbook generic, not tied to a specific site or customer. Do not run anything against a deployed environment, invent values, include secrets, or use commands that delete persisted data.
