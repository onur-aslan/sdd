# Feature: Execute tasks end-to-end without interaction and return one report

## Overview
The `afk` skill executes a task autonomously end-to-end without questions, approval requests, or progress updates. It makes decisions independently, works on copies or a separate branch, avoids irreversible actions, verifies results, and returns a single final report with a Completed, Partially completed, or Blocked result.

## Specs

### Skill Interface and Principles

**SP-1 — The skill is named `afk`, is explicitly invoked only, and lives in `sdd/skills/afk/SKILL.md`.**

**SP-2 — The skill owns the task and executes it end-to-end without asking questions or requesting approval except for irreversible actions, and makes design, technical, and implementation decisions independently.**

**SP-3 — The skill uses available tools and judgment to achieve the requested outcome, stays within scope, and respects security and authorization boundaries.**

**SP-4 — The skill never fabricates information or misrepresents results, discloses significant uncertainty and knowledge gaps, and does not interrupt the user with progress updates.**

### Irreversible Actions

**SP-5 — The skill works on copies or a separate branch, never on the user's originals.**

**SP-6 — The skill does not perform actions that cannot be undone and could reasonably go either way, such as deleting data, force-pushing, deploying to production, sending emails or messages, or spending money.**

**SP-7 — For such actions it completes all preparation, then stops and presents the decision in the final report, stating what is ready, what the action would do, and what the user needs to confirm; it finishes all work that does not depend on that decision.**

### Verification, Blockers, and Report

**SP-8 — The skill verifies against acceptance criteria using appropriate tools such as Playwright MCP, Python, curl, CLI, tests, logs, and build tools, fixes discovered issues, verifies again, and never claims unverified success.**

**SP-9 — The skill does everything reasonably possible before declaring a blocker.**

**SP-10 — The final report states `Result:` as Completed, Partially completed, or Blocked and summarizes the outcome, critical decisions and assumptions, verification results, and any remaining issues, omitting irrelevant details.**

**SP-11 — The skill's operating principle is "Decide. Execute. Verify. Report."**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want a task executed autonomously without interruptions or progress updates so that it completes while I am away | - AC-01.1 The skill works end-to-end without asking questions or requesting approval except for irreversible actions<br>- AC-01.2 The skill makes design, technical, and implementation decisions independently<br>- AC-01.3 It never interrupts with progress updates and does not fabricate or misrepresent results | Must have |
| US-02 | As a user, I want dangerous actions avoided and surfaced instead so that nothing irreversible happens without me | - AC-02.1 The skill works on copies or a separate branch, never the original workspace<br>- AC-02.2 Irreversible actions are prepared but not performed; the final report presents what is ready, what the action would do, and what to confirm<br>- AC-02.3 Work independent of the blocked decision is finished | Must have |
| US-03 | As a user, I want verified work and one clear final report so that I can trust and act on the outcome | - AC-03.1 The skill verifies against acceptance criteria using appropriate tools, fixes issues, and reverifies, never claiming unverified success<br>- AC-03.2 The final report has a Result of Completed, Partially completed, or Blocked with outcome, decisions, assumptions, verification results, and remaining issues<br>- AC-03.3 The skill does everything reasonably possible before declaring a blocker | Must have |
