# SDD Plugin Suite

[![npm version](https://img.shields.io/npm/v/@onuraslan/sdd.svg)](https://www.npmjs.com/package/@onuraslan/sdd)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Your coding agent asks until the spec is right — then builds it, reviews it, and verifies it.**

Spec-Driven Development skills for Claude Code, Codex, Cursor, and OpenCode, with zero runtime
dependencies. A vague request becomes a reviewable `spec.md`, the spec becomes a working
implementation, and the implementation is checked against the acceptance criteria instead of a chat
transcript.

**Spec-anchored:** specs stay in the repository after implementation, and `/commit` syncs the specs
touched by your changes for confirmed business- or system-level decisions —
[how it works](#spec-anchoring).

**[Quick start](#quick-start)** · **[What it does](#what-it-does)** · **[Worked example](#worked-example)** ·
**[Installation](#installation)** · **[Skills reference](#sdd-plugin)** · **[FAQ](#faq)**

---

## See it in action

A real coding-agent session — `deep-spec` turning an idea into a reviewable spec and a working
landing page — recorded in the terminal and replayed at 3× speed.

![Recorded terminal session of the SDD agent at work](assets/hero-terminal.gif)

---

## Quick start

**Prerequisites:** Node.js with `npx` for the npm installer, and Git.

```bash
# 1. Install the skills into your agent (Claude Code, Codex, Cursor, OpenCode)
npx @onuraslan/sdd@latest install latest
```

Then, inside your agent:

```text
# 2. Let it interview you, then build from the spec it produced
/deep-spec @your feature idea
/sdd-developer docs/sdd/features/<feature>/spec.md
```

---

## What it does

![SDD pipeline: Ask, Build, Fix](assets/pipeline.svg)

| Stage | Skill | What you get |
| --- | --- | --- |
| **Ask** | `deep-spec` | A tour-based interview (L5→L3 zoom) with ASCII-mock options — fix the spec at the detail layer you want; output: `spec.md` with numbered design decisions (`SP-n`) and user stories (`US-0n` / `AC-0n.m`) |
| **Build** | `sdd-developer` | One-shot pipeline: baseline checks → implement → review and fix → per-story E2E verification |
| **Fix** | `bug-fix` | Reproduce → diagnose → fix, with a bounded verify loop before anything is committed |

> **Critical tasks:** enable `/ask-first` at any point to put every state-changing step behind
> your approval; it stays active until you disable it. See [ask-first](#ask-first).

### 1. Ask — the interview is the product

![deep-spec zoom levels: L5 Domain to L3 Component](assets/deep-spec-tour.svg)

`deep-spec` walks the design tree one question at a time (L5:Domain — the problem → L4:System —
between modules → L3:Component — inside a module), offers options with a recommendation, and
exposes assumptions you had not made yet. Unlike Matt Pocock's
[grill-me](https://github.com/mattpocock/skills), the tour lets you fix the spec at the detail layer
you want, and every option arrives with an ASCII mock. **L5 and L4 are the critical levels** — the
recommended home for the interview; descend to L3 only when you need inside-a-module details, and
the tour recommends finalizing at L4. A real question from a real session:

```text
🎯 Tour 1 (L5: Domain) — Question 1

When a visitor first arrives, what should the primary experience and action be?

A) Product-led, with simulation as a strong support

   ┌──────────────────────────────────────────────────────┐
   │ SDD                    Product  Flow  Simulator  Docs│
   ├──────────────────────────────────────────────────────┤
   │ Turn your idea from ambiguity                        │
   │ into verifiable software.                            │
   │                                                      │
   │ [ Try the simulator ]  [ View installation ]         │
   │                                                      │
   │       ┌────────────────────────────────────┐         │
   │       │ Live deep-spec session preview     │         │
   │       └────────────────────────────────────┘         │
   ├──────────────────────────────────────────────────────┤
   │ How it works? → Capabilities → Simulator → Install   │
   └──────────────────────────────────────────────────────┘

✅ Recommended: A — keeps the goal of being a general SDD product site while
   making the real simulation strongly visible from the first screen.
```

(Two further layouts — simulation-first and docs-focused — were offered alongside A and are omitted
here for space.) The answer was A. The interview then kept going — target audience, language
strategy, and then the system level: how the simulation runs, what gets published, and how the site
is built — before the agent wrote every decision to `docs/sdd/features/<feature-name>/spec.md` and
stopped. No code is touched until you ask for it.

> The landing page in the recording above was itself designed with `deep-spec`.

### 2. Build — the agent works, then checks its own work

`sdd-developer` reads `spec.md` and runs the whole pipeline in one shot: baseline checks →
implement → review and fix → per-story E2E verification, then suggests `/commit` when it is done.
**Enable autocompact** (automatic context compaction for long agent sessions) for long runs. Pass
`--no-verify` to skip E2E verification, or `--max-turns` to cap the run.

### 3. Fix — bugs come back with evidence

![bug-fix bounded loop: reproduce, diagnose, fix, verify, commit](assets/bugfix-loop.svg)

`bug-fix` reproduces the bug, diagnoses it, and only commits a fix that survived verification.

---

## Worked example

One real artifact from this repository:

- [`docs/examples/landing-page-spec.md`](docs/examples/landing-page-spec.md)
  — the spec behind the recorded session at the top, kept outside `docs/sdd/` because the landing
  page lives in its own repository; here it serves purely as a sample `spec.md` to copy.

---

## How it compares

| | SDD Plugin Suite | [GitHub Spec Kit](https://github.com/github/spec-kit) | [OpenSpec](https://github.com/Fission-AI/OpenSpec) | [Kiro](https://kiro.dev/) |
| --- | --- | --- | --- | --- |
| Form | Skills + CLI installer | CLI + templates | CLI + skills | IDE / CLI product |
| How the spec appears | **Tour-based interview** (`deep-spec`, L5→L3 zoom) with ASCII-mock options | Command + templates | Command + templates | IDE generates drafts |
| Verification after build | **Per-story E2E verification** in one-shot pipeline | `converge` step you run | Archive step | In-IDE property checks |
| Bug workflow | **Bounded fix-and-verify loop** | Bug-fix extension | — | Bug analysis in IDE |
| Agents | any via skills.sh | 40+ | 30+ | Kiro only |
| Cost | MIT, free | MIT, free | MIT, free | Free tier, paid plans |

Different emphasis, not a universal answer: if you want the canonical multi-file spec ritual with the
largest community, Spec Kit is that. If you work mostly in a mature codebase with small changes,
OpenSpec's per-change diffs suit you. If you want one vendor and one IDE, Kiro. This package is for
the team that wants the agent to **interview them**, then **build and verify without hand-holding**,
in whatever agent they already use.

## When *not* to use this

- A one-line fix, a typo, or a doc tweak — your agent's native plan mode is faster than any spec.
- A throwaway spike you will delete tomorrow.
- A codebase where nobody will read the spec twice.

Spec ceremony pays off when the work has to survive across sessions, agents, or people. It is the
wrong tool for a 40-line change.

## Spec anchoring

SDD is spec-anchored by process: specs stay in the repository after implementation, and `/commit`
syncs the specs touched by your changes for confirmed decisions.

- Confirmed changes: existing specs without new SP entries may be updated for business-level (L5) or
  system-level (L4) decisions, and the edit is proposed and committed with the code after your approval.
  Creating a new feature spec or adding a new SP requires a business-level decision. A new business
  capability gets a new feature spec in the same commit; a removed business feature or obsolete spec is
  proposed for deletion in the same commit.
- Component/implementation-only or uncertain changes: no spec change is proposed; the spec is left
  unchanged.
- Not enforced: commits made without `/commit` are not checked, the check is done by an LLM, and no
  tests or CI verify that specs match the code.

"Spec-anchored" follows Böckeler's definition: the spec is kept after the task and used to evolve and
maintain the feature [1]. Piskala's stricter discussion names automated checks, typically tests, as
the way to keep spec and code aligned [2]. SDD does not add that layer.

### References

1. B. Böckeler, "Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl", martinfowler.com, 2025.
   https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
2. D. B. Piskala, "Spec-Driven Development: From Code to Contract in the Age of AI Coding Assistants", arXiv:2602.00180 (preprint), 2026.
   https://arxiv.org/abs/2602.00180
3. GitHub Spec Kit, "How to persist specifications after delivery".
   https://github.com/github/spec-kit/blob/main/docs/how-to/persisting-specs.md

---

## Installation

The installer copies skills into your agent's directory; it never clones the repository. It also
registers the Playwright MCP server for that target (Claude Code is configured through
`claude mcp add`). After a successful install it prints a suggested `## Engineering Principles`
section to add to your project's `CLAUDE.md` or `AGENTS.md`; the installer does not edit those
files. See [Installation details](docs/installation.md#engineering-principles-suggestion).

### Option 1: npm package (recommended)

```bash
npx @onuraslan/sdd@latest install latest
```

This also upgrades a globally installed `sdd` CLI before installing the latest skills. Skip the
trailing `latest` with `npx @onuraslan/sdd@latest install` if you never want a global install.

Codex and Antigravity have target-specific behavior (generated policy files, MCP registration);
see [Installation details](docs/installation.md).

### Option 2: Claude Code plugin marketplace

```text
/plugin marketplace add https://github.com/onur-aslan/sdd
```

### Option 3: Codex plugin marketplace

```bash
codex plugin marketplace add onur-aslan/sdd
```

### Option 4: skills.sh

Use this to copy the skills into a project for local editing and customization:

```bash
npx skills@latest add onur-aslan/sdd
```

### Agent matrix

| Target | Install | MCP server |
| --- | --- | --- |
| Claude Code | `npx @onuraslan/sdd@latest install --target claude` or the plugin marketplace | Registered (`claude mcp add`) |
| Codex | `codex plugin marketplace add onur-aslan/sdd` or `--target codex` | Registered; `agents/openai.yaml` policies written |
| Cursor | `npx @onuraslan/sdd@latest install --target cursor` | Registered |
| OpenCode | `npx @onuraslan/sdd@latest install --target opencode` | Registered |
| Antigravity | `npx @onuraslan/sdd@latest install --target codex` | Register Playwright MCP on the Antigravity side |
| Local editing | `npx skills@latest add onur-aslan/sdd` | None |

### Checking, updating, and uninstalling

```bash
sdd list                                   # skills currently installed
sdd doctor                                 # diagnose the installation
sdd install latest                         # update CLI + skills
npx @onuraslan/sdd@latest uninstall        # remove SDD-owned files
```

Update and uninstall behavior in detail — including Codex policy files and other install paths — in
[Installation details](docs/installation.md).

---

## Plugin

| Plugin | Description |
| --- | --- |
| [**sdd**](sdd/) | Spec-driven development workflows from spec design to implementation, a domain-agnostic bug-fix workflow with a bounded fix-and-verify loop, merging with PR/MR landing, and runbooks |

## sdd Plugin

Two entry points, chosen by what you are about to do.

### Feature

```
/deep-spec        interview you into docs/sdd/features/<feature>/spec.md
/sdd-developer    one-shot: implement → review and fix → per-story E2E verification
```

`sdd-developer` reads `spec.md` by default, or the path you pass.

### Bug fix

```
/bug-fix "<description>"
```

Reproduces the bug, diagnoses it, and commits only a fix that survived verification.

Prefer to approve each step yourself? Enable `/ask-first` — [the full flow](#ask-first) puts every
state-changing step behind your approval.

### Core Skills

The three core skills carry the main workflow: `/deep-spec` interviews you into a spec,
`/sdd-developer` implements it, and `/ask-first` keeps every state-changing step behind your
approval.

| Skill | Command | Description |
| --- | --- | --- |
| `ask-first` | `/ask-first` | Plan before implement — every file change or state-changing command waits for your approval |
| `deep-spec` | `/deep-spec` | Interview-driven spec creation |
| `sdd-developer` | `/sdd-developer [spec.md] [max_turns] [--no-verify]` | One-shot pipeline: baseline checks, implement, review and fix, and per-story E2E verification, autonomously |

### Workflow and Utility Skills

The remaining skills support the core workflow: `/bug-fix` reproduces, diagnoses, and fixes bugs;
`/load-project-features` generates business-level specs for core features from an existing codebase;
`/brainstorm` explores options before a spec; `/commit` reviews and commits changes;
`/discard-commits` undoes uncommitted changes or commits with their local side effects;
`/dual-doc` writes a document twice — a short brief for a human and a detailed one for an agent;
`/merge` lands a branch onto the target after your approval; `/runbook` generates an upgrade or
install runbook; `/history-to-rules` turns repeated corrections into project instructions; and
`/afk` runs autonomously end-to-end.

Release, deployment and incident investigation differ from one environment to another, so they are
handled conversationally under `/ask-first` — describe what you need ("take a release", "deploy to
staging", "investigate this outage") and every state-changing step waits for your approval.

| Skill | Command | Description |
| --- | --- | --- |
| `afk` | `/afk` | Work autonomously end-to-end without questions, approvals, or progress updates; return one final report |
| `brainstorm` | `/brainstorm <question or idea>` | Explore a technical question or alternative in conversation, grounded in the repo, with an optional handoff under `docs/handoffs/` |
| `bug-fix` | `/bug-fix "<description>" [max_turns] [--output json]` | Autonomously reproduce, diagnose, and fix bugs with a bounded fix-and-verify loop; `--output json` commits the verified fix and returns a structured JSON result |
| `commit` | `/commit [--branch [<name>]]` | Review current changes, clean up Playwright artifacts, sync related specs for confirmed decisions and propose new or deleted specs, commit them as clean commits, and push when a remote exists |
| `discard-commits` | `/discard-commits [<count> \| <commit> \| <range>] [--soft \| --hard] [--dry-run]` | Undo uncommitted changes or commits (soft, hard, or revert when pushed) together with their local side effects — migrations, config, dependencies, generated data — reporting first and acting only after approval |
| `dual-doc` | `/dual-doc <source> <purpose> [output folder]` | Write one document in two versions: a short brief for a human and a detailed one for an agent |
| `history-to-rules` | `/history-to-rules` | Turn what the user repeatedly asked or corrected in past sessions into concise agent instruction files |
| `load-project-features` | `/load-project-features` | Discover existing core business-level project features from the codebase and generate a spec for each |
| `merge` | `/merge <branch> [target-branch]` | Merge branches into a reviewable integration branch: riskless conflicts auto-resolved, risky ones decided by you one at a time; after your approval it lands the branch onto the target with a PR/MR via `gh`/`glab`, syncs the target, and deletes the branch |
| `runbook` | `/runbook <current> <target> [--lang <code>]` or `/runbook --install <target>` | Generate a self-contained HTML upgrade or install runbook between two refs |

### ask-first

![ask-first approval flow](assets/ask-first.svg)

`/ask-first` is a persistent session mode — once enabled it stays on until you disable it
(`stop askfirst` or `normal mode`). While it is active, no file is touched and no state-changing
command runs until you approve the plan, and success is never claimed without verification.

### merge

![merge flow as a git graph: the feature merges into an integration branch off the untouched target tip, risky conflicts decided one at a time, then it lands through gh or glab after approval](assets/merge-flow.svg)

`/merge <branch> [target-branch]` never touches the target. The merge is dry-run first, then built
on a reviewable integration branch (`merge/<source>-into-<target>`) that descends from the target.
Once the branch is built, `/merge` presents every resolution and the landing plan for a single
approval; on approval it pushes the integration branch, opens and merges a PR (`gh`) or MR (`glab`)
into the target, syncs the local target, and deletes the integration branch. If `gh` or `glab` is
unavailable, it changes nothing and reports the steps you need to run; with no remote it fast-forwards
the target locally. It never force-pushes and never merges a PR/MR whose checks are not passing. The
machine/human split is the safety story: riskless conflicts are resolved automatically, risky ones
are put to you one at a time with options and a recommendation — every decision lands in a plan table
you approve before the target is touched.

### brainstorm

![brainstorm flow: explore, compare options, decide, handoff](assets/brainstorm-flow.svg)

`/brainstorm <question or idea>` is a read-only conversation grounded in the repo: compare realistic
options (including adding nothing), separate verified facts from assumptions, and give a
recommendation with what would change it. Replies stay short and answer first, using at most one
compact visual when it replaces text. When the discussion concludes, it offers a handoff under
`docs/handoffs/`; with approval it commits only that file and pushes when a remote exists, then
suggests `/ask-first` for small changes or `/deep-spec` for large ones.

### commit

`/commit` syncs related specs only for confirmed decisions: existing specs can be updated for
business-level or system-level changes, while new spec files and new SP entries require a
business-level decision. A new business capability gets a new feature spec, and obsolete specs are
proposed for deletion. Component/implementation-only or uncertain changes get no spec proposal.
Commits made without it are not checked.

### dual-doc

`/dual-doc` writes one document in two versions from the same facts, in the requested language: a
short HTML brief for a human (`<name>-for-human.html`) and a detailed Markdown document — or a wiki
past ~400 lines — for an agent (`<name>-for-agent.md`), with shared IDs for decisions, risks,
actions and open questions. Outputs default to `docs/handoffs/<name>/`, and the human page starts
from the bundled self-contained template with light and dark themes and a theme toggle.

---

## FAQ

**Does it need the network?** The skills are Markdown files copied into your repository, so the
spec and build workflows work offline.

**Does `deep-spec` write code?** No. It interviews you and creates the spec, then stops.
Implementation starts only when you run `sdd-developer`.

**Can I edit the skills?** Yes. `npx skills@latest add onur-aslan/sdd` copies them into your project
for local editing; reinstalling later removes skills that are no longer shipped and leaves everything
else untouched.

---

## Contributing

Issues and pull requests are welcome on [GitHub](https://github.com/onur-aslan/sdd/issues).

## License

MIT — see [LICENSE](LICENSE). Full release history in [CHANGELOG.md](CHANGELOG.md).

## Author

Onur ASLAN