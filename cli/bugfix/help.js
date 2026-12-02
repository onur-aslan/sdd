export function formatFixBugsHelp() {
  return `SDD fix-bugs - Fix selected GitHub, GitLab, or Jira bugs in one batch branch

Usage:
  sdd fix-bugs [options]

Source options:
  --source <github|gitlab|jira>
  --repo <owner/repo>              GitHub repository
  --project <group/project>        GitLab project
  --label <label>                  Repeatable or comma-separated
  --state <state>                  Provider issue state
  --jql <jql>                      Jira JQL query
  --issues <ids>                   Comma-separated, e.g. 142,139 or APP-12,APP-15
  --limit <n>                      Maximum number of issues to select

Git options:
  --base <branch>                  Remote base branch (default: origin/HEAD)
  --branch <name>                  Override the generated branch name
  --push                           Push the batch branch when finished
  --stash                          Auto stash/pop a dirty work tree

Agent options:
  --agent <claude|codex|opencode>  Override auto-detection
  --max-turns <n>                  Passed to the bug-fix skill (default: 10)
  --timeout <duration>             Per-issue timeout (default: 30m; also 90s, 2h, or seconds)

Run options:
  --resume <run-dir>               Continue an existing run directory
  --dry-run                        Show the selection without changing the repository
  --fail-fast                      Stop after the first non-fixed issue
  --no-interactive                 Never prompt (for CI)
  --no-save                        Do not write .sdd/bugfix.json
  --output <text|json>             Human summary or NDJSON results
  --help                           Show this help

Credentials are read only from environment variables such as GITHUB_TOKEN,
GITLAB_TOKEN, JIRA_EMAIL, and JIRA_TOKEN. Token values are never written to disk.`;
}
