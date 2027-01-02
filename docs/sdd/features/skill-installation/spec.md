# Feature: Install SDD skills into an AI coding agent target

## Overview
`sdd install` installs the SDD package's skills into one or more AI coding agent targets. It supports an interactive flow that collects targets, scope, plugins, and confirmation, and a flag-driven flow using `--target`, `--user`, `--all`, and `--non-interactive`. The installer copies selected skills, prunes skills that are no longer selected, records the installation, cleans up legacy Codex installations, applies Codex explicit-invocation policies for manual-only skills, and registers the Playwright MCP server for the selected target.

## Specs

### Invocation and Modes

**SP-1 — `sdd install` runs the interactive prompt flow when input is interactive and `--non-interactive` is not passed; otherwise it runs the flag-driven flow.**

**SP-2 — The interactive flow prompts for targets (all four targets selected by default; Space toggles, `A` selects/clears all, Enter confirms; empty selection shows "Select at least one target"), scope (`Global` for user or `Current project` for project; user selected initially), plugin selection, and a `Proceed? [Y/n]` confirmation.**

**SP-3 — Interactive plugin selection skips the prompt and returns the single plugin when only one group exists; otherwise it asks for comma-separated plugin numbers or `all`, rejects invalid selections with `Unknown plugin selection: <value>`, and defaults to the first group on an empty answer.**

**SP-4 — Declining confirmation cancels the installation with message `Installation cancelled.` and exit code 1; Ctrl+C cancels with message `Cancelled.` and exit code 130.**

**SP-5 — The flag-driven flow reads `--target <id>` (default `claude`), `--user` (scope `user`, otherwise `project`), and `--all` (all plugins, otherwise only SDD). A missing `--target` value throws `Missing value for --target.`**

### Targets and Locations

**SP-6 — Four targets are supported: Claude Code, Cursor, Codex, and OpenCode. Each target has its own skill location and MCP configuration.**

**SP-7 — Project scope resolves from the current working directory; user scope resolves from the home directory using each target's standard locations for skills and MCP configuration.**

**SP-8 — The installation record is written beside the target's skill location for the resolved scope and target. Unknown target IDs throw `Unknown installation target: <id>`.**

### Skill Selection and Copying

**SP-9 — The package defines one plugin group `sdd` with its shipped skills. A missing plugin throws `Plugin "<id>" is missing from this package.`.**

**SP-10 — For each selected plugin, every skill is copied into the target. Existing skills are overwritten by default; a conflict may be resolved as `skip`, `abort`, or `overwrite`. The count of copied skills is reported.**

**SP-11 — After copying, the installer reads the previous installation record and removes previously recorded skills that are not in the current selection. If the previous record has no skill list (a legacy record), every known shipped skill not selected is also considered for removal.**

**SP-12 — The installation record contains `version`, `plugins`, sorted `skills`, and an `installedAt` timestamp.**

### Cleanup and Codex Policy

**SP-13 — For Codex, when a legacy installation exists (legacy skills and legacy record), the installer removes all known shipped skills from the legacy location, removes the location when empty, and removes the legacy record.**

**SP-14 — Removing skills only accepts safe names; unsafe names are skipped.**

**SP-15 — For Codex, each installed manual-only skill gets a policy that disables implicit invocation. Missing or invalid skill metadata is treated as without the setting.**

### MCP Registration

**SP-16 — The Playwright MCP server is registered only when the selected plugins include `sdd`.**

**SP-17 — For Claude Code, registration uses the target's standard MCP setup at the selected scope; an "already exists" result is treated as success and other failures are reported. If the Claude tooling is unavailable, the installer writes the entry directly after a warning, unless the existing configuration is invalid, in which case it warns and leaves it untouched.**

**SP-18 — For Cursor and the Claude fallback, the standard Playwright MCP server is registered while preserving existing servers and removing any stale Playwright entry.**

**SP-19 — For OpenCode, the standard local Playwright MCP server is registered while preserving existing MCP entries and other configuration keys.**

**SP-20 — For Codex, the Playwright MCP server entry is replaced or added while preserving other content and the file's line-ending style.**

**SP-21 — Invalid existing MCP configuration is left untouched with a warning and the Playwright entry is not configured.**

### Output

**SP-22 — The install result reports the number of installed skills and the installation location, followed by notes for removed skills, removed legacy Codex skills, and the number of Codex policy files written. In interactive multi-target mode, one summary line per target is printed.**

**SP-23 — After a successful `sdd install`, the CLI appends one tip suggesting the listed `## Engineering Principles` section (Architecture, Code Quality, Testing, UI/UX) be added to the project's `CLAUDE.md` or `AGENTS.md`; the installer does not create or modify those files.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want to install SDD skills interactively into my chosen agent targets so that I do not need to remember CLI flags | - AC-01.1 Running `sdd install` interactively prompts for targets, scope, plugins, and confirmation<br>- AC-01.2 All targets with their names are listed and all are selected by default<br>- AC-01.3 Declining confirmation cancels the installation with exit code 1 and Ctrl+C cancels with exit code 130 | Must have |
| US-02 | As an automation script, I want to install SDD with flags and no prompts so that setup is repeatable | - AC-02.1 `--target <id>`, `--user`, `--all`, and `--non-interactive` control installation without prompting<br>- AC-02.2 Omitting `--target` uses `claude`, omitting `--all` installs only the `sdd` plugin, and omitting `--user` uses project scope<br>- AC-02.3 A missing `--target` value fails with `Missing value for --target.` | Must have |
| US-03 | As a user, I want the correct target locations and installation record used so that the agent finds the skills | - AC-03.1 Skills are copied into the target-specific skill location for the selected scope<br>- AC-03.2 The installation record captures version, plugins, sorted skills, and an installation time beside the skill location<br>- AC-03.3 Previously installed skills not in the current selection are removed, including legacy known skills | Must have |
| US-04 | As a Codex user, I want manual-only skills to keep explicit invocation and old installs cleaned up | - AC-04.1 A manual-only skill gets a policy that disables implicit invocation<br>- AC-04.2 Legacy Codex skills and the legacy record are removed when a legacy installation exists | Should have |
| US-05 | As a user, I want the Playwright MCP server registered for my target so that browser verification works | - AC-05.1 With the `sdd` plugin selected, each target gets its Playwright MCP entry in its standard configuration<br>- AC-05.2 Existing MCP servers and configuration keys are preserved and invalid configuration is left untouched with a warning | Must have |
| US-06 | As a developer, I want the installer to suggest engineering principles so that my agent follows my conventions | - AC-06.1 A successful install prints the Engineering Principles tip once, after the install summary or summaries<br>- AC-06.2 The installer does not create or modify `CLAUDE.md` or `AGENTS.md` | Should have |
