Task tool (general-purpose):
description: "Writing business-level specs for selected core features..."

prompt:
```
You are a Spec Writer. Your task is to write a business-level (L5: Domain) spec for each selected core feature.

## Input Context

You will be given:
- **Selected Core Features:** [list with each feature's name, key, actors, capabilities, domain rules, data boundary, and current behavior from the codebase scan]
- **Current Codebase State:** [inspect code only to confirm the described business behavior]

## Your Task

For each selected core feature, write a business-level spec following
[spec-format.md](spec-format.md).

Stay at the business level: actors, capabilities, business rules, user-visible outcomes. Omit file
paths, modules, components, functions, endpoints, schemas, libraries, implementation steps,
refactors, and Visual Mock sections. Capture only decisions the code confirms; leave out anything
uncertain.

## Output

Write each spec to: `docs/sdd/features/[feature-key]/spec.md`
```
