---
name: history-to-rules
description: Invoke only when the user explicitly calls the "history-to-rules" skill. Turn repeated past asks and corrections into agent instruction files.
disable-model-invocation: true
---

# Agent Instructions

1. Learn the repo's commands, conventions and existing agent instructions.
2. Find what the user repeatedly asked or corrected in past sessions for this repo and model.
3. Keep only what an agent cannot infer from the code and what is still true in the repo.
4. Write it briefly in `AGENTS.md`. If `CLAUDE.md` exists, keep it, reference `AGENTS.md` with `@AGENTS.md`, and leave only Claude-specific or model-specific rules there. Model-specific rules go in that agent's own file; if there is none, label them in `AGENTS.md`.
5. Update existing files without discarding the team's rules.
6. Never include secrets or raw session quotes.
7. Show the changes and their sources, and write after approval. Then commit only the files you changed and push when the repository has a remote, following the commit rules in `/commit`.
