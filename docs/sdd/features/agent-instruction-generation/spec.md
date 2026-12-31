# Feature: Turn repeated historical asks/corrections into agent instruction files

## Overview
The `history-to-rules` skill reviews past session history and repository files to learn repository commands and conventions, extracts recurring non-inferable rules, writes them to `AGENTS.md` after approval, and references that file from `CLAUDE.md` when it exists. It then commits only the changed files and pushes when a remote exists.

## Specs

### Learning and Extraction

**SP-1 — The skill is named `history-to-rules`, is explicitly invoked only, and lives in `sdd/skills/history-to-rules/SKILL.md`.**

**SP-2 — Step 1 learns the repository's commands, conventions, and existing agent instructions.**

**SP-3 — Step 2 finds what the user repeatedly asked or corrected in past sessions for this repository and model.**

**SP-4 — Step 3 keeps only rules an agent cannot infer from the code and that are still true in the repository.**

**SP-5 — Step 6 never includes secrets or raw session quotes.**

### Writing Instruction Files

**SP-6 — Step 4 writes the extracted rules briefly in `AGENTS.md`.**

**SP-7 — If `CLAUDE.md` exists, it is kept, references `AGENTS.md` with `@AGENTS.md`, and retains only Claude-specific or model-specific rules.**

**SP-8 — Model-specific rules go in that agent's own file; if no such file exists, they are labeled in `AGENTS.md`.**

**SP-9 — Step 5 updates existing files without discarding the team's rules.**

**SP-10 — Step 7 shows the changes and their sources and writes only after approval.**

### Commit

**SP-11 — After writing, the skill commits only the files it changed and pushes when the repository has a remote, following the commit rules in `/commit`.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want recurring corrections from past sessions turned into project rules so that agents stop repeating mistakes | - AC-01.1 The skill reads past session history and repository files to learn commands, conventions, and existing agent instructions<br>- AC-01.2 It keeps only recurring rules that cannot be inferred from code and are still true in the repository<br>- AC-01.3 It never includes secrets or raw session quotes | Must have |
| US-02 | As a team, I want rules stored in `AGENTS.md` and referenced from `CLAUDE.md` so that multiple agents share one source of truth | - AC-02.1 Rules are written briefly in `AGENTS.md`<br>- AC-02.2 Existing `CLAUDE.md` is kept, references `@AGENTS.md`, and keeps only Claude- or model-specific rules<br>- AC-02.3 Existing files are updated without discarding team rules and model-specific rules go in that agent's file or are labeled in `AGENTS.md` | Should have |
| US-03 | As a developer, I want to review changes before they are written and committed so that unexpected rules are not added | - AC-03.1 The skill shows the changes and their sources and writes only after approval<br>- AC-03.2 It commits only the files it changed and pushes when a remote exists following `/commit` rules | Should have |
