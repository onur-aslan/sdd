# Feature: Install SDD skills into an AI coding agent target

## Overview
`sdd install` installs the SDD package's skill directories into one or more AI coding agent targets. It supports an interactive TTY flow that collects targets, scope, plugins, and confirmation, and a flag-driven flow using `--target`, `--user`, `--all`, and `--non-interactive`. The installer resolves target-specific skill and MCP config paths, copies skill directories, prunes skills that are no longer selected, writes `sdd.json` metadata, cleans up a legacy Codex `.codex/skills` installation, writes Codex invocation policy files for manual-only skills, and registers the Playwright MCP server for the selected target.

## Specs

### Invocation and Modes

**SP-1 — `sdd install` runs the interactive prompt flow when stdin is a TTY (or an interactive handler is injected) and `--non-interactive` is not passed; otherwise it runs the flag-driven flow.**

**SP-2 — The interactive flow prompts for targets (all four targets selected by default; Space toggles, `A` selects/clears all, Enter confirms; empty selection shows "Select at least one target"), scope (`Global` for user or `Current project` for project; user selected initially), plugin selection, and a `Proceed? [Y/n]` confirmation.**

**SP-3 — Interactive plugin selection skips the prompt and returns the single plugin when only one group exists; otherwise it asks for comma-separated plugin numbers or `all`, rejects invalid selections with `Unknown plugin selection: <value>`, and defaults to the first group on an empty answer.**

**SP-4 — Declining confirmation raises `PromptCancelledError` with message `Installation cancelled.` and exit code 1; Ctrl+C raises an AbortError reported as `Cancelled.` with exit code 130.**

**SP-5 — The flag-driven flow reads `--target <id>` (default `claude`), `--user` (scope `user`, otherwise `project`), and `--all` (all plugin IDs, otherwise `['sdd']`). A missing `--target` value throws `Missing value for --target.`.**

### Targets and Paths

**SP-6 — Targets are defined in `cli/targets.js`: `claude` (`.claude/skills`, `.mcp.json`, JSON), `cursor` (`.cursor/skills`, `.cursor/mcp.json`, JSON), `codex` (`.agents/skills`, `.codex/config.toml`, TOML), and `opencode` (`.opencode/skills`, `opencode.json`, OpenCode JSON).**

**SP-7 — Project scope resolves paths from the current working directory; user scope resolves from the home directory. For OpenCode user scope the skill directory is `.config/opencode/skills` and the MCP config is `.config/opencode/opencode.json`; for Claude user scope the MCP config is `.claude.json`.**

**SP-8 — The metadata file is written at `<dirname(skillDirectory)>/sdd.json` for the resolved scope and target. Unknown target IDs throw `Unknown installation target: <id>`.**

### Skill Selection and Copying

**SP-9 — The package defines one plugin group `sdd` rooted at the package's `sdd/` directory; `getSkillsForGroup` returns the sorted directory names under `<pluginRoot>/skills`. A missing plugin or plugin directory throws `Plugin "<id>" is missing from this package.`.**

**SP-10 — For each selected plugin, every skill directory is recursively copied into the target install root. Existing destination directories are overwritten by default; an injected conflict handler may choose `skip`, `abort`, or `overwrite`. The count of copied skills is reported.**

**SP-11 — After copying, the installer reads previous metadata and removes previously recorded skill directories that are not in the current selection. If previous metadata has no skill list (a legacy record), every known shipped skill name not selected is also considered for removal.**

**SP-12 — The `sdd.json` metadata contains `version`, `plugins`, sorted `skills`, and an ISO `installedAt` timestamp, formatted as JSON with two-space indentation and a trailing newline.**

### Cleanup and Codex Policy

**SP-13 — For the Codex target, if both `.codex/skills` and `.codex/sdd.json` exist, the installer removes all known shipped skill directories from `.codex/skills`, removes the directory when empty, and removes `.codex/sdd.json`.**

**SP-14 — Removing skill directories only accepts safe basenames (non-empty, not `.` or `..`, equal to `path.basename`); unsafe names are skipped.**

**SP-15 — For the Codex target, each installed skill whose `SKILL.md` starts with a `---` frontmatter fence and sets `disable-model-invocation` to a truthy value (`true`, `yes`, `on`, `1`, first whitespace-delimited token, case-insensitive) gets an `agents/openai.yaml` file containing `policy: allow_implicit_invocation: false`. Missing or unparseable `SKILL.md` is treated as without the flag.**

### MCP Registration

**SP-16 — The Playwright MCP server is registered only when the selected plugins include `sdd`.**

**SP-17 — For Claude, registration runs `claude mcp add --scope <scope> --transport stdio playwright -- npx -y @playwright/mcp` through `cmd.exe /d /s /c` on Windows. An "already exists" response is treated as success; a non-zero exit otherwise throws. If the Claude CLI is missing, the installer writes the entry directly to the JSON config after warning, unless the existing file is invalid JSON, in which case it warns and leaves it untouched.**

**SP-18 — For Cursor and Claude JSON fallback, `mcpServers.playwright` is written with `command: "npx"` and `args: ["-y", "@playwright/mcp"]`, preserving existing servers and deleting any top-level `playwright` key.**

**SP-19 — For OpenCode, `mcp.playwright` is written with `type: "local"`, `command: ["npx", "-y", "@playwright/mcp"]`, and `enabled: true`, preserving existing MCP entries and other config keys.**

**SP-20 — For Codex, the installer replaces or appends a `[mcp_servers.playwright]` TOML block with `command = "npx"` and `args = ["-y", "@playwright/mcp"]`, preserving other lines and the file's existing line-ending style.**

**SP-21 — Invalid existing JSON MCP config files are left untouched with a warning and the Playwright entry is not configured.**

### Output

**SP-22 — The install result reports `Installed <N> skills to <installRoot>.` followed by notes for removed skills, removed legacy Codex skills, and the number of Codex policy files written. In interactive multi-target mode, one summary line per target is printed.**

**SP-23 — After a successful `sdd install`, the CLI appends one tip suggesting the listed `## Engineering Principles` section (Architecture, Code Quality, Testing, UI/UX) be added to the project's `CLAUDE.md` or `AGENTS.md`; the installer does not create or modify those files.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want to install SDD skills interactively into my chosen agent targets so that I do not need to remember CLI flags | - AC-01.1 Running `sdd install` in a TTY prompts for targets, scope, plugins, and confirmation<br>- AC-01.2 All targets with their names are listed and all are selected by default<br>- AC-01.3 Declining confirmation cancels the installation with exit code 1 and Ctrl+C cancels with exit code 130 | Must have |
| US-02 | As an automation script, I want to install SDD with flags and no prompts so that setup is repeatable | - AC-02.1 `--target <id>`, `--user`, `--all`, and `--non-interactive` control installation without prompting<br>- AC-02.2 Omitting `--target` uses `claude`, omitting `--all` installs only the `sdd` plugin, and omitting `--user` uses project scope<br>- AC-02.3 A missing `--target` value fails with `Missing value for --target.` | Must have |
| US-03 | As a user, I want the correct target directories and metadata used so that the agent finds the skills | - AC-03.1 Skills are copied into the target-specific skill directory for the selected scope<br>- AC-03.2 `sdd.json` records version, plugins, sorted skills, and an installedAt timestamp beside the skill directory<br>- AC-03.3 Previously installed skills not in the current selection are removed, including legacy known skills | Must have |
| US-04 | As a Codex user, I want manual-only skills to keep explicit invocation and old installs cleaned up | - AC-04.1 Truthy `disable-model-invocation` frontmatter produces `agents/openai.yaml` with implicit invocation disabled<br>- AC-04.2 Legacy `.codex/skills` known skills and `.codex/sdd.json` are removed when a legacy install exists | Should have |
| US-05 | As a user, I want the Playwright MCP server registered for my target so that browser verification works | - AC-05.1 With the `sdd` plugin selected, each target gets its Playwright MCP entry in the target's format<br>- AC-05.2 Existing MCP servers and config keys are preserved and invalid JSON configs are left untouched with a warning | Must have |
| US-06 | As a developer, I want the installer to suggest engineering principles so that my agent follows my conventions | - AC-06.1 A successful install prints the Engineering Principles tip once, after the install summary or summaries<br>- AC-06.2 The installer does not create or modify `CLAUDE.md` or `AGENTS.md` | Should have |

## Visual Mock
```text
Select target(s):
❯ ◉ Claude Code
  ◉ Cursor
  ◉ Codex
  ◉ OpenCode
  ↑/↓ move · Space toggle · A all/none · Enter confirm

Where should SDD be installed?
❯ ◉ Global
  ○ Current project
  ↑/↓ move · Enter confirm

Installing SDD for Claude Code, Cursor (user)
Plugins: sdd
Proceed? [Y/n]:
```
