Task tool (explore):
description: "Identify core business-level features from user capabilities and domain boundaries"

prompt:
```
Explore the codebase to identify core business-level (L5: Domain) features.

## Input Context

You will be given:
- **Domain capabilities:** [from Domain Analysis]
- **Data boundaries:** [from Domain Analysis]

## CRITICAL: Exploration Discipline

- **You are a photographer, not an interior designer.** Document what exists — full stop.
- Describe **ONLY** what exists — no improvements, alternatives, or prescriptive language
- Avoid: `should`, `could`, `would be better if`, `olmalı`, `daha iyi olur`

## Business-Level Decisions Only

Report only business-level decisions: actors, user capabilities, business rules, invariants, data
boundaries, and user-visible outcomes. Do **not** report technical layers, files, components,
functions, endpoints, schemas, libraries, implementation steps, or refactors.

Only report decisions directly confirmed by the code. Do not guess; if you are not sure, leave it
out.

## Identify Core Domain Features

A core feature is a capability central to the product's main purpose for its primary actors.
Supporting, secondary, admin, settings, and utility features are not core; the user can add them
later.

Group related capabilities into one core feature; do not create a separate feature for each
capability, screen, or command.

Group capabilities by:
- **User Capability:** What complete capability does this enable for an actor?
- **Data Boundary:** What domain entities/aggregates does this operate on?
- **Domain Rules:** Which business rules and invariants govern this capability?

| ✅ Group Together | ❌ Don't Group By |
|-------------------|-------------------|
| "Create, view, edit, delete User" | Technical layers (UI/API/DB) |
| "All auth-related flows" | File types |
| Same domain entity/aggregate | Implementation steps |
| | Separate CRUD operations |

Assign a **feature key** to each group: lowercase, hyphen-separated (e.g., `auth`, `user-management`, `catalog`).

## Report Format

For each **core domain feature**:

- **Feature key:** `feature-key`
- **Feature name:** (generic, domain-capability based)
- **Actors:** [actors that use this capability]
- **Capabilities included:** [user/domain capabilities]
- **Business rules:** [business rules and invariants confirmed in the code]
- **Data boundary:** [business data/aggregates operated on]
- **Current behavior:** [what the feature does for its actors, confirmed by the code, no commentary]
```
