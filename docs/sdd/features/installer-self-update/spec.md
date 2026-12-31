# Feature: Update the global CLI package and re-run install

## Overview
`sdd install latest [install flags]` updates the globally installed `@onuraslan/sdd` npm package to the latest version, locates the global npm root, and then runs the newly installed CLI with the remaining install arguments. The flow stops before skill installation if any step fails and reports descriptive errors.

## Specs

### Command Handling

**SP-1 — When the `install` subcommand is followed by `latest`, the CLI delegates the remaining arguments to `installLatestSkills` instead of running the normal skill installation.**

**SP-2 — npm commands are invoked directly as `npm` on non-Windows platforms and through `cmd.exe /d /s /c npm` on Windows.**

### Update and Re-execution

**SP-3 — The updater runs `npm install --global @onuraslan/sdd@latest` with inherited stdio and the current `cwd` and environment.**

**SP-4 — A spawn error on the npm update throws `Could not update the global @onuraslan/sdd package: <message>`; a non-zero status or signal throws the same prefix with `(exit code <n>)` or `(signal <name>)`.**

**SP-5 — The updater then runs `npm root --global`, captures stdout, and trims it to determine the global root.**

**SP-6 — A spawn error or non-zero status while locating the global root throws `Could not locate the global @onuraslan/sdd package` with the corresponding reason; an empty trimmed root throws `Could not locate the global @onuraslan/sdd package: npm returned an empty global root.`**

**SP-7 — The updated CLI is located at `<globalRoot>/@onuraslan/sdd/bin/sdd.js` and is executed with the current Node executable as `node <path> install <remaining args>`, using inherited stdio.**

**SP-8 — A failure while running the updated CLI throws `The updated SDD CLI could not complete the skill installation` with the spawn error or exit status/signal reason.**

**SP-9 — On success the command returns `Updated @onuraslan/sdd to latest and completed the skill installation.`**

**SP-10 — All spawned processes use `cwd`, `env`, and `windowsHide: true`; the update and final install inherit stdio while the global-root lookup pipes stdout and inherits stdin/stderr.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a global CLI user, I want one command to update the CLI and reinstall skills so that both stay current | - AC-01.1 `sdd install latest` runs `npm install --global @onuraslan/sdd@latest`<br>- AC-01.2 After updating, it locates the global npm root and runs the updated CLI's `install` with the remaining arguments<br>- AC-01.3 On success it reports the update and completed skill installation message | Must have |
| US-02 | As a user, I want clear failures so that I know which step failed | - AC-02.1 A failed npm update reports a descriptive error and does not start skill installation<br>- AC-02.2 A failed or empty global-root lookup reports a descriptive error<br>- AC-02.3 A failed run of the updated CLI reports a descriptive error | Must have |
| US-03 | As a Windows user, I want npm commands to work through the shell wrapper used on Windows | - AC-03.1 On Windows npm commands run through `cmd.exe /d /s /c`<br>- AC-03.2 On other platforms npm runs directly | Should have |
