# Feature: Explore a technical question conversationally

## Overview
The `brainstorm` skill explores a technical question or idea in a read-only, repo-grounded conversation. It compares realistic options, separates verified facts from assumptions, gives recommendations with what would change them, and can write an optional handoff document that is committed and pushed after approval.

## Specs

### Skill Interface

**SP-1 — The skill is named `brainstorm`, is explicitly invoked only, and accepts a `<question or idea>` argument.**

**SP-2 — The skill converses in the user's language and is read-only: it does not write code, specs, or files except the optional handoff.**

### Conversational Flow

**SP-3 — The flow runs iteratively rather than one-shot: each turn takes one point further, lets the user steer, and revisits earlier steps as needed until the user ends it.**

**SP-4 — Each turn grounds the discussion in the repository when one exists and clarifies the actual problem and whether evidence supports it.**

**SP-5 — The skill compares realistic options, always including adding nothing, covering trade-offs, impact on code/data/operations, and how hard each is to reverse.**

**SP-6 — The skill gives a recommendation and what would change it, without shifting the recommendation just to agree, and separates verified facts from assumptions.**

**SP-7 — Responses stay conversational and short, asking a question only when it changes the analysis and going deeper only on request.**

**SP-8 — When helpful, the skill explains visually with a before/after or flow diagram for architecture and data flow or a short table for comparing options, using a format the current interface can render and keeping text to what the visual does not show.**

**SP-9 — When the discussion concludes or on request, the skill offers a handoff.**

### Handoff and Next Step

**SP-10 — The handoff is written to `docs/handoffs/<date>-<topic>.md` and includes the question and context, decision or `undecided`, options and why they were rejected, assumptions marked as unverified, open questions, next step, and a diagram of the chosen option.**

**SP-11 — The handoff must be understandable without the conversation and must mark what is decided and what is open so a next session neither reopens decisions nor treats open points as settled.**

**SP-12 — The skill shows the handoff and waits for approval, then commits only the handoff file and pushes when the repository has a remote, following the commit rules in `/commit`.**

**SP-13 — After committing, the skill suggests one ready-to-run next step referencing the handoff: an approval-first implementation such as `/ask-first` for small changes or a spec session such as `/deep-spec` for large ones.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want to explore a technical question conversationally without implementation so that I can think through options safely | - AC-01.1 The skill converses in my language and works read-only except for an optional handoff<br>- AC-01.2 It grounds the discussion in the repo, clarifies the problem and evidence, and compares realistic options including adding nothing<br>- AC-01.3 It separates verified facts from assumptions and gives a recommendation with what would change it | Must have |
| US-02 | As a user, I want an optional written handoff so that decisions and open points survive to the next session | - AC-02.1 The handoff is written to `docs/handoffs/<date>-<topic>.md` with context, decision, rejected options, unverified assumptions, open questions, next step, and a diagram<br>- AC-02.2 The handoff marks decided versus open and is understandable without the conversation<br>- AC-02.3 It is shown and committed only after approval, then pushed when a remote exists | Should have |
| US-03 | As a user, I want a suggested next step so that I can continue the work from the handoff | - AC-03.1 After commit the skill suggests a ready-to-run command referencing the handoff<br>- AC-03.2 Small changes suggest `/ask-first` and large ones suggest `/deep-spec` | Could have |
