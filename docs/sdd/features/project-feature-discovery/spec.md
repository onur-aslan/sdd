# Feature: Discover existing features and write specs for them

## Overview
The `load-project-features` skill scans a codebase to identify existing features and writes a spec for each one. It analyzes external interfaces and architectural layers, spawns one Explore subagent to discover features through vertical slices, presents the feature list, spawns one general-purpose spec writer subagent to write the specs, and reports the results.

## Specs

### Skill Structure

**SP-1 — The skill is named `load-project-features`, is explicitly invoked only, and its references are `references/explorer-prompt.md`, `references/spec-writer-prompt.md`, and `references/spec-format.md`.**

**SP-2 — The workflow consists of external interface analysis, feature discovery with an Explore subagent, feature selection, spec writing with a general-purpose subagent, and result reporting.**

### External Interface Analysis

**SP-3 — Step 1 announces `Step 1: Analyzing external interfaces...` and analyzes the codebase to identify architectural layers and external interfaces.**

**SP-4 — Step 1 shows the layers as an ASCII diagram and lists all bottom external interfaces.**

### Feature Discovery

**SP-5 — Step 2 announces `Step 2: Discovering features...`, spawns one Explore subagent using the explorer prompt with the layer structure and bottom external interfaces as input context, and waits for it to complete.**

**SP-6 — The explorer prompt instructs the subagent to document only what exists, with no improvements, alternatives, or prescriptive language.**

**SP-7 — The explorer traces vertical slices from each top entry point through its path to a bottom external interface and groups slices sharing the same user capability or data boundary into features.**

**SP-8 — Each feature gets a lowercase hyphen-separated feature key and a generic user-capability-based name; the report includes feature key, name, vertical slices, entry points, bottom interfaces, current behavior, and data flow.**

### Feature Selection and Spec Writing

**SP-9 — Step 3 shows the user the identified feature list and processes all identified features unless the user specified particular features when invoking the skill.**

**SP-10 — Step 4 announces `Step 4: Spawning spec writer subagent...`, spawns one general-purpose subagent using the spec writer prompt with each selected feature's name, key, and description, and waits for it to complete.**

**SP-11 — The spec writer writes one spec per selected feature to `docs/sdd/features/<feature-key>/spec.md` following the spec format.**

**SP-12 — The spec format defines an Overview, categorized Specs with continuous sequential `SP-N` IDs and no Reasoning lines, a User Stories table with `US-NN` IDs, `AC-NN.n` criteria, and priorities, and an optional Visual Mock section.**

### Completion

**SP-13 — Step 5 announces `Step 5: Spec generation complete`, reports the results to the user, and suggests `/commit` to commit the generated specs.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want the codebase's existing features discovered and documented so that the project has current specs | - AC-01.1 Step 1 presents architectural layers as an ASCII diagram and lists bottom external interfaces<br>- AC-01.2 One Explore subagent discovers features from vertical slices and reports feature keys, descriptions, entry points, and data flow<br>- AC-01.3 The discovered feature list is shown to the user and all features are processed unless specific ones were requested | Must have |
| US-02 | As a user, I want specs generated in a consistent format so that they are usable by development skills | - AC-02.1 One general-purpose subagent writes specs for selected features to `docs/sdd/features/<feature-key>/spec.md`<br>- AC-02.2 Each spec follows the spec format with Overview, categorized SP IDs, User Stories, and required AC IDs<br>- AC-02.3 After completion the skill reports results and suggests `/commit` | Must have |
| US-03 | As a user, I want discovery to document only what exists so that specs do not invent behavior | - AC-03.1 The explorer prompt forbids improvements, alternatives, and prescriptive language<br>- AC-03.2 Features are grouped by user capability or data boundary rather than technical layers | Should have |
