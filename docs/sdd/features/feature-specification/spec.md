# Feature: Design a feature through guided interview into a spec

## Overview
The `deep-spec` skill interviews the user about a feature design through zoom tours across L5:Domain, L4:System, and L3:Component. It asks one design question at a time with options, ASCII mocks, and a recommendation, tracks decisions in context, and on completion writes `docs/sdd/features/<name>/spec.md` following the spec format, then suggests `/sdd-developer`.

## Specs

### Skill Interface

**SP-1 — The skill is named `deep-spec`, is explicitly invoked only (`disable-model-invocation: true`), and its instructions live in `sdd/skills/deep-spec/SKILL.md` with the spec format in `sdd/skills/deep-spec/spec-format.md`.**

**SP-2 — The interview converses and writes the spec in the language the user writes in, asks one question at a time, does not use a question tool, and does not implement, write code, or modify source files.**

### Zoom Tours

**SP-3 — Zoom levels are `L5:Domain` (the problem), `L4:System` (between modules), and `L3:Component` (inside a module).**

**SP-4 — The skill tracks `currentZoom` starting at the optimal zoom level, `currentTour` starting at 1, and `tourQuestions` per tour.**

**SP-5 — Step 1 announces `🎯 Starting Tour {N} at L{M}: {LevelName}...` and explores the codebase at the current zoom level once per tour.**

**SP-6 — Step 2 deep-thinks the next design question at the current zoom level and announces `🎯 Tour {N} (L{M}: {LevelName}) — Question {K}`.**

**SP-7 — Step 3 asks one design question with options A/B/C, an ASCII mock for each option, and a `✅ Recommended: [A/B/C] — [one-line reason]` line.**

**SP-8 — After each answer, the decision is kept in context and not written to a file; if more meaningful questions exist at the zoom level the flow loops to Step 2, otherwise it proceeds to the End of Tour.**

**SP-9 — End of Tour announces `🎯 Tour {N} complete at L{M}: {LevelName}.` and offers A) Zoom deeper to Tour {N+1} at L{M-1} or B) Done — finalize spec. At L4 it recommends Done unless the user asks to go deeper; at L3 only the Done option is offered.**

**SP-10 — Choosing Zoom deeper starts the next tour at the deeper level, keeps `askedQuestions` intact, and probes only new deeper questions without re-asking earlier questions.**

### Spec Output

**SP-11 — Choosing Done reads the spec format and writes `docs/sdd/features/<feature-name>/spec.md` directly from the collected decisions from all tours.**

**SP-12 — The written spec has an Overview, categorized Specs with continuous sequential `SP-N` IDs and no Reasoning lines, a User Stories table with `US-NN` IDs, `AC-NN.n` criteria, and priorities, and an optional Visual Mock when visual decisions exist.**

**SP-13 — After writing the spec, the skill suggests `/sdd-developer` as the next step.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want a structured design interview so that every design decision is explored before writing a spec | - AC-01.1 The skill moves through zoom levels Domain, System, and Component via tours<br>- AC-01.2 Each question is asked one at a time with options, ASCII mocks, and a recommendation<br>- AC-01.3 Decisions stay in context and deeper tours never re-ask earlier questions | Must have |
| US-02 | As a user, I want control over when the interview ends and how deep it goes so that the spec matches my intended detail | - AC-02.1 End of tour offers zoom deeper or done, with only done at the deepest level<br>- AC-02.2 At L4 done is recommended unless I ask to go deeper<br>- AC-02.3 Choosing done writes the spec file from collected decisions | Must have |
| US-03 | As a user, I want the spec written in the standard format and in my language so that it is ready for development | - AC-03.1 The spec is written to `docs/sdd/features/<feature-name>/spec.md` in the user's language<br>- AC-03.2 The spec follows the spec format with categorized sequential SP IDs and User Stories with AC IDs<br>- AC-03.3 After writing, the skill suggests `/sdd-developer` | Must have |
| US-04 | As a user, I want the interview not to touch source files so that it is safe for exploring design options | - AC-04.1 The skill does not implement code or modify source files<br>- AC-04.2 It writes only the spec file upon completion | Should have |
