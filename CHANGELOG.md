# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [6.2.1] - 2027-01-02

### Changed
- `brainstorm` replies now stay under 100 words per point, answer first, end with at most one question or next step, and use at most one compact ASCII or rendered visual only when it replaces text; longer answers are given only on request or when cutting would drop a risk or a decision-changing fact. The skill description now states that the conversation is grounded in the current repo and does not commit to a spec.
- Bumped the package, `plugin.json`, and marketplace metadata to `6.2.1`.

## [6.2.0] - 2027-01-02

### Added
- After a successful `sdd install`, the CLI prints a one-time tip suggesting an `## Engineering Principles` section (Architecture, Code Quality, Testing, UI/UX) to add to the project's `CLAUDE.md` or `AGENTS.md`; the installer does not modify those files.
- `dual-doc` skill: writes one document in two versions — a short HTML brief for a human and a detailed Markdown document (or wiki) for an agent — from one set of facts, in the requested language, with a self-contained HTML template that has light and dark themes and a theme toggle, IDed decisions, risks, actions and open questions, and optional Mermaid or inline SVG diagrams.

### Changed
- `load-project-features` now spawns one spec writer subagent for all selected core features instead of one parallel subagent per feature, and generates business-level (L5) specs only: actors, capabilities, business rules, and user-visible outcomes without technical implementation details or Visual Mock sections. It records only decisions directly confirmed by the code; supporting and utility features are left out, and the user can add them later, for example through `/commit`.
- Existing feature specs under `docs/sdd/features/` were reduced to the core features: non-core spec files were deleted, technical implementation details and Visual Mock sections were removed from the remaining specs with their SP, US, and AC IDs preserved, and the remaining specs were synced with the current skill behavior at the business level.
- `deep-spec` zoom ladder narrowed from five levels (L5:Domain → L1:Line) to three: L5:Domain (the problem) → L4:System (between modules) → L3:Component (inside a module); `L2:Function` and `L1:Line` are removed. End of tour now recommends Done at L4 unless the user asks to zoom deeper, and offers only Done at L3. The zoom-deeper hint now reads "deeper design details".
- Every skill description now states it must be invoked only when the user explicitly names the skill; inference-style "Use when ..." triggers were removed, and the `spec-designer` alias for `deep-spec` was dropped.
- `commit` now checks specs under `docs/sdd/features/` whose described behaviour the changes touch and syncs only confirmed decisions: creating a new spec or adding a new SP requires a business-level decision, existing specs may also be updated for system-level decisions, component/implementation-only or uncertain changes get no spec proposal, a new business capability gets a new feature spec from the code, and a removed business feature or obsolete spec is proposed for deletion in the same commit after approval. The README documents spec anchoring, its limits, and references.
- Updated the README interview description, comparison table, and the `deep-spec-tour.svg` diagram to the three-level ladder.
- Bumped the package, `plugin.json`, and marketplace metadata to `6.2.0`.

## [6.1.1] - 2026-12-29

### Added
- `discard-commits` skill: undoes uncommitted changes or commits (soft, hard, or revert when pushed) together with their local side effects — migrations, config, dependencies, generated data — reporting first and acting only after approval.

### Changed
- `deep-spec` and the `load-project-features` spec format no longer capture constraints and assumptions discovered during questioning or the codebase scan as `SP-n` entries; `SP-n` now holds design decisions only. The README describes `SP-n` as numbered design decisions.

## [6.1.0] - 2026-12-28

### Removed
- The `release`, `deploy`, and `incident` skills. Release, deployment and incident investigation differ per environment, so they are now handled conversationally under `/ask-first` instead of fixed skills. The `incident-flow.svg` and `shipping-flow.svg` images were removed, and the installer prunes these skills from existing installations.
- The `sdd fix-bugs` batch bug-fixing command, including its tracker providers (GitHub, GitLab, Jira), local UI, daemon and scheduler, examples, tests, docs and the `bug-fix-orchestrator` spec. The `bug-fix` skill remains.

### Changed
- `merge` is now a single flow: it builds the integration branch, presents every resolution and the landing plan for one approval, then lands the branch onto the target with a PR/MR via `gh`/`glab`. The separate `--land` mode and the unpublished-tag guard were removed.
- `commit` no longer suggests a next step; the `Deploy:` commit trailer was replaced with a note for `/runbook`.
- `runbook` no longer suggests `/deploy`.
- The README drops the fixed shipping-flow order; workflow skills are listed without a prescribed sequence, and release/deploy/incident are noted as ask-first conversations.

## [6.0.1] - 2026-12-28

### Changed
- `merge --land` now lands the integration branch through `gh` or `glab`: it pushes the integration branch, opens and merges a PR/MR with a method the repository allows, syncs the local target from the remote, and deletes the integration branch. When `gh`/`glab` is unavailable or the remote is not GitHub/GitLab it changes nothing and reports the steps the user needs to run; with no remote it fast-forwards the target locally. Never force-pushes.
- Updated the README merge description, the merge/shipping flow diagrams, and the plugin metadata to match.

## [6.0.0] - 2026-12-28

### Added
- Seven new workflow skills in `sdd`: `brainstorm` explores options before a spec and can write a handoff under `docs/handoffs/`; `commit` reviews changes, cleans Playwright artifacts, makes clean commits (`--branch`), and pushes when a remote exists; `release` prepares and tags a release with test and security checks, changelog and version updates, and runs repo-defined publishing steps after approval; `runbook` generates a self-contained HTML upgrade or install runbook between two refs (`--lang`, `--install`); `deploy` runs a runbook-backed deployment and records it under `docs/deployments/`; `incident` investigates a deployed environment read-only and writes an evidence-based report under `docs/incidents/`; `history-to-rules` turns repeated past-session asks and corrections into concise agent instruction files.
- End-to-end shipping flow across skills: `/commit` → `/release` → `/merge <target>` → `/merge --land` → `/runbook <previous> <new>` → `/deploy <target> <previous>`, followed by `/incident` → `/bug-fix` when a deployed problem appears. Each skill suggests the next step.
- `merge --land`: fast-forwards the target to a `merge` integration branch, deletes the integration branch, and pushes the target when a remote exists.

### Changed
- Merged the `vibecoding` plugin into `sdd`. All skills now live under `sdd/skills/`; the `vibecoding` plugin, its manifest and marketplace entry were removed, and the installer no longer prompts for a plugin selection when only one plugin ships.
- `sdd list` keeps counting skills recorded in older metadata that still lists the removed `vibecoding` plugin.
- `commit` now always pushes after committing when a remote exists (`--push` was removed), also pushes existing unpushed commits, and cleans up Playwright artifacts first.
- `release` now stops when the working tree is dirty instead of releasing around uncommitted changes, suggests `/commit` for dirty trees and `/merge` next, and executes and verifies repo-defined publishing steps (for example a GitHub Release-triggered npm publish) after approval.
- `runbook`, `deploy`, `incident`, `brainstorm` handoffs and `history-to-rules` commit only the files they generate and push them when a remote exists; `deploy` records every deployment, including failures and rollbacks.
- `merge`, `release`, `sdd-developer`, `bug-fix` (text mode) and `load-project-features` now point to the next skill in the flow; `deep-spec` recommends only `/sdd-developer`.
- `ask-first` persistence wording now states that only an explicit instruction disables the mode; the redundant Goal section was removed.
- Interactive `sdd install` now offers a keyboard-driven multi-target selection (↑/↓, Space, `A` all/none, Enter), labels the user scope as `Global`, and exits cleanly on Ctrl+C without printing a stack trace.
- `runbook` fills `{{lang}}` on the template's `html` element, translates all visible template text including the copy button labels, and drops template comments from the output.
- Bumped the package, `plugin.json`, and marketplace metadata to `6.0.0`.

### Removed
- The `vibecoding` plugin. Its `afk`, `ask-first`, and `merge` skills ship as part of `sdd`.
- `feature-tdd` and `spec-to-task`; `sdd-developer` is the single implementation pipeline.
- `git-cleanup-playwright-artifacts`; Playwright artifact cleanup now lives in `commit`.
- The installer prunes `feature-tdd`, `spec-to-task` and `git-cleanup-playwright-artifacts` from existing installations, and the two-branch `assets/build-pipeline.svg` image was removed.

## [5.1.1] - 2026-12-24

### Changed
- Simplified README: replaced verbose inline documentation with links to `docs/installation.md` for detailed setup, Codex/Antigravity specifics, and update/uninstall instructions.
- Added npm and license badges to README header.
- Clarified prerequisites (Node.js, Git, gh/glab CLI) in the quick start section.
- Reduced redundancy across deep-spec, sdd-developer, and bug-fix documentation sections.
- Trimmed FAQ to essential items and linked to CONTRIBUTING and CHANGELOG resources.
- Aligned version metadata: package, sdd plugin, vibecoding plugin, and marketplace manifests bumped to 5.1.1.

## [5.1.0] - 2026-12-17

### Removed
- `sdd workflow` and the `docs/workflow.md` checklist it generated. The one-shot `sdd-developer` pipeline already runs implement → review and fix → per-story E2E verification in a single command, so the generated file no longer described a multi-step process. Features start with `/deep-spec` and are built with `/sdd-developer`; bugs are fixed with `/bug-fix`, or in bulk with `sdd fix-bugs`.

### Changed
- The root README now recommends `npx @onuraslan/sdd@latest install latest`, which also upgrades a globally installed `sdd` CLI before installing the latest skills. The previous command, `npx @onuraslan/sdd@latest install`, still works unchanged: it copies the latest skills but leaves an existing global `sdd` install at its old version. The README documents both forms.
- Restructured the root README around the two entry points: the hero states the outcome and the install command, a real `deep-spec` question with ASCII wireframes shows what the interview looks like, the package is compared with Spec Kit, OpenSpec, and Kiro, the skills are grouped by task type instead of pointing at a generated workflow file, and the `/ask-first` approval flow is documented with a diagram in the vibecoding section.

## [5.0.2] - 2026-12-07

### Fixed
- `sdd install latest` now upgrades the global npm CLI and runs the updated installer instead of silently ignoring `latest` and installing skills with the old package.

### Changed
- Bumped the package, `plugin.json`, and marketplace metadata to `5.0.2`.

## [5.0.1] - 2026-12-05

### Changed
- Streamlined the root README: installation and uninstall order fixed, repeated and historical notes removed, and the `sdd fix-bugs` CLI details moved to `docs/sdd/examples/README.md`.
- Bumped the package, `plugin.json`, and marketplace metadata to `5.0.1`.

## [5.0.0] - 2026-12-05

### Added
- `sdd fix-bugs`: a multi-source bug-fix orchestrator for GitHub, GitLab, and Jira. It selects issues interactively or with `--label`/`--jql`/`--issues`/`--limit`, creates one `sdd/bugfix-<YYYYMMDD-HHmm>` branch from a fetched base, runs the `bug-fix` skill once per issue, and writes prompts, per-issue JSON results, and `summary.json` under `.sdd/bugfix-runs/`. Supports `--resume`, `--dry-run`, `--fail-fast`, `--stash`, `--push`, `--output json` (NDJSON), agent auto-detection through `sdd.json`, and `claude`/`codex`/`opencode` adapters with managed rate limits and per-issue timeouts. GitHub and GitLab use the authenticated `gh`/`glab` CLI session when available, with `GITHUB_TOKEN`/`GITLAB_TOKEN` as a CI fallback; Jira uses environment variables. The saved config stores token environment variable names, never token values.
- `sdd fix-bugs --ui`: a local web interface with no build step on `127.0.0.1` and a compact source → issue multiselect → preview/run flow. In a GitHub or GitLab checkout it detects the repository/project from the `origin` remote and auto-loads issues when auth is ready. The main screen lets you filter and select issues and keeps auth, filters, branch, agent, and safety options under collapsed **Advanced settings**. It saves `.sdd/bugfix.json`, previews a dry run, starts a real run with live logs, and stops an active run. The UI shows `gh`/`glab` CLI authentication state, treats missing token variables as optional when the CLI is authenticated, never accepts token values (only environment variable names), and uses a one-time session token in the URL. `--no-open`/`--port` control browser opening and the port.
- Scheduled runs in `sdd fix-bugs --ui`: create a one-time or daily run that processes issues labeled `sdd-bug`, always pushes the batch branch, and closes issues whose fix was verified. Each scheduled run starts a new batch branch from the selected base branch, and the interface can cancel the schedule or open the last scheduled log. The UI process must stay running for schedules to fire.
- Live run monitoring in `sdd fix-bugs --ui`: a heartbeat indicator, streaming logs for scheduled runs, a warnings summary, auto-scroll with a jump-to-latest control, a confirmation before stopping an active run, and a completion notification.
- `afk` skill in `vibecoding`: execute a task end-to-end without questions, approvals, or progress updates, then return a single final report; irreversible actions are prepared but left for confirmation.

### Removed
- `enhancement` skill from `sdd`, along with the `enhancement` workflow type from `sdd workflow`; the remaining workflow types are `feature` and `bug-fix`.
- `design-decisions`, `apply-design`, and `ui-prompt` skills from `sdd`, retiring the locked UI/UX design workflow.
- `feature-e2e-verifier` skill from `sdd`; per-story E2E verification remains built into `sdd-developer` and `feature-tdd`.
- `glossary-builder`, `using-glossary`, `buy-before-build`, and `grounded-mode` skills from `vibecoding`.
- References to the removed skills from the plugin, marketplace, and README descriptions.

### Changed
- `bug-fix` supports two result modes: prose by default, or `--output json`, which commits the verified fix and returns a single JSON object defined in `references/json-output.md` (`status`, `bug`, `reproduction`, `fix`, `verification`, `commit`, `unresolved_issues`, `limitations`).
- Legacy pre-4.0.0 upgrades and full uninstalls now also prune the skills retired in this release.
- Redesigned the `sdd fix-bugs --ui` interface on an OLED dark design system: IBM Plex Sans for UI text, JetBrains Mono for logs and metrics, a green primary action color, inline SVG icons, visible focus rings, reduced-motion support, and contrast-checked text. Markup ids and client-side behavior are unchanged, and the page falls back to system fonts offline.
- Allowed Google Fonts in the UI Content Security Policy (`style-src` and `font-src`) for the new typography.
- Bumped the package, `plugin.json`, and marketplace metadata to `5.0.0`.

## [4.3.0] - 2026-11-26

### Added
- `design-decisions` skill in `sdd`: collects UI/UX decisions in an HTML preview with selectable alternatives, then writes and locks `DESIGN.md` (Layer 1) and `design/pages/<slug>.md` (Layer 2), with a delta manifest for downstream application.
- `apply-design` skill in `sdd`: applies pending locked design decisions to the code, records them in `design/applied.md`, and verifies the result in the browser with Playwright.
- `ui-prompt` skill in `sdd`: runs a persistent, event-driven Playwright picker session that turns a selected element plus a typed prompt into a resolved, applied, and verified source change, with a design-delta review at exit when a locked `DESIGN.md` exists.

### Changed
- Updated the plugin, marketplace, and README descriptions to include the locked UI/UX design workflow.
- Bumped the package and plugin marketplace metadata to `4.3.0`.

## [4.2.0] - 2026-10-22

### Added
- `merge` skill in `vibecoding`: merge a source branch into a reviewable integration branch while preserving the target branch for review.

### Changed
- The `enhancement` skill now uses a thorough interview and approved-plan workflow, then implements and verifies the enhancement with suitable tools, including Bash commands and Python scripts.
- Updated plugin, marketplace, and README descriptions to reflect the enhancement workflow and the `merge` skill.
- Bumped the package and plugin marketplace metadata to `4.2.0`.

## [4.1.0] - 2026-10-19

### Added
- `sdd uninstall`: removes every SDD skill directory in the target (including a copy left behind by `skills.sh` or an older install), the installation's `sdd.json`, and the Playwright MCP server it registered — every target and scope by default, narrowed by `--target` and `--user`, previewable with `--dry-run`, and skippable for MCP with `--keep-mcp`. Skills and MCP servers SDD does not own are never touched, and a pre-4.0.0 Codex `.codex/skills` directory is removed with it.
- The installer records the installed skill names in the target `sdd.json`, so the next upgrade knows which directories it owns.

### Changed
- Upgrading no longer leaves orphaned skills behind: reinstalling a target prunes the skills that left the package or the selection — including every name retired before 4.0.0, which a legacy install record cannot list — while unrelated skills in the same directory are left untouched. A pre-4.0.0 Codex `.codex/skills` directory is cleaned up through the same rule, gated on `.codex/sdd.json` proving the installation is ours.
- Bumped the package, `plugin.json`, and marketplace metadata to `4.1.0`.

### Fixed
- The test suite no longer installs into the real home directory; the user-scope tests now resolve against a temporary home.

## [4.0.0] - 2026-10-19

> ⚠️ **Breaking release.** The plugin suite is reduced from four plugins to two: `sdd` (core) and `vibecoding`. The `sdd-frontend` and `sdd-backend` plugins are removed, several core skills are deleted, and `sdd workflow` no longer uses scopes. Review the Changed and Removed sections before upgrading.

### Added
- `bug-fix` skill in `sdd`: domain-agnostic bug fixing with a bounded reproduce → fix → verify loop. Replaces `bug-fix-frontend` and `bug-fix-backend`.
- `enhancement` skill in `sdd`: domain-agnostic enhancement workflow with an approved plan and a bounded execution loop. Replaces `frontend-enhancement` and `backend-enhancement`.
- `feature-e2e-verifier` and `sdd-developer` skills in `sdd`: `sdd-developer` is a one-shot domain-agnostic pipeline (baseline checks → implement → review and fix → per-story E2E verification, skippable via `--no-verify`).
- Codex support: each plugin now ships a portable [Agent Plugins](https://agent-plugins.org) manifest (root `plugin.json` with `$schema`, plus `mcp.json`), and `.agents/plugins/marketplace.json` exposes both plugins as a local Codex marketplace.

### Changed
- Renamed the `sdd-utility` plugin to `vibecoding`.
- Moved the `init-feature` skill from `vibecoding` into `sdd` and renamed it to `load-project-features` (`/load-project-features`).
- Moved the `git-cleanup-playwright-artifacts` skill into the `vibecoding` plugin.
- Moved the `feature-e2e-verifier` skill from the removed `sdd-frontend` plugin into `sdd`.
- `sdd workflow` is now domain-agnostic: only `--type <feature|bug-fix|enhancement>` remains; the `backend`/`frontend`/`both`/`web`/`core` scopes and their templates were removed. The feature workflow is built around `sdd-developer`.
- `sdd-developer` and `feature-tdd` accept an optional spec/feature path, in addition to `max_turns` and `--no-verify`.
- `feature-tdd` now runs the same pipeline as `sdd-developer` — baseline checks → per-task Chicago TDD → review and fix → per-story E2E verification.
- Playwright MCP is now configured when the `sdd` plugin is installed (previously triggered by `sdd-frontend`). For Codex it is written to `.codex/config.toml`.
- The Playwright MCP server is registered as `npx -y @playwright/mcp` on every path — Claude, Codex, Cursor, OpenCode, and the plugin `mcp.json` files — so `npx` never blocks on an install confirmation prompt.
- Reinstalling the Codex target no longer removes other MCP servers from `.codex/config.toml`; only the `[mcp_servers.playwright]` block is replaced.
- The OpenCode target keeps the V1-compatible `mcp.playwright` entry. OpenCode 1 rejects the V2 `mcp.servers` key outright, while OpenCode 2 still accepts V1 MCP entries that carry a `type`, so this is the only shape that works on both.
- The Codex install target now writes skills to `.agents/skills` — the location Codex scans — instead of `.codex/skills`.
- `sdd/.mcp.json` now wraps the Playwright server in `mcpServers`, the shape Claude Code expects for a plugin's MCP config.
- `sdd --help` now documents the install options (`--target`, `--user`, `--all`, `--non-interactive`), and `sdd list` reports the project- and user-scope installation state of every supported target with present/expected skill counts.
- The Claude target no longer fails when the `claude` CLI is missing: it warns and writes the Playwright MCP server to the target's MCP config file directly. This also covers Windows, where a missing CLI surfaces as a shell "not recognized" error instead of an ENOENT spawn error.
- The installer never overwrites an existing MCP config file it cannot parse; it warns and leaves the file untouched. The Codex `.codex/config.toml` writer also keeps the file's existing line endings.
- Bumped the package, `plugin.json`, and marketplace metadata to `4.0.0`.

### Removed
- `sdd-frontend` and `sdd-backend` plugins and their skills: `bug-fix-frontend`, `bug-fix-backend`, `frontend-enhancement`, `backend-enhancement`, `feature-web-developer`, `verify-with-playwright-mcp`, and `verify-with-curl`.
- `feature-developer`, `implementer`, and `feature-implementer` skills from the `sdd` plugin.
- `spec-test-writer` and `sdd-review` skills from the `sdd` plugin; the `sdd-developer` and `feature-tdd` pipelines review and fix their changes inline.
- The `.github/workflows/npm-release.yml` GitHub Actions workflow; npm releases are published manually.
- The `Windsurf` install target. Windsurf now stores MCP servers in a single global `mcp_config.json`, so the target could not configure MCP reliably; installs are supported for Claude Code, Cursor, Codex, and OpenCode.

## [3.1.1] - 2026-10-13

### Added
- `core` scope in `sdd workflow` (feature type only): generates a one-shot workflow built around `feature-developer` (`sdd workflow --type feature --scope core`).

## [3.1.0] - 2026-10-13

> ℹ️ The npm `3.0.0` package was published before the skills below were deleted from the repository, so they still shipped inside the `3.0.0` tarball. This release is where they are actually removed for end users.

### Added
- `feature-developer` skill in the `sdd` plugin: a one-shot pipeline that takes a `spec.md` or `feature.md` path, implements it (`implementer` for a spec, `feature-implementer`/`feature-tdd` for a feature), then runs a report-only `sdd-review` — fully autonomously, no prompts. Unlike `feature-web-developer`, it performs no E2E verification.

### Removed
- `gap-analysis` skill — replaced by the Spec pass of `sdd-review`.
- `code-slop-review` skill and its reference docs — replaced by the Slop pass of `sdd-review`.
- `handoff` and `handoff-resume` skills.

## [3.0.0] - 2026-10-12

> ⚠️ **Breaking release.** The `gap-analysis`, `code-slop-review`, `handoff`, and `handoff-resume` skills were removed; post-implementation review is now a single `/sdd-review` step. Review the Removed section before upgrading.

### Added
- `feature-web-developer` skill in the `sdd-frontend` plugin: a one-shot pipeline that takes a `spec.md` or `feature.md` path, implements it (`implementer` for a spec, `feature-implementer`/`feature-tdd` for a feature), then verifies it with `feature-e2e-verifier` — fully autonomously, no prompts.
- `sdd-review` skill in the `sdd` plugin: a single post-implementation review with two passes — Spec (Missing/Extra/Incorrect against the requirements) and Slop (design-level code quality in the diff) — plus a Fix Mode.
- `web` scope in `sdd workflow` (feature type only): generates a one-shot workflow built around `feature-web-developer` (`sdd workflow --type feature --scope web`); the interactive scope prompt is now filtered by the selected workflow type.

### Changed
- Removed `disable-model-invocation` from `implementer`, `feature-implementer`, `feature-tdd`, and `feature-e2e-verifier` so the `feature-web-developer` pipeline can invoke them.
- Feature development workflows (`workflow-feature-development-backend`, `workflow-feature-frontend-development`) now end with a single `/sdd-review` step instead of `/gap-analysis` + `/code-slop-review`.
- Description-first explicit-name rule for the skills that stay model-invokable (`implementer`, `feature-implementer`, `feature-tdd`, `sdd-review`, `feature-e2e-verifier`, `verify-with-curl`, `verify-with-playwright-mcp`): their descriptions now state they must be invoked only when named explicitly (by the user or by another skill), so they are no longer auto-selected by task inference.
- Workflow templates now use bare slash commands without the plugin prefix (`/sdd:deep-spec` → `/deep-spec`), matching how the skills are installed.
- `deep-spec` and the `init-feature` spec format: constraints and assumptions discovered during the interview or codebase scan are captured as `SP-n` entries under Specs, and the spec is written in the language the user writes in.
- `ask-first`: when an approved plan must change, the skill now stops, restates the updated plan, and waits for explicit re-approval before continuing.

### Removed
- `gap-analysis` skill — replaced by the Spec pass of `sdd-review`.
- `code-slop-review` skill and its reference docs — replaced by the Slop pass of `sdd-review`.
- `handoff` and `handoff-resume` skills and the README Handoff Workflow section.

> ⚠️ Correction: the `3.0.0` npm package was published before these deletions were committed, so the four skills above were still present in the published `3.0.0` package. They are removed in `3.1.0` — see that release.

## [2.0.0] - 2026-10-06

> ⚠️ **Breaking release.** The PRD layer was removed (`spec.md` is now the single source of truth), several skills and slash commands were renamed or removed, and the `docs/workflow.md` entry point moved from the `/workflow-generator` skill to the `sdd workflow` CLI command. Review the Changed and Removed sections before upgrading.

### Added
- `sdd workflow` CLI command that generates `docs/workflow.md` from built-in templates (interactive prompts, or non-interactive via `--type` and `--scope`).

### Changed
- Removed the `spec-to-prd` skill; PRD is no longer part of the workflow. `spec.md` is now the single source of truth.
- Renamed `prd-to-task` → `spec-to-task` (input is now `spec.md`).
- Renamed `prd-test-writer` → `spec-test-writer` (reads User Stories from `spec.md`).
- `deep-spec` spec format: design decisions now carry sequential `SP-n` IDs (no Reasoning line), and a `## User Stories` section (PRD-style table with `US-0n` / `AC-0n.m` IDs) was added.
- `init-feature` now generates `spec.md` instead of `prd.md` (`prd-format.md` → `spec-format.md`, `prd-writer-prompt.md` → `spec-writer-prompt.md`).
- Added `feature-tdd` skill: orchestrates Chicago TDD for each task in `feature.md` sequentially (one task per subagent). The Chicago TDD workflow is inlined into its `tdd-implementer` agent prompt.
- Removed human-in-the-loop confirmation gates from `feature-implementer`, `feature-e2e-verifier`, `spec-to-task`, and `init-feature` (they now run autonomously).
- Renamed the `## Design Decisions` spec section to `## Specs` (in both `deep-spec` and `init-feature` spec formats) to match the `SP-n` decision IDs.
- Fixed stale metadata: `sdd-utility` plugin name typo (`sdd-utilty`), outdated `sdd`/`sdd-frontend`/`sdd-utility` plugin descriptions and keywords (removed Jira, caveman, and non-existent skill names), and `README.md` (`sdd-utility` link, missing skills in tables).
- Bumped all plugin and marketplace metadata to `2.0.0`.
- Moved the six workflow templates into the CLI package (`cli/workflows/`) and updated the generated header to `Generated by sdd workflow`.
- Updated `README.md` and marketplace metadata to document `sdd workflow`.

### Removed
- `spec-to-prd` skill and its reference docs.
- `chicago-tdd` skill (its workflow now lives inside `feature-tdd`).
- `using-playwright-mcp` and `ui-heuristic-click-audit` frontend skills.
- `workflow-generator` skill and its reference templates; its behaviour is now provided by the `sdd workflow` CLI command.

## [1.1.0] - 2026-09-29

### Changed
- Published the package as `@onuraslan/sdd` and clarified the install/update workflow using `npx @onuraslan/sdd@latest install`.
- Aligned package, plugin metadata, and marketplace manifest versions to `1.1.0` across the project.
- Improved agent installation behaviour for Claude, Cursor, Codex, Windsurf, and OpenCode with target-specific config handling.
- Added safer reinstall logic to overwrite installs cleanly and treat duplicate MCP registrations as a no-op success.

### Fixed
- Corrected the OpenCode MCP config schema to use the expected local-command format.
- Fixed Claude MCP installation flow so an already-installed Playwright server does not fail the install step.
- Updated README installation guidance to make the difference between initial install and upgrade explicit.
- Resolved stale marketplace metadata and plugin version drift so published package metadata matches the release version.

## [1.0.4] - 2026-08-26

### Changed

### Fixed
- Apply patch for minor fixes and documentation updates; prepared for release.

## [1.0.3] - 2026-08-25

### Changed

### Fixed

## [1.0.3] - 2026-08-25
- Added `code-slop-review` skill and its layered reference docs (`structural-slop`, `test-slop`, `error-handling-slop`, `dead-code-slop`, `architecture-slop`).

- Renamed `sdd-utilty` → `sdd-utility` (git mv).
- Bumped package and plugin metadata to `1.0.3` (marketplace and `plugin.json` files updated).
- Fixed typos in multiple `SKILL.md` files: `spec-to-prd`, `prd-to-task`, and `workflow-generator`.
- Minor documentation clarifications and frontmatter consistency for skills.

## [1.0.2] - 2026-07-23

- Renamed `workflow-gateway` skill to `workflow-generator` (command: `/workflow-generator`) for clarity.
- Fixed typos in `prd-to-task` ("orhcestrator" → "orchestrator") and `chicago-tdd` ("? Done" → "Done").

### Fixed
## [1.0.1] - 2026-07-22

- Updated plugin and marketplace metadata versions from `1.0.0` to `1.0.1`.
- Added required `description` frontmatter fields to installable `SKILL.md` files so they are accepted by `skills.sh`.

### Fixed
- Resolved missing `description` frontmatter warnings for skill installation compatibility.

## [1.0.0] - 2026-07-22

### Added
- Initial changelog structure for the repository.
- Licensing clarification with a root `LICENSE` file.
- Documentation baseline for release notes and future version tracking.
- Initial Claude Code plugin suite structure for core, frontend, backend, and utility skills.
- `sdd/`, `sdd-frontend/`, `sdd-backend/`, and `sdd-utilty/` plugin organizations.
- Workflow-based skill documentation for spec-driven feature development and verification.
- MIT license declaration in metadata and README.

### Changed
- Repository documentation now includes explicit release note expectations.

### Fixed
- Missing repository-level license text file for MIT declaration consistency.
