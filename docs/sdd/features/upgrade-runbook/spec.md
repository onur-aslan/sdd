# Feature: Generate an HTML upgrade or installation runbook between refs

## Overview
The `runbook` skill generates a self-contained HTML runbook for upgrading between two repository refs or for a first installation. It performs read-only Git and repository analysis, identifies gaps and manual actions, renders the runbook from a bundled template in the requested language, shows the path and summary, and after approval commits only the runbook and pushes when a remote exists.

## Specs

### Arguments and Refs

**SP-1 — The skill is named `runbook`, is explicitly invoked only, and accepts `<current> <target> [--lang <code>]` or `--install <target> [--lang <code>]`.**

**SP-2 — `--lang` sets the runbook language (for example `tr` or `de`) and defaults to `en`; commands, file names, and identifiers are not translated.**

**SP-3 — With `--install`, the skill writes a first-install runbook: it skips steps 1 and 2, applies step 3 to everything at the target (prerequisites, config, secrets, data initialization), uses `install` as current in the title and file name, and makes Rollback the steps to stop the installation.**

**SP-4 — Step 1 resolves current and target; if target is missing it uses `HEAD`, and if current is missing it uses the latest tag before target and marks this assumption at the top of the runbook.**

**SP-5 — Step 2 compares the refs using Git history and diff without modifying the working tree and warns if current is not an ancestor of target.**

### Gap Analysis

**SP-6 — Step 3 finds everything that must happen outside the new code for the target to run correctly, without relying on deployment files having been updated.**

**SP-7 — For every changed file, the skill determines what it adds to or removes from what the environment, existing data, or other systems must provide, and verifies each item against how the repository actually builds, configures, and deploys at the target ref.**

**SP-8 — Each gap or manual action becomes a runbook step with a file or commit reference; what the repository cannot prove is marked `Verify on site`; before writing, the skill confirms no changed file was skipped.**

### Runbook Output

**SP-9 — Step 4 writes `docs/runbooks/runbook-<current>-<target>-<lang>.html` as a self-contained HTML file using the repository's own deployment method.**

**SP-10 — The runbook is kept as short as possible with one action per step, command and expected result, no background explanation, evidence as a file or commit reference, and empty sections omitted; the full commit SHAs of current and target are recorded.**

**SP-11 — The HTML uses `template.html` next to the skill as its structure, repeats its step block, fills every `{{...}}` placeholder with HTML-escaped text, uses the language code for `{{lang}}` (default `en`), translates all visible template text including the title, headings, labels, and button `Copy`/`Copied` strings, removes template HTML comments, and adds no sections or restyling.**

**SP-12 — The runbook sections are Warnings and assumptions, Backup, Upgrade steps, Verify, and Rollback, each using the template's warning or step blocks.**

**SP-13 — The runbook stays generic rather than tied to a specific site or customer; it never runs anything against a deployed environment, invents values, includes secrets, or uses commands that delete persisted data.**

### Delivery

**SP-14 — Step 5 shows the runbook path and a short summary and waits for approval; after approval it commits only the runbook file and pushes when the repository has a remote, following `/commit` rules and never force-pushing, leaving other uncommitted changes untouched.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a release engineer, I want an upgrade runbook between two refs so that operators know every step needed outside the code | - AC-01.1 The skill compares current and target via read-only Git history and diff, defaulting target to HEAD and marking a missing-current tag assumption<br>- AC-01.2 Every changed file is analyzed for environment, data, and external-system gaps and each gap becomes a step with a reference<br>- AC-01.3 Unprovable items are marked `Verify on site` and no changed file is skipped | Must have |
| US-02 | As an operator, I want a short self-contained HTML runbook from the template so that I can follow and copy commands in the field | - AC-02.1 The file is written to `docs/runbooks/runbook-<current>-<target>-<lang>.html` from the template with all placeholders and visible text localized<br>- AC-02.2 It includes warnings/assumptions, backup, upgrade, verify, and rollback with one action per step, command, expected result, and reference<br>- AC-02.3 It records full SHAs, omits empty sections, and adds no new sections or styles | Must have |
| US-03 | As a user, I want a first-install runbook option so that new installations are covered by the same process | - AC-03.1 `--install <target>` skips ref comparison and analyzes the full target for prerequisites, config, secrets, and data initialization<br>- AC-03.2 The title and filename use `install` as current and Rollback lists steps to stop the installation | Should have |
| US-04 | As a user, I want the runbook committed only after approval so that unrelated work stays untouched | - AC-04.1 The skill shows the path and a short summary and waits for approval<br>- AC-04.2 After approval only the runbook file is committed and pushed when a remote exists, following `/commit` rules and never force-pushing<br>- AC-04.3 `--lang` defaults to `en` and commands, file names, and identifiers stay untranslated | Should have |

## Visual Mock
```text
Upgrade Runbook
<current> → <target> · <date>

Warnings and assumptions
[ warning box ]

Backup
[ ] action
    [ command ] [Copy]
    Expected: result
    file_or_commit

Upgrade steps
[ ] action ...

Verify
[ ] action ...

Rollback
[ ] action ...
```
