---
name: load-project-features
description: Invoke only when the user explicitly calls the "load-project-features" skill. Scan the codebase and write a business-level spec for each core feature.
disable-model-invocation: true
---

Scan the codebase at the business level (L5: Domain) to find core features and write their specs. Record only decisions the code confirms.

---

## Workflow

### Step 1: Domain Analysis

**Announce:** "Step 1: Analyzing domain capabilities..."

Identify business-level capabilities, actors, rules, and data boundaries — not technical layers. Show the domain map as an ASCII diagram and list the capabilities.

---

### Step 2: Discover Features (Explore Agent)

**Announce:** "Step 2: Discovering features..."

Spawn an Explore subagent with [references/explorer-prompt.md](references/explorer-prompt.md), passing the domain capabilities and data boundaries from Step 1.

Wait for it to complete. It reports only code-confirmed business decisions and leaves uncertain behavior out.

---

### Step 3: Select Core Features

Show the core feature list and process all of them. Supporting, secondary, admin, settings, and utility features are left out; the user can add them later, e.g. via `/commit`.

---

### Step 4: Spawn Spec Writer Subagent

**Announce:** "Step 4: Spawning spec writer subagent..."

Spawn one general-purpose subagent with [references/spec-writer-prompt.md](references/spec-writer-prompt.md), passing the selected core features from Step 3 with their name, key, actors, capabilities, domain rules, data boundary, and current behavior. Wait for it to complete.

---

### Step 5: Report Results

**Announce:** "Step 5: Spec generation complete"

Report to the user.

---

## Next Step

Suggest `/commit` to commit the generated specs.
