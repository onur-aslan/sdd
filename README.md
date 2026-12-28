# SDD Plugin Suite

[![npm version](https://img.shields.io/npm/v/@onuraslan/sdd.svg)](https://www.npmjs.com/package/@onuraslan/sdd)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Your coding agent asks until the spec is right — then builds it, reviews it, and verifies it.**

Spec-Driven Development skills for Claude Code, Codex, Cursor, and OpenCode, with zero runtime
dependencies. A vague request becomes a reviewable `spec.md`, the spec becomes a working
implementation, and the implementation is checked against the acceptance criteria instead of a chat
transcript.

**[Quick start](#quick-start)** · **[What it does](#what-it-does)** · **[Worked example](#worked-example)** ·
**[Installation](#installation)** · **[Skills reference](#sdd-plugin)** · **[Fix a batch of bugs](#batch-bug-fixing-from-an-issue-tracker)** · **[FAQ](#faq)**

---

## See it in action

A real coding-agent session — `deep-spec` turning an idea into a reviewable spec and a working
landing page — recorded in the terminal and replayed at 3× speed.

![Recorded terminal session of the SDD agent at work](assets/hero-terminal.gif)

---

## Quick start

**Prerequisites:** Node.js with `npx` for the npm installer, and Git. `sdd fix-bugs` additionally
needs an authenticated `gh`/`glab` CLI or a tracker token.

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
| **Ask** | `deep-spec` | A tour-based interview (L5→L1 zoom) with ASCII-mock options — fix the spec at the detail layer you want; output: `spec.md` with numbered constraints (`SP-n`) and user stories (`US-0n` / `AC-0n.m`) |
| **Build** | `sdd-developer` | One-shot pipeline: baseline checks → implement → review and fix → per-story E2E verification |
| **Fix** | `bug-fix` · `sdd fix-bugs` | Reproduce → diagnose → fix, with a bounded verify loop before anything is committed |

### 1. Ask — the interview is the product

![deep-spec zoom levels: L5 Domain to L1 Line](assets/deep-spec-tour.svg)

`deep-spec` walks the design tree one question at a time (L5:Domain → L4:System → L3:Component →
L2:Function → L1:Line — from the business domain down to the code line), offers options with a
recommendation, and exposes assumptions you had not made yet. Unlike Matt Pocock's
[grill-me](https://github.com/mattpocock/skills), the tour lets you fix the spec at the detail layer
you want, and every option arrives with an ASCII mock. **L5 and L4 are the critical levels** — the
recommended home for the interview; descend to L3–L1 only when a weaker model needs finer-grained
steps. A real question from a real session:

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

`bug-fix` reproduces the bug, diagnoses it, and only commits a fix that survived verification. It
also runs in batch across your issue tracker — see
[Batch bug fixing](#batch-bug-fixing-from-an-issue-tracker) below.

---

## Worked example

Three real artifacts from this repository:

- [`docs/sdd/features/bug-fix-orchestrator/spec.md`](docs/sdd/features/bug-fix-orchestrator/spec.md)
  — a `deep-spec` output: 50 numbered specs, user stories with acceptance criteria, and a visual
  mock, all produced by the interview process described above.
- [`docs/examples/landing-page-spec.md`](docs/examples/landing-page-spec.md)
  — the spec behind the recorded session at the top, kept outside `docs/sdd/` because the landing
  page lives in its own repository; here it serves purely as a sample `spec.md` to copy.
- [`docs/examples/README.md`](docs/examples/README.md)
  — a runnable `fix-bugs` walkthrough, including a mock GitHub server so you can dry-run the whole
  flow with no token and no network.

---

## How it compares

| | SDD Plugin Suite | [GitHub Spec Kit](https://github.com/github/spec-kit) | [OpenSpec](https://github.com/Fission-AI/OpenSpec) | [Kiro](https://kiro.dev/) |
| --- | --- | --- | --- | --- |
| Form | Skills + CLI installer | CLI + templates | CLI + skills | IDE / CLI product |
| How the spec appears | **Tour-based interview** (`deep-spec`, L5→L1 zoom) with ASCII-mock options | Command + templates | Command + templates | IDE generates drafts |
| Verification after build | **Per-story E2E verification** in one-shot pipeline | `converge` step you run | Archive step | In-IDE property checks |
| Bug workflow | **Bounded fix-and-verify loop + batch fix from a tracker with a local UI** | Bug-fix extension | — | Bug analysis in IDE |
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

---

## Installation

The installer copies skills into your agent's directory; it never clones the repository. It also
registers the Playwright MCP server for that target (Claude Code is configured through
`claude mcp add`).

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
| [**sdd**](sdd/) | Spec-driven development workflows from spec design to implementation, a domain-agnostic bug-fix workflow with a bounded fix-and-verify loop, release, merging, landing, and deployment operations |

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

Reproduces the bug, diagnoses it, and commits only a fix that survived verification. For a backlog of
issues, use `sdd fix-bugs` below.

Prefer to approve each step yourself? Enable `/ask-first` — [the full flow](#ask-first) puts every
state-changing step behind your approval.

### Batch Bug Fixing from an Issue Tracker

`sdd fix-bugs` pulls selected GitHub, GitLab, or Jira issues into one branch and runs the `bug-fix`
skill once per issue, sequentially. Each run writes prompts, per-issue results, and `summary.json`
under `.sdd/bugfix-runs/<timestamp>/`.

```bash
# GitHub and GitLab use the authenticated CLI session
gh auth login
sdd fix-bugs --source github --repo acme/app --label bug --limit 5

# Local web interface (127.0.0.1 only)
sdd fix-bugs --ui

# CI fallback and resuming a run
GITHUB_TOKEN=... sdd fix-bugs --source github --repo acme/app --label bug --output json
sdd fix-bugs --resume .sdd/bugfix-runs/20261128-1430
```

![sdd fix-bugs batch flow: select, fetch+branch, then per issue prompt → agent → commit, looping to the next issue, then summary.json](assets/fix-bugs-flow.svg)

A dry run shows exactly what would happen — the branch, the prompt file for each issue, and the
agent command that will run. The UI detects the repository from `origin`, loads issues once auth is
ready, and keeps filters, branch, agent, and safety options under **Advanced settings**; scheduled
runs only process issues labeled `sdd-bug`.

Run `sdd fix-bugs --help` for every flag, or see the examples, the
[local UI walkthrough](docs/examples/README.md#local-ui-walkthrough), and the CLI reference in
[`docs/examples/README.md`](docs/examples/README.md).

### Core Skills

| Skill | Command | Description |
| --- | --- | --- |
| `deep-spec` | `/deep-spec` | Interview-driven spec creation |
| `sdd-developer` | `/sdd-developer [spec.md] [max_turns] [--no-verify]` | One-shot pipeline: baseline checks, implement, review and fix, and per-story E2E verification, autonomously |
| `bug-fix` | `/bug-fix "<description>" [max_turns] [--output json]` | Autonomously reproduce, diagnose, and fix bugs with a bounded fix-and-verify loop; `--output json` commits the verified fix and returns a structured JSON result |
| `load-project-features` | `/load-project-features` | Discover existing project features from the codebase and generate a spec for each |

### Workflow and Utility Skills

The workflow skills cover the loop around the spec: `/brainstorm` explores options before a spec,
`/commit`, `/release`, `/merge`, `/runbook`, `/deploy`, and `/incident` cover shipping and
operations, and `/history-to-rules` turns repeated corrections into project instructions.

For a change that is ready to ship, run the flow in this order:

`/commit` → `/release` → `/merge <target>` → `/merge --land` → `/runbook <previous> <new>` → `/deploy <target> <previous>`

`/commit` cleans up Playwright artifacts first, commits, and pushes when a remote exists. `/merge`
builds a reviewable integration branch without touching the target, and `/merge --land` lands it
through `gh` or `glab` with a PR/MR, syncs the target and deletes the branch. `/runbook` and `/deploy`
commit their generated documents (`docs/runbooks/` and `docs/deployments/`) and push them, so no
files are left uncommitted. When a deployed problem shows up, `/incident` writes an evidence-based
report and points back to `/bug-fix`.

![Shipping flow: commit, release, merge, merge --land, runbook, deploy](assets/shipping-flow.svg)

| Skill | Command | Description |
| --- | --- | --- |
| `afk` | `/afk` | Work autonomously end-to-end without questions, approvals, or progress updates; return one final report |
| `ask-first` | `/ask-first` | Plan before implement — every file change or state-changing command waits for your approval |
| `brainstorm` | `/brainstorm <question or idea>` | Explore a technical question or alternative in conversation, grounded in the repo, with an optional handoff under `docs/handoffs/` |
| `commit` | `/commit [--branch [<name>]]` | Review current changes, clean up Playwright artifacts, commit them as clean commits, and push when a remote exists |
| `deploy` | `/deploy <target> [<current>] [--lang <code>]` | Deploy a target commit, version, or release to a connected environment, backed by a runbook and a committed deployment record |
| `history-to-rules` | `/history-to-rules` | Turn what the user repeatedly asked or corrected in past sessions into concise agent instruction files |
| `incident` | `/incident [<symptom>] [--lang <code>]` | Investigate a problem in a deployed environment read-only and write an evidence-based report for bug-fix |
| `merge` | `/merge <branch> [target-branch]` or `/merge --land` | Merge branches into a reviewable integration branch: riskless conflicts auto-resolved, risky ones decided by you one at a time; `--land` opens and merges a PR/MR via `gh`/`glab`, syncs the target, and deletes the branch |
| `release` | `/release [<version>] [--lang <code>]` | Prepare and tag a release with test and security checks, changelog and version updates, and publishing steps defined by the repo |
| `runbook` | `/runbook <current> <target> [--lang <code>]` or `/runbook --install <target>` | Generate a self-contained HTML upgrade or install runbook between two refs |

### ask-first

![ask-first approval flow](assets/ask-first.svg)

`/ask-first` is a persistent session mode — once enabled it stays on until you disable it
(`stop askfirst` or `normal mode`). While it is active, no file is touched and no state-changing
command runs until you approve the plan, and success is never claimed without verification.

### merge

![merge flow as a git graph: the feature merges into an integration branch off the untouched target tip, risky conflicts decided one at a time, then merge --land lands it through gh or glab](assets/merge-flow.svg)

`/merge <branch> [target-branch]` never touches the target. The merge is dry-run first, then built
on a reviewable integration branch (`merge/<source>-into-<target>`) that descends from the target.
`/merge --land` lands that branch through the forge: it pushes the integration branch, opens and
merges a PR (`gh`) or MR (`glab`) into the target, syncs the local target, and deletes the
integration branch. If `gh` or `glab` is unavailable, it changes nothing and reports the steps you
need to run; with no remote it fast-forwards the target locally. It stops if the target has diverged
and points back to `/merge`, and it never force-pushes. The machine/human split is the safety story:
riskless conflicts are resolved automatically, risky ones are put to you one at a time with options
and a recommendation — every decision lands in a plan table you approve before the merge is built,
and nothing is ever pushed by the merge itself.

### brainstorm

![brainstorm flow: explore, compare options, decide, handoff](assets/brainstorm-flow.svg)

`/brainstorm <question or idea>` is a read-only conversation grounded in the repo: compare realistic
options (including adding nothing), separate verified facts from assumptions, and give a
recommendation with what would change it. When the discussion concludes, it offers a handoff under
`docs/handoffs/`; with approval it commits only that file and pushes when a remote exists, then
suggests `/ask-first` for small changes or `/deep-spec` for large ones.

### incident

![incident flow: observe read-only, correlate, report, next step](assets/incident-flow.svg)

`/incident [<symptom>]` investigates a deployed environment read-only — deployed version, status,
logs and health checks — correlated with `docs/deployments/` and recent releases, keeping facts
separate from hypotheses. It writes an evidence-based report under `docs/incidents/`, commits and
pushes that file on approval, and points to `/bug-fix` for a code defect or a runbook rollback for a
bad deployment.

---

## FAQ

**Does it need the network?** The skills are Markdown files copied into your repository, so the
spec and build workflows work offline. `sdd fix-bugs` needs the tracker API (GitHub/GitLab/Jira) for
the issues it processes.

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