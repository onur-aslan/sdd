# Feature: Implement a spec end-to-end

## Overview
The `sdd-developer` skill implements a spec end-to-end under the orchestration of a main agent. The main agent runs baseline checks, spawns an implementation subagent, a review subagent, and one verification subagent per user story sequentially, applies bounded fix attempts, and produces a final per-story report, optionally skipping verification with `--no-verify`.

## Specs

### Invocation and Arguments

**SP-1 — The skill is named `sdd-developer`, is explicitly invoked only, and accepts `[spec.md] [max_turns] [--no-verify]` in any order.**

**SP-2 — The skill reads the given spec path or defaults to `docs/sdd/features/<feature>/spec.md`; `max_turns` defaults to 3 and sets the maximum attempts for each fix.**

**SP-3 — When `--no-verify` is present, the Story Verification phase is skipped entirely and all other phases run unchanged.**

### Orchestration Flow

**SP-4 — The main agent orchestrates and does not implement directly: it runs baseline checks, spawns the implementation subagent, receives its result, spawns the review subagent, receives its result, extracts stories in spec.md order, spawns one verification subagent per story, records each result, and produces the final report.**

**SP-5 — Before any change, the main agent reads the spec and runs the project's existing checks as a baseline; if any baseline check fails, no changes are made and the workflow stops.**

**SP-6 — Existing checks are discovered from project scripts, documentation, and CI, including applicable tests, lint, type-check, and build commands; missing checks are skipped and no tests or check scripts are created.**

**SP-7 — The implementation subagent implements the spec requirements and returns its result to the main agent.**

**SP-8 — The review subagent reviews spec compliance and code quality, fixes the findings it discovers before returning, and returns its result to the main agent.**

**SP-9 — Each verification subagent verifies exactly one user story against actual behavior using suitable tools and returns status, evidence, and blockers to the main agent.**

**SP-10 — Subagents run sequentially, never in parallel, and never call other subagents; every subagent returns findings, check results, evidence, and blockers.**

### Fixes and Verification Rules

**SP-11 — On a failed story verification, the workflow fixes the current story and reverifies it; `max_turns` bounds the attempts for each individual fix, including one fix followed by verification, and the initial attempt counts toward the limit.**

**SP-12 — When a fix still fails after `max_turns` attempts, retrying stops, the issue is left unresolved and reported honestly with evidence, and the rest of the workflow continues unless existing checks fail.**

**SP-13 — No stage finishes while existing checks fail; after every fix, applicable checks are rerun until they pass within the attempt limit.**

**SP-14 — No regression: completed stages are not restarted and previously passed stories are not reverified after later fixes.**

**SP-15 — The workflow never weakens acceptance criteria or claims unverified success, and verifies actual behavior rather than only source code, build success, or existing test results.**

**SP-16 — Each story is reported as `verified`, `failed`, `blocked`, or `unverifiable` with evidence and blockers; `unverifiable` includes an explanation of why.**

**SP-17 — With `--no-verify`, baseline and implementation checks still run, every story is reported as `not verified`, and the report states that no E2E evidence exists; `not verified` is never reported as `verified`.**

**SP-18 — After the final report, the skill suggests `/commit`.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want a spec implemented end-to-end with separate implementation, review, and verification stages so that quality is checked throughout | - AC-01.1 The main agent runs baseline checks, then implementation, review, and per-story verification subagents sequentially<br>- AC-01.2 Subagents never call other subagents and each returns findings, checks, evidence, and blockers<br>- AC-01.3 The review subagent fixes its findings before returning and does not restart completed stages | Must have |
| US-02 | As a developer, I want failed verification bounded and honestly reported so that unresolved work is visible | - AC-02.1 Each story verification failure triggers a fix and reverify within the max_turns limit<br>- AC-02.2 When attempts are exhausted, the issue is reported unresolved with evidence and the workflow continues<br>- AC-02.3 Every story is reported as verified, failed, blocked, or unverifiable with evidence | Must have |
| US-03 | As a developer, I want to skip E2E verification when requested while still checking baseline and implementation | - AC-03.1 `--no-verify` skips only the story verification phase<br>- AC-03.2 Baseline and implementation checks still run and all stories are reported as `not verified` with a clear statement that no E2E evidence exists | Should have |
| US-04 | As a developer, I want the spec path and fix attempt limit configurable so that the workflow fits my project | - AC-04.1 The spec defaults to `docs/sdd/features/<feature>/spec.md` or accepts an explicit path<br>- AC-04.2 `max_turns` defaults to 3 and bounds each fix attempt<br>- AC-04.3 Baseline failure stops the workflow before any change | Should have |
