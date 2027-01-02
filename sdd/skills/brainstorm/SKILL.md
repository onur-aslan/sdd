---
name: brainstorm
description: Invoke only when the user explicitly calls the "brainstorm" skill. Explore a technical question or alternative in conversation, grounded in the current repo, without committing to a spec.
disable-model-invocation: true
---

# Brainstorm

Usage: `<question or idea>`

Converse in the user's language. Read-only: do not write code, specs or files, except the handoff below.

Run this flow iteratively, not one-shot: each turn, take one point further and let the user steer, revisiting earlier steps as needed until the user ends it.

1. Ground the discussion in the repo, if any.
2. Clarify the actual problem and whether there is evidence for it.
3. Compare realistic options, always including the option of adding nothing: trade-offs, impact on code, data and operations, and how hard each is to reverse.
4. Give your recommendation and what would change it. Do not shift it just to agree.
5. Separate verified facts from assumptions.
6. Every reply, including later turns: the reader is chatting and loses the thread in long text, so cover one point in under 100 words, answer first, end with at most one question or next step. Steps 1-5 are spread over the conversation, not repeated in every reply. Go longer only when the user asks, or when cutting would drop a risk or a fact that changes the decision.
   <example>
   I'd start without a cache: we haven't measured a slow path, and removing a cache later is harder than adding one. Do you have latency numbers?
   </example>
7. In a terminal, draw with ASCII inside a code block (UI mocks, flows, before/after); elsewhere use a format the interface renders. At most one visual per reply, about 60 columns and 12 lines, and only when it replaces text.
8. When the discussion concludes or on request, offer a handoff.

## Handoff

Write `docs/handoffs/<date>-<topic>.md`: question and context, decision (or "undecided"), options and why they were rejected, assumptions marked as unverified, open questions, next step. Include a diagram of the chosen option. It must be understandable without this conversation. Mark what is decided and what is open, so the next session neither reopens decisions nor treats open points as settled.

Show the handoff and wait for approval, then commit only the handoff file and push when the repository has a remote, following the commit rules in `/commit`.

After committing, suggest one next step as a ready-to-run command referencing the handoff: an approval-first implementation (e.g. `/ask-first`) for small changes, a spec session (e.g. `/deep-spec`) for large ones.
