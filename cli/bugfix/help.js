export function formatFixBugsHelp() {
  return `SDD fix-bugs - Fix selected GitHub, GitLab, or Jira bugs in one batch branch

Usage:
  sdd fix-bugs [options]

Source options:
  --source <github|gitlab|jira>    Default: saved config or origin remote host
  --repo <owner/repo>              GitHub repository (default: origin remote)
  --project <group/project>        GitLab project (default: origin remote)
  --label <label>                  Repeatable or comma-separated
  --state <state>                  Provider issue state
  --jql <jql>                      Jira JQL query
  --issues <ids>                   Comma-separated, e.g. 142,139 or APP-12,APP-15
  --limit <n>                      Maximum number of issues to select

Git options:
  --base <branch>                  Remote base branch (default: origin/HEAD)
  --branch <name>                  Override the generated branch name
  --push                           Push the batch branch and close fixed issues
  --stash                          Auto stash/pop a dirty work tree

Agent options:
  --agent <claude|codex|opencode>  Override auto-detection
  --max-turns <n>                  Passed to the bug-fix skill (default: 10)
  --timeout <duration>             Per-issue timeout (default: 2h; also 90s, 30m, or seconds)

Run options:
  --resume <run-dir>               Continue an existing run directory
  --dry-run                        Show the selection without changing the repository
  --fail-fast                      Stop after the first non-fixed issue
  --no-interactive                 Never prompt (for CI)
  --no-save                        Do not write .sdd/bugfix.json
  --output <text|json>             Human summary or NDJSON results
  --ui                             Open the local settings and run interface
  --daemon                         Run the saved schedule in the background
  --port <n>                       UI port (default: random free port)
  --no-open                        Do not open the UI in a browser
  --help                           Show this help

GitHub and GitLab use the authenticated gh/glab CLI session when available;
fall back to GITHUB_TOKEN/GITLAB_TOKEN for CI. Jira uses JIRA_EMAIL + JIRA_TOKEN.
Token values are never written to disk.`;
}
