# Feature: Remove SDD skills, metadata, and Playwright MCP registration

## Overview
`sdd uninstall` removes SDD-owned skill directories, `sdd.json` metadata, legacy Codex installations, and the Playwright MCP server registration. It defaults to all four targets and both scopes, can be narrowed with `--target`, `--user`, `--keep-mcp`, and `--dry-run`, and only acts on targets where an SDD installation or legacy Codex install is detected.

## Specs

### Command Options and Scope

**SP-1 — `sdd uninstall` accepts `--target <id>` to limit cleanup to one target, `--user` to limit to the user scope, `--keep-mcp` to keep the Playwright MCP registration, and `--dry-run` to report without deleting.**

**SP-2 — Without `--target` all four targets are processed; without `--user` both `project` and `user` scopes are processed. A missing `--target` value throws `Missing value for --target.`.**

**SP-3 — A target/scope combination is treated as installed only when `sdd.json` exists or a legacy Codex install (`.codex/skills` and `.codex/sdd.json`) exists; otherwise it reports `installed: false` and no cleanup is attempted.**

### Skill and Metadata Removal

**SP-4 — When metadata exists, skill directories are removed for every name in the current and retired shipped skill lists plus the names recorded in metadata.**

**SP-5 — Only safe basenames are deleted; unsafe skill names are skipped. A dry run lists the skill directories that would be removed without deleting them.**

**SP-6 — When not a dry run and metadata exists, the skill root is removed if empty and the `sdd.json` metadata file is deleted.**

**SP-7 — For Codex legacy installs, known shipped skill directories are removed from `.codex/skills`; when not a dry run the directory is removed if empty and `.codex/sdd.json` is deleted.**

**SP-8 — Skills not known to the package and not recorded in metadata are never touched.**

### MCP Removal

**SP-9 — Unless `--keep-mcp` is passed, the Playwright MCP entry is removed for each installed target/scope. In a dry run the status is `would-remove`; with `--keep-mcp` the status is `kept`.**

**SP-10 — For Claude, removal runs `claude mcp remove --scope <scope> playwright` (through `cmd.exe` on Windows). A zero exit returns `removed`; an output matching "no ... found", "not found", or "does not exist" returns `absent`; other non-zero exits throw. If the Claude CLI is missing, the JSON config is edited directly.**

**SP-11 — For JSON configs, removing the Playwright entry preserves all other MCP servers and config keys. If the containing `mcpServers` or `mcp` object becomes empty it is removed, and if the whole config object becomes empty the config file is deleted.**

**SP-12 — For Codex TOML configs, the `[mcp_servers.playwright]` section and any subsections are removed while preserving other content and line endings; the file is deleted if nothing remains. When no such section exists the result is `absent`.**

**SP-13 — If an existing JSON config cannot be parsed, a warning is printed, the file is left untouched, and the MCP result is `skipped`.**

### Reporting

**SP-14 — When no installation is found across the selected targets/scopes, the CLI prints `No SDD installation was found for the selected targets and scopes.`**

**SP-15 — For each installed target/scope, the CLI prints `<Target> (<scope>): removed <N> skill(s), sdd.json, <N> skill(s) from the pre-4.0.0 .codex/skills directory.` with applicable parts, or `nothing to remove.`. Dry runs prefix `Dry run: nothing was removed.` and use `would remove`; MCP notes state removed, would be removed, kept, skipped, or nothing when absent.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want to uninstall SDD from all targets and scopes by default so that cleanup is complete | - AC-01.1 Running `sdd uninstall` checks all four targets in project and user scopes<br>- AC-01.2 Only targets with `sdd.json` or a legacy Codex install are reported as installed<br>- AC-01.3 If no installation is found, a clear message is printed | Must have |
| US-02 | As a user, I want to narrow or preview uninstall so that I stay in control | - AC-02.1 `--target <id>` limits cleanup to one target and `--user` limits it to user scope<br>- AC-02.2 `--dry-run` reports what would be removed without deleting anything<br>- AC-02.3 `--keep-mcp` leaves the Playwright MCP server registered | Should have |
| US-03 | As a user, I want only SDD-owned skills and metadata removed so that unrelated files stay intact | - AC-03.1 Known current, retired, and recorded skill names are removed and unsafe names are skipped<br>- AC-03.2 Empty skill roots and `sdd.json` are removed; legacy `.codex` files are cleaned when present<br>- AC-03.3 Unknown skill directories are not deleted | Must have |
| US-04 | As a user, I want the Playwright MCP entry removed without harming other servers | - AC-04.1 The Playwright entry is removed from JSON, OpenCode JSON, and Codex TOML configs while preserving other servers<br>- AC-04.2 Empty MCP config files are deleted and absent entries are reported<br>- AC-04.3 Invalid JSON configs are reported as skipped and left untouched | Must have |
