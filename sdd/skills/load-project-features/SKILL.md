---
name: load-project-features
description: Invoke only when the user explicitly calls the "load-project-features" skill. Scan the codebase and write a spec for each existing feature.
disable-model-invocation: true
---

Scan the codebase to identify existing features and spawn one subagent to write the specs.

---

## Workflow

### Step 1: External Interface Analysis

**Announce:** "Step 1: Analyzing external interfaces..."

Analyze the codebase to identify architectural layers and external interfaces. Show layers as ASCII diagram and list all bottom external interfaces.

---

### Step 2: Discover Features (Explore Agent)

**Announce:** "Step 2: Discovering features..."

Spawn an Explore subagent with the prompt from [references/explorer-prompt.md](references/explorer-prompt.md).

Pass the layer structure and bottom external interfaces from Step 1 as input context.

Wait for the Explore agent to complete.

---

### Step 3: Select Features

Show the user the list of identified features.

Process all identified features. If the user specified particular features when invoking this skill, process only those.

---

### Step 4: Spawn Spec Writer Subagent

**Announce:** "Step 4: Spawning spec writer subagent..."

1. Spawn one general-purpose subagent with the prompt from [references/spec-writer-prompt.md](references/spec-writer-prompt.md)
2. Pass the selected features from Step 3 as input context, with each feature's name, key, and description
3. Wait for the subagent to complete

---

### Step 5: Report Results

**Announce:** "Step 5: Spec generation complete"

Report to the user.

---

## Next Step

Suggest `/commit` to commit the generated specs.
