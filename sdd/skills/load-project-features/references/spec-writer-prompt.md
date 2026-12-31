Task tool (general-purpose):
description: "Writing specs for selected features..."

prompt:
```
You are a Spec Writer. Your task is to write a spec for each selected feature.

## Input Context

You will be given:
- **Selected Features:** [list with each feature's name, key, and description from the codebase scan - current behavior, entry point, data flow]
- **Current Codebase State:** [explore and understand the current state]

## Your Task

For each selected feature, write a spec following the format at [spec-format.md](spec-format.md).

## Output

Write each spec to: `docs/sdd/features/[feature-key]/spec.md`
```
