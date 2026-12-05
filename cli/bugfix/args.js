const VALUE_FLAGS = {
  source: 'source',
  repo: 'repo',
  project: 'project',
  label: 'label',
  state: 'state',
  jql: 'jql',
  issues: 'issues',
  limit: 'limit',
  base: 'base',
  branch: 'branch',
  agent: 'agent',
  'max-turns': 'maxTurns',
  timeout: 'timeout',
  output: 'output',
  resume: 'resume',
  port: 'port'
};

const BOOLEAN_FLAGS = {
  push: 'push',
  'fail-fast': 'failFast',
  'dry-run': 'dryRun',
  stash: 'stash',
  'no-interactive': 'noInteractive',
  'no-save': 'noSave',
  ui: 'ui',
  daemon: 'daemon',
  'no-open': 'noOpen',
  help: 'help'
};

import { parseDuration as parseDurationOption } from './config.js';

export { parseDuration } from './config.js';

export const FIX_BUGS_HELP = `SDD fix-bugs - fix selected bugs from GitHub, Jira, or GitLab on one branch

Usage:
  sdd fix-bugs [options]

Source options:
  --source <github|jira|gitlab>  Default: saved config or the origin remote host
  --repo <owner/repo>            GitHub repository (default: origin remote)
  --project <id>                 GitLab project (default: origin remote)
  --label <label>                Filter by label (repeatable or comma-separated)
  --state <state>                Filter by state (GitHub/GitLab)
  --jql <jql>                    Jira JQL query
  --issues <id,id>               Explicit issue ids, e.g. 142,139 or APP-12,APP-15
  --limit <n>                    Maximum number of issues to select

Run options:
  --base <branch>                Remote base branch (default: origin/HEAD)
  --branch <name>                Override the generated branch name
  --agent <claude|codex|opencode>
  --max-turns <n>                Attempts passed to the bug-fix skill (default: 10)
  --timeout <30m|90s|2h>         Per-issue agent timeout (default: 2h)
  --push                         Push the batch branch and close fixed issues
  --fail-fast                    Stop after the first issue that is not fixed
  --resume <run-dir>             Continue a previous run directory
  --dry-run                      Show the selection, branch, and prompt paths only
  --stash                        Stash a dirty work tree automatically
  --no-interactive               Never prompt (for CI)
  --no-save                      Do not write .sdd/bugfix.json
  --output <text|json>           Human summary or NDJSON results
  --ui                           Open the local settings and run interface
  --daemon                       Run the saved schedule in the background
  --port <n>                     UI port (default: random free port)
  --no-open                      Do not open the UI in a browser
  --help                         Show this help

Environment:
  GITHUB_TOKEN, GITLAB_TOKEN, JIRA_EMAIL + JIRA_TOKEN
  SDD_BUGFIX_* variables override the saved configuration.

Exit codes:
  0  every selected issue is fixed
  1  at least one selected issue is not fixed
  2  preflight failure (auth, dirty tree, missing base, missing agent)`;

export function parseFixBugsArgs(argv = []) {
  const options = { labels: [], help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];

    if (!raw.startsWith('-')) {
      throw new Error(`Unexpected argument: ${raw}`);
    }

    let name = raw;
    let inlineValue = null;
    const equals = raw.indexOf('=');

    if (equals !== -1) {
      name = raw.slice(0, equals);
      inlineValue = raw.slice(equals + 1);
    }

    if (name === '-h') {
      name = '--help';
    }

    if (!name.startsWith('--')) {
      throw new Error(`Unknown option: ${raw}`);
    }

    const flag = name.slice(2);

    if (Object.hasOwn(BOOLEAN_FLAGS, flag)) {
      if (inlineValue !== null) {
        if (inlineValue !== 'true' && inlineValue !== 'false') {
          throw new Error(`Option --${flag} only accepts true or false.`);
        }

        options[BOOLEAN_FLAGS[flag]] = inlineValue === 'true';
        continue;
      }

      options[BOOLEAN_FLAGS[flag]] = true;
      continue;
    }

    if (!Object.hasOwn(VALUE_FLAGS, flag)) {
      throw new Error(`Unknown option: ${raw}`);
    }

    let value = inlineValue;

    if (value === null) {
      value = argv[index + 1];

      if (value === undefined || value.startsWith('--')) {
        throw new Error(`Missing value for --${flag}.`);
      }

      index += 1;
    }

    if (flag === 'label') {
      options.labels.push(...value.split(',').map((entry) => entry.trim()).filter(Boolean));
      continue;
    }

    if (flag === 'issues') {
      const ids = value
        .split(',')
        .map((entry) => entry.trim().replace(/^#/, ''))
        .filter(Boolean);

      if (ids.length === 0) {
        throw new Error('--issues requires at least one issue id.');
      }

      options.issues = ids;
      continue;
    }

    options[VALUE_FLAGS[flag]] = value;
  }

  options.label = options.labels;
  options.interactive = !options.noInteractive;

  if (options.timeout !== undefined) {
    options.timeoutMs = parseDurationOption(options.timeout);
  }

  if (options.limit !== undefined) {
    const limit = Number.parseInt(options.limit, 10);

    if (!Number.isInteger(limit) || limit <= 0 || String(limit) !== String(options.limit).trim()) {
      throw new Error('--limit must be a positive integer.');
    }

    options.limit = limit;
  }

  if (options.maxTurns !== undefined) {
    const maxTurns = Number.parseInt(options.maxTurns, 10);

    if (!Number.isInteger(maxTurns) || maxTurns <= 0) {
      throw new Error('--max-turns must be a positive integer.');
    }

    options.maxTurns = maxTurns;
  }

  if (options.port !== undefined) {
    const port = Number.parseInt(options.port, 10);

    if (!Number.isInteger(port)
      || port < 0
      || port > 65_535
      || String(port) !== String(options.port).trim()) {
      throw new Error('--port must be an integer between 0 and 65535.');
    }

    options.port = port;
  }

  if (options.output !== undefined && !['text', 'json'].includes(options.output)) {
    throw new Error('--output must be "text" or "json".');
  }

  if (options.source !== undefined && !['github', 'jira', 'gitlab'].includes(options.source)) {
    throw new Error('--source must be "github", "jira", or "gitlab".');
  }

  if (options.daemon && options.ui) {
    throw new Error('--daemon and --ui cannot be used together.');
  }

  return options;
}
