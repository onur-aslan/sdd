# `sdd fix-bugs` examples

## Dry run against a local mock GitHub provider

The example issue lives in [`bug-fix-issue.md`](./bug-fix-issue.md). The mock
server in [`mock-github.mjs`](./mock-github.mjs) serves that issue through the
GitHub Enterprise API shape, so no GitHub token or network access is needed.

Start the mock server in one terminal:

```powershell
cd C:\Users\ONUR\Desktop\GIT\sdd
node docs\sdd\examples\mock-github.mjs
```

In a second terminal, run the dry run:

```powershell
cd C:\Users\ONUR\Desktop\GIT\sdd
$env:GITHUB_TOKEN = 'dummy'
$env:SDD_BUGFIX_GITHUB_BASE_URL = 'http://127.0.0.1:43123'

node bin\sdd.js fix-bugs `
  --source github `
  --repo onur-aslan/sdd `
  --issues 9001 `
  --base main `
  --agent claude `
  --no-interactive `
  --dry-run

"exit=$LASTEXITCODE"
```

Expected shape:

```text
→ git fetch origin main
Dry run: no branch is created, no agent runs, and nothing is committed.
Source: github
Base: origin/main
Branch: sdd/bugfix-YYYYMMDD-HHmm
Agent: claude
Issues:
  #9001  `fix-bugs --dry-run` should show the issue URL
Would write prompt files:
  .sdd/bugfix-runs/YYYYMMDD-HHmm/9001.prompt.md
Commands:
  #9001  claude -p "/bug-fix 10 --output json — GitHub issue #9001: `fix-bugs --dry-run` should show the issue URL" --output-format text --dangerously-skip-permissions
exit=0
```

`Commands` shows the agent invocation for each issue. The dry run keeps the
command one line long by showing only the issue title: the description and
comments are read by the CLI (the GitHub/GitLab/Jira source readers) and are
written into the prompt file listed under `Prompt files`, which is the exact
prompt a real run sends. The prompt is passed as an argument whenever the
platform allows it: always on Linux, macOS, and WSL, and on Windows when the
agent CLI is a native `.exe`. If the CLI is an npm `.cmd` shim or the prompt is
too long, the command line ends with `(prompt via stdin)` and the prompt follows
on the next lines.

The dry run does not create a branch, does not run an agent, and does not write
`.sdd/bugfix-runs/`. It still performs `git fetch origin main`, so use a base
branch that exists on `origin` (`main`, `develop`, etc.).

Stop the mock server with `Ctrl+C` when you are done.

## Real GitHub issue through the gh CLI

GitHub and GitLab need no token setup when their CLI is authenticated:

```powershell
gh auth status
glab auth status

node bin\sdd.js fix-bugs `
  --source github `
  --repo onur-aslan/sdd `
  --issues 26 `
  --base main `
  --agent claude `
  --no-interactive `
  --dry-run
```

The command calls `gh api` under the hood. If the CLI is unavailable, set
`GITHUB_TOKEN` or `GITLAB_TOKEN` as a CI fallback.

## Local UI walkthrough

```powershell
node bin\sdd.js fix-bugs --ui
```

1. Open the printed `http://127.0.0.1:<port>/?token=...` URL.
2. Pick GitHub or GitLab. In a checkout, the repository/project is filled from
   the `origin` remote and issues load automatically when the CLI is
   authenticated. Use **Load issues** to refresh. The top bar shows the
   `gh`/`glab` authentication state. For Jira, the main field is the base URL and
   the account details live under **Advanced settings**.
3. Select the issues you want from the list. Use the filter, **Select all**, or
   **Clear** to adjust the selection.
4. Click **Preview** for a dry run, then **Run selected** for a real run. A dirty
   working tree blocks the run unless **Stash a dirty working tree** is checked
   under **Advanced settings**.
5. Watch the run in the Output panel. Logs stream live with a heartbeat, the
   warnings summary lists anything the runner skipped, and **Jump to latest**
   restores auto-scroll after you scroll up. **Stop** asks for confirmation.
6. To run later, pick a date and time under **Schedule run**, enable
   **Repeat daily** if needed, and click **Schedule**. Scheduled runs only
   process issues labeled `sdd-bug`, push the branch, and close verified
   issues; keep the UI process running until they fire. **Cancel schedule**
   removes the pending run.

Settings are saved in `.sdd/bugfix.json`. Only token environment variable names
are stored; the UI never accepts token values.

## CLI reference

| Flag | Purpose |
| --- | --- |
| `--source <github\|gitlab\|jira>` | Issue tracker to read |
| `--repo <owner/name>` / `--project <group/name>` | GitHub repository or GitLab project |
| `--jql <query>` / `--issues <ids>` / `--label <name>` / `--limit <n>` | Issue selection |
| `--base <branch>` | Branch the batch branch starts from |
| `--branch <name>` | Override the generated `sdd/bugfix-<timestamp>` name |
| `--agent <claude\|codex\|opencode>` | Agent CLI to run |
| `--max-turns <n>` | Passed through to the `bug-fix` skill (default `10`) |
| `--push` | Push the batch branch and close verified issues after a manual run |
| `--dry-run` / `--resume <path>` | Inspect without changes, or continue an interrupted run |
| `--fail-fast` / `--stash` | Stop on the first failure, or stash a dirty working tree |
| `--output json` | Emit NDJSON results |
| `--ui` / `--port <n>` / `--no-open` | Start the local UI, pin its port, or skip opening the browser |
| `--no-save` / `--no-interactive` | Keep the command CI-safe |

When `--repo`/`--project` is omitted, it is inferred from `origin`; explicit
flags and saved settings win.

### Authentication and settings

- GitHub and GitLab use the authenticated `gh`/`glab` CLI session. If the CLI is
  unavailable or logged out, `GITHUB_TOKEN`/`GITLAB_TOKEN` are used as a CI
  fallback.
- Jira uses `JIRA_EMAIL` + `JIRA_TOKEN`.
- The wizard and the UI save `.sdd/bugfix.json` and store token **environment
  variable names** only. The UI shows the CLI authentication state, treats
  missing token variables as optional when the matching CLI is authenticated,
  and rejects pasted token values.

### Exit codes

`0` (all selected issues fixed), `1` (at least one not fixed), `2` (preflight
failure such as missing auth, a dirty tree, a missing base branch, or no
supported agent).
