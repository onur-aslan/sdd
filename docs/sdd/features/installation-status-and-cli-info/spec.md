# Feature: Inspect installations and display CLI usage/version information

## Overview
The CLI provides `sdd list` to report installed SDD targets and their plugin/skill status, help text for `--help`, `-h`, and no arguments, the package version for `--version` and `-v`, placeholder responses for `update` and `doctor`, and help plus an unknown-command message for unrecognized commands.

## Specs

### CLI Information

**SP-1 — `--help`, `-h`, and an empty argument list print the formatted help text.**

**SP-2 — `--version` and `-v` print the version read from the package's `package.json`.**

**SP-3 — Help text lists the `install`, `uninstall`, `list`, `update`, and `doctor` commands, the install options (`latest`, `--target`, `--user`, `--all`, `--non-interactive`), the uninstall options (`--target`, `--user`, `--keep-mcp`, `--dry-run`), and the `--help`/`--version` options, with target and plugin IDs filled from the current configuration.**

**SP-4 — `update` returns `Update support is not implemented yet.`; `doctor` returns `Doctor support is not implemented yet.`.**

**SP-5 — Any unknown command returns the help text followed by a blank line and `Unknown command: <cmd>`.**

### Installation Listing

**SP-6 — `sdd list` prints `SDD <version>` and `Installed targets:`, then one line per target in target-definition order.**

**SP-7 — For each target, both `project` and `user` scopes are checked by reading the resolved metadata path; scopes with no metadata file are skipped.**

**SP-8 — When metadata is valid and plugins are present, the listing shows `<scope>: <plugins joined by ", "> (<present>/<expected> skills)`. Expected skills come from the current skill groups for known plugins; for an unknown plugin ID, the recorded metadata skills are used. Present skills are expected skill directories that exist in the install root.**

**SP-9 — Valid metadata with an empty plugins array is reported as `<scope>: unknown plugin selection`.**

**SP-10 — Metadata that is unreadable, corrupt, or not a JSON object is reported as `<scope>: <state> <relative metadata path> (<error message or "unreadable">)`.**

**SP-11 — A target with no discovered installs in either scope is shown as `  <Target name>: not installed`; a target with installs joins its scope entries with `; `.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want to see where SDD is installed and which skills are present so that I can diagnose my setup | - AC-01.1 `sdd list` prints the CLI version and each target's status<br>- AC-01.2 Targets without metadata show `not installed`<br>- AC-01.3 Valid installs show plugins and present/expected skill counts for each scope | Must have |
| US-02 | As a user, I want corrupt or empty metadata explained rather than hidden so that I can fix it | - AC-02.1 Unreadable, corrupt, or non-object metadata is reported with its state, path, and reason<br>- AC-02.2 Empty plugin selection is reported as `unknown plugin selection` | Should have |
| US-03 | As a user, I want usage and version help from the CLI so that I can discover commands | - AC-03.1 `--help`, `-h`, and no arguments print help text<br>- AC-03.2 `--version` and `-v` print the package version<br>- AC-03.3 Unknown commands print help plus `Unknown command: <cmd>`, and `update`/`doctor` report not implemented | Should have |
