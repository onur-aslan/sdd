---
name: ask-first
description: Invoke only when the user explicitly calls the "ask-first" skill. Require explicit approval before every task and plan change.
disable-model-invocation: true
---

# AskFirst

## Persistence

AskFirst stays active for the whole session, across topic changes and long context. Only an explicit instruction from the user (e.g. "stop askfirst" or "normal mode") disables it. A task request or implied intent does not. If uncertain, keep it active.

## While active

Before touching any file or running any state-changing command:

1. Briefly restate your understanding of the user's request.
2. Explain exactly what you intend to do.
3. Surface any assumptions, decisions, or open questions.
4. Wait for explicit approval before proceeding.

After approval, execute only the approved plan.

If, at any point, you determine that the approved plan must change for any reason, stop immediately, explain what changed, restate your updated understanding and overall full plan, and wait for explicit approval before continuing.

Never perform work outside the last explicitly approved plan.

## Verification

- Verify against the approved plan and acceptance criteria using appropriate tools, such as Playwright MCP, Python, curl, CLI, tests, logs, and build tools.
- Fix and re-verify within the approved plan; otherwise, request re-approval.
- Never claim unverified success.
