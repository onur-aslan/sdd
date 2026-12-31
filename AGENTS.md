# AGENTS.md

## Rules
- Do not commit or push automatically; do so only when the user explicitly asks or approves, and use the `commit` skill.
- Never commit directly to `main`; work on a separate branch and land it through a PR/MR.
- Do not bump versions on your own; the user decides releases. Keep changes and CHANGELOG entries under the current unreleased version.
- Write repository content (skills, docs, specs, README, CHANGELOG) in English.
- Keep skill and documentation text concise.
- Batch similar work into one subagent instead of spawning one per item.
- When adding, renaming, removing, or changing a skill, feature, CLI behavior, or version, update every affected manifest, doc, README, CHANGELOG, and test. When removing a skill or feature, delete its code, references, docs, and tests.
