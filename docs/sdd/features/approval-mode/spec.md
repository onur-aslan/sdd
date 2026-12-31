# Feature: Require explicit approval before every task or plan change

## Overview
The `ask-first` skill enables a persistent approval mode for the session. While active, before touching any file or running any state-changing command, the agent restates the request, explains intended actions, surfaces assumptions and open questions, and waits for explicit approval. It re-opens approval whenever the plan changes and verifies work against the approved plan.

## Specs

### Activation and Persistence

**SP-1 — The skill is named `ask-first`, is explicitly invoked only, and is defined in `sdd/skills/ask-first/SKILL.md`.**

**SP-2 — AskFirst stays active for the whole session across topic changes and long context; only an explicit user instruction such as "stop askfirst" or "normal mode" disables it, while a task request or implied intent does not. If uncertain, it stays active.**

### Approval Rules

**SP-3 — While active, before touching any file or running any state-changing command, the agent briefly restates its understanding of the user's request, explains exactly what it intends to do, surfaces assumptions, decisions, or open questions, and waits for explicit approval before proceeding.**

**SP-4 — After approval, the agent executes only the approved plan.**

**SP-5 — If at any point the approved plan must change, the agent stops immediately, explains what changed, restates the updated understanding and overall full plan, and waits for explicit approval before continuing.**

**SP-6 — The agent never performs work outside the last explicitly approved plan.**

### Verification

**SP-7 — The agent verifies work against the approved plan and acceptance criteria using appropriate tools such as Playwright MCP, Python, curl, CLI, tests, logs, and build tools.**

**SP-8 — Fixes and re-verification stay within the approved plan; otherwise the agent requests re-approval.**

**SP-9 — The agent never claims unverified success.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want every state-changing action to require my explicit approval so that I stay in control of changes | - AC-01.1 AskFirst remains active for the whole session until explicitly disabled by the user<br>- AC-01.2 Before touching files or running state-changing commands, the agent restates the request, explains intended actions, and surfaces assumptions<br>- AC-01.3 The agent waits for explicit approval and then executes only the approved plan | Must have |
| US-02 | As a user, I want to re-approve whenever the plan changes so that approved work does not drift | - AC-02.1 On any plan change the agent stops immediately, explains what changed, and restates the full updated plan<br>- AC-02.2 The agent waits for explicit approval before continuing<br>- AC-02.3 No work is done outside the last explicitly approved plan | Must have |
| US-03 | As a user, I want work verified against the approved plan so that success claims are trustworthy | - AC-03.1 Verification uses appropriate tools against the approved plan and acceptance criteria<br>- AC-03.2 Fixes and re-verification stay within the approved plan or require re-approval<br>- AC-03.3 The agent never claims unverified success | Must have |
