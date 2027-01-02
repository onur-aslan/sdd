# Feature: Discover existing features and write specs for them

## Overview
The `load-project-features` skill scans a codebase to identify existing core business-level (L5)
features and writes a business-level spec for each one. It analyzes domain capabilities, discovers
core business-level features, presents the core feature list, writes the specs, and reports the results.

## Specs

### Skill Structure

**SP-1 — The skill is named `load-project-features`, is explicitly invoked only, and has an explorer prompt, a spec writer prompt, and a spec format.**

**SP-2 — The workflow consists of domain analysis, core feature discovery, core feature selection, spec writing, and result reporting.**

### Domain Analysis

**SP-3 — The skill announces `Step 1: Analyzing domain capabilities...` and analyzes the codebase to identify business-level (L5) capabilities, actors, business rules, and data boundaries, not technical layers or components.**

**SP-4 — Domain analysis shows the domain map as an ASCII diagram and lists the identified domain capabilities.**

### Feature Discovery

**SP-5 — Feature discovery announces `Step 2: Discovering features...`, runs one Explore subagent using the explorer prompt with the domain capabilities and data boundaries as input context, and waits for it to identify core business-level features.**

**SP-6 — The explorer prompt instructs the subagent to document only what exists, with no improvements, alternatives, or prescriptive language.**

**SP-7 — The explorer identifies core business-level features from user and domain capabilities and data boundaries that are central to the product's main purpose for its primary actors, groups related capabilities into one feature without creating a separate feature for each capability, screen, or command, and does not use technical layers, modules, components, files, or functions.**

**SP-8 — Each feature gets a lowercase hyphen-separated feature key and a generic domain-capability name; the report includes feature key, name, actors, capabilities, domain rules, data boundary, and current behavior, with no technical paths or implementation details.**

### Feature Selection and Spec Writing

**SP-9 — The skill shows the user the identified core feature list and processes all core features; it does not ask the user to select features.**

**SP-10 — Spec writing announces `Step 4: Spawning spec writer subagent...`, runs one general-purpose spec writer subagent with each selected feature's name, key, actors, capabilities, domain rules, data boundary, and current behavior, and waits for it to complete.**

**SP-11 — The spec writer writes one business-level spec per selected feature following the spec format.**

**SP-12 — The spec format defines an Overview, categorized Specs with continuous sequential `SP-N` IDs and no Reasoning lines, a User Stories table with `US-NN` IDs, `AC-NN.n` criteria, and priorities, and omits the Visual Mock section.**

### Completion

**SP-13 — The skill announces `Step 5: Spec generation complete`, reports the results to the user, and suggests `/commit` to commit the generated specs.**

### Business Level

**SP-14 — Generated specs stay at the business level: they describe actors, capabilities, business rules, and user-visible outcomes, and omit file paths, modules, components, functions, endpoints, schemas, implementation steps, and Visual Mock sections.**

**SP-15 — Only core business-level features get specs; supporting, secondary, admin, settings, and utility features are left out so the user can add them later, for example through `/commit` when they are implemented.**

**SP-16 — Generated specs contain only business-level decisions directly confirmed by the code; technical details and behavior the scan cannot verify are left out without guessing.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want the codebase's existing core features discovered and documented so that the project has current specs | - AC-01.1 Domain analysis presents a domain map as an ASCII diagram and lists domain capabilities<br>- AC-01.2 One Explore subagent discovers core business-level features from user/domain capabilities and reports feature keys, actors, capabilities, domain rules, and data boundaries without implementation details<br>- AC-01.3 The discovered core feature list is shown to the user and all core features are processed | Must have |
| US-02 | As a user, I want specs generated in a consistent format so that they are usable by development skills | - AC-02.1 One general-purpose subagent writes business-level specs for selected core features<br>- AC-02.2 Each spec follows the spec format with Overview, categorized SP IDs, User Stories, and required AC IDs<br>- AC-02.3 After completion the skill reports results and suggests `/commit` | Must have |
| US-03 | As a user, I want discovery to document only what exists so that specs do not invent behavior | - AC-03.1 The explorer prompt forbids improvements, alternatives, and prescriptive language<br>- AC-03.2 Features group related capabilities into one core feature by user capability, data boundary, or domain rule rather than technical layers<br>- AC-03.3 Generated specs stay at the business level and omit implementation details and Visual Mock sections<br>- AC-03.4 Only core business-level features get specs and supporting features are left for later addition<br>- AC-03.5 Only business-level decisions confirmed by the code are written; uncertain behavior is omitted | Should have |
