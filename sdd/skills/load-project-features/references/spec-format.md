# Spec Format

Generate the following file at `docs/sdd/features/<feature-name>/spec.md`.

Write only code-confirmed business decisions; leave out anything uncertain.

```markdown
# Feature: [Feature Name]

## Overview
[One-paragraph summary of the business capability, its actors, and its outcome, derived from the
codebase scan.]

## Specs

### [Business Area]

**SP-1 — [Business rule or capability behavior]**

**SP-2 — [Business rule or capability behavior]**

### [Business Area]

**SP-3 — [Business rule or capability behavior]**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a [actor], I want to [capability], so that [outcome] | - AC-01.1 [Business-level criterion]<br>- AC-01.2 [Business-level criterion] | Must have / Should have / Could have |
```

## Rules

- Stay at the business level: actors, capabilities, business rules, user-visible outcomes; omit
  file paths, modules, components, functions, endpoints, schemas, libraries, implementation steps,
  refactors, and the Visual Mock section
- Group decisions by business area
- Give every design decision a sequential ID: `SP-1`, `SP-2`, `SP-3`, ... Numbering is continuous across all categories
- Capture the final decision only — do NOT add a Reasoning line
- Every Acceptance Criterion gets an ID prefixed with its User Story ID: `AC-<US number>.<n>` (e.g. `AC-01.1`, `AC-01.2`)
