# Feature: Design a feature through guided interview into a spec

## Overview
The `deep-spec` skill interviews the user about a feature design through zoom tours across L5:Domain, L4:System, and L3:Component. It asks one design question at a time with options, ASCII mocks, and a recommendation, tracks decisions in context, and on completion writes the feature spec following the spec format, then suggests `/sdd-developer`.

## Specs

### Skill Interface

**SP-1 — The skill is named `deep-spec` and is explicitly invoked only.**

**SP-2 — The interview aims for a shared understanding by surfacing hidden assumptions, converses and writes the spec in the language the user writes in, asks one question at a time, does not use a question tool, and does not implement, write code, or modify source files.**

### Zoom Tours

**SP-3 — Zoom levels are `L5:Domain` (the problem), `L4:System` (between modules), and `L3:Component` (inside a module).**

**SP-4 — The skill tracks the current zoom level starting at the optimal zoom level, the current tour starting at 1, and the question count per tour.**

**SP-5 — Step 1 announces the starting tour and level and explores the codebase at the current zoom level once per tour.**

**SP-6 — Step 2 thinks through the next design question at the current zoom level and announces the tour, level, and question number.**

**SP-7 — Step 3 asks one design question with options A/B/C, an ASCII mock for each option, and a recommended option with a one-line reason.**

**SP-8 — After each answer, the decision is kept in context and not written to a file; if more meaningful questions exist at the zoom level the flow loops to Step 2, otherwise it proceeds to the End of Tour.**

**SP-9 — End of Tour announces the completed level and offers A) Zoom deeper to the next lower level or B) Done — finalize spec, with a recommended option and one-line reason. At L4 it recommends Done unless the user asks to go deeper; at L3 only the Done option is offered.**

**SP-10 — Choosing Zoom deeper starts the next tour at the deeper level, keeps the asked questions intact, and probes only new deeper questions without re-asking earlier questions.**

### Spec Output

**SP-11 — Choosing Done writes the feature spec directly from the collected decisions from all tours.**

**SP-12 — The written spec has an Overview, categorized Specs with continuous sequential `SP-N` IDs and no Reasoning lines, a User Stories table with `US-NN` IDs, `AC-NN.n` criteria, and priorities, and an optional Visual Mock when visual decisions exist. User stories and acceptance criteria are derived only when design decisions imply user-facing behavior, without fabricating untouched needs.**

**SP-13 — After writing the spec, the skill suggests `/sdd-developer` as the next step.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want a structured design interview so that every design decision is explored before writing a spec | - AC-01.1 The skill moves through zoom levels Domain, System, and Component via tours<br>- AC-01.2 Each question is asked one at a time with options, ASCII mocks, and a recommendation<br>- AC-01.3 Decisions stay in context and deeper tours never re-ask earlier questions | Must have |
| US-02 | As a user, I want control over when the interview ends and how deep it goes so that the spec matches my intended detail | - AC-02.1 End of tour offers zoom deeper or done, with only done at the deepest level<br>- AC-02.2 At L4 done is recommended unless I ask to go deeper<br>- AC-02.3 Choosing done writes the spec from collected decisions | Must have |
| US-03 | As a user, I want the spec written in the standard format and in my language so that it is ready for development | - AC-03.1 The spec is written in the user's language<br>- AC-03.2 The spec follows the spec format with categorized sequential SP IDs and User Stories with AC IDs<br>- AC-03.3 After writing, the skill suggests `/sdd-developer` | Must have |
| US-04 | As a user, I want the interview not to touch source files so that it is safe for exploring design options | - AC-04.1 The skill does not implement code or modify source files<br>- AC-04.2 It writes only the spec upon completion | Should have |
