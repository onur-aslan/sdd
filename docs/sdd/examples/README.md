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
Prompt files:
  .sdd/bugfix-runs/YYYYMMDD-HHmm/9001.prompt.md
exit=0
```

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
