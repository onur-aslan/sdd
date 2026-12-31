# Feature: Reproduce, diagnose, and fix a bug

## Overview
The `bug-fix` skill autonomously reproduces, diagnoses, and fixes a bug using a bounded loop with independent attempt limits for reproduction and fix-and-verify. It supports a text result by default and a JSON result mode that commits a verified fix and returns one schema-conformant JSON object without further questions.

## Specs

### Arguments and Behavior

**SP-1 — The skill is named `bug-fix`, is explicitly invoked only, and fixes bugs autonomously without asking questions or waiting for approval.**

**SP-2 — `max_turns` is the maximum attempts per phase, defaults to 5, and must be a positive integer; invalid values are reported and the run stops.**

**SP-3 — `--output <text|json>` selects the result format and defaults to `text`; any value other than `text` or `json` is reported and the run stops.**

### Workflow

**SP-4 — The flow analyzes code and logs, reproduces the bug using suitable tools, applies a minimal fix once reproduced, verifies the fix, and repeats after analyzing evidence and reassessing the root cause on failure.**

**SP-5 — The bug is reproduced before code is changed; for backend bugs a failing test is prioritized among suitable tools.**

**SP-6 — If the bug cannot be reproduced within the attempt limit, no fix is attempted and the result is `not_reproduced` with the available evidence.**

**SP-7 — The root cause is identified and the smallest effective fix is applied; tests exercise the real code path with mocking only external dependencies when appropriate, and tests are never weakened, skipped, or deleted to pass.**

**SP-8 — `max_turns` applies independently to the reproduction phase and the fix-and-verify phase; each reproduction attempt counts as one turn and each fix-plus-verification iteration counts as one turn, with the initial attempt counted.**

**SP-9 — When either phase reaches its limit without success, the run stops and returns the outcome, evidence, and unresolved issues.**

**SP-10 — If verification fails, the evidence is analyzed and the root cause reassessed before another fix attempt; success is never claimed without verification.**

**SP-11 — If tools or infrastructure are unavailable, possible checks are completed and the limitations are recorded in the result.**

### Results and Commit

**SP-12 — In text mode the result summarizes root cause, changes, attempts used per phase, verification results, and unresolved issues or limitations; text mode never commits and suggests `/commit` after a verified fix.**

**SP-13 — With `--output json` and `status: fixed`, only the files changed by the fix are committed with a concise `fix: <summary>` message, without pushing; unrelated changes, secrets, and generated artifacts are never committed, and only files in `fix.files_changed` are staged or committed.**

**SP-14 — If the commit fails, the repository is not a Git repository, or no files changed, `commit.created` is `false`, other commit fields are `null` or `[]`, and the reason is recorded in `limitations`.**

**SP-15 — JSON mode reads `references/json-output.md` before the final response, commits the verified fix first, and returns exactly one JSON object matching the schema with no prose or Markdown fences and all fields present.**

**SP-16 — The JSON schema contains `skill` (`"bug-fix"`), `status` (`fixed`, `not_reproduced`, `unresolved`, or `blocked`), `max_turns`, `bug` (`description`, `root_cause`), `reproduction` (`reproduced`, `attempts`, `evidence`), `fix` (`attempted`, `attempts`, `summary`, `files_changed`), `verification` (`verified`, `checks` with `tool`, `target`, `passed`, `details`), `commit` (`created`, `hash`, `branch`, `message`, `files`), `unresolved_issues`, and `limitations`.**

**SP-17 — JSON output uses `null`, `false`, `0`, or `[]` for non-applicable values, reports only an actually created commit, never fabricates a hash or claims an unverified commit, and never includes secrets, credentials, or full log dumps.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer, I want bugs fixed autonomously with a bounded reproduce and verify loop so that fixes are evidence-based | - AC-01.1 The skill reproduces the bug before changing code and applies the smallest effective fix<br>- AC-01.2 Reproduction and fix-and-verify each have independent limits from max_turns<br>- AC-01.3 Failure to reproduce stops without a fix and reports not_reproduced with evidence | Must have |
| US-02 | As a developer, I want invalid arguments rejected clearly so that runs are predictable | - AC-02.1 Invalid max_turns or output values are reported and the run stops<br>- AC-02.2 max_turns defaults to 5 and must be a positive integer<br>- AC-02.3 `--output` defaults to text and accepts only text or json | Should have |
| US-03 | As a developer, I want a text summary of the fix so that I can review it before committing | - AC-03.1 Text mode summarizes root cause, changes, attempts, verification, and unresolved issues<br>- AC-03.2 Text mode never commits and suggests /commit after a verified fix | Should have |
| US-04 | As an automation consumer, I want one JSON result and a committed verified fix so that the outcome can be parsed reliably | - AC-04.1 In JSON mode a verified fix commits only changed files with a `fix: <summary>` message and no push<br>- AC-04.2 The final response is exactly one JSON object matching the schema without fences or prose<br>- AC-04.3 Commit failures or missing changes produce `commit.created: false` with reasons in limitations | Must have |
