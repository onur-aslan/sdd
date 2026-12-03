import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';

import { parseFixBugsArgs } from './args.js';
import { formatFixBugsHelp } from './help.js';
import { parseDuration, resolveBugfixConfig } from './config.js';
import { createGit, nextBranchName } from './git.js';
import { buildIssuePrompt, promptFileName, resultFileName } from './prompt.js';
import {
  createBlockedResult,
  extractJsonObject,
  makeRedactor,
  normalizeBugFixResult,
  validateBugFixResult
} from './result.js';
import {
  agentLabel,
  buildAgentInvocation,
  detectAgent,
  runAgentProcess
} from './agents.js';
import { createSource } from './sources/index.js';
import { PreflightError } from './errors.js';
import { defaultSleep } from './http.js';

const RUN_ROOT = path.join('.sdd', 'bugfix-runs');

function pad(value) {
  return String(value).padStart(2, '0');
}

export function formatRunStamp(date = new Date()) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function computeRunDirectory(cwd, date = new Date()) {
  const root = path.resolve(cwd, RUN_ROOT);
  const stamp = formatRunStamp(date);
  let candidate = path.join(root, stamp);
  let counter = 2;

  while (fs.existsSync(candidate)) {
    candidate = path.join(root, `${stamp}-${counter}`);
    counter += 1;
  }

  return candidate;
}

function relativeForDisplay(cwd, target) {
  const relative = path.relative(cwd, target);

  return relative && !relative.startsWith('..') ? relative.split(path.sep).join('/') : target;
}

function splitIds(value) {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => splitIds(entry));
  }

  return String(value || '')
    .split(',')
    .map((entry) => entry.trim().replace(/^#/, ''))
    .filter(Boolean);
}

function sortIssues(issues) {
  return [...issues].sort((left, right) => String(left.id).localeCompare(String(right.id), undefined, { numeric: true }));
}

function readSummary(runDir) {
  const summaryPath = path.join(runDir, 'summary.json');

  if (!fs.existsSync(summaryPath)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));

    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeSummary(runDir, summary) {
  fs.mkdirSync(runDir, { recursive: true });
  summary.updatedAt = new Date().toISOString();
  summary.counts = countRuns(summary.runs || []);
  fs.writeFileSync(path.join(runDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
}

function countRuns(runs) {
  const counts = {};

  for (const run of runs) {
    counts[run.status] = (counts[run.status] || 0) + 1;
  }

  return counts;
}

function recordRun(summary, issueId, status, file) {
  summary.runs = (summary.runs || []).filter((entry) => String(entry.issue) !== String(issueId));
  summary.runs.push({ issue: String(issueId), status, file });
}

function isCompletedStatus(status) {
  return ['fixed', 'not_reproduced', 'unresolved'].includes(status);
}

async function promptStashDecision({ input, output }) {
  const rl = readline.createInterface({ input, output });

  try {
    const answer = (await rl.question('The working tree is dirty. [s]tash and continue, [c]ancel? [c]: ')).trim().toLowerCase();
    return answer === 's' || answer === 'stash';
  } finally {
    rl.close();
  }
}

async function promptIssueSelection({ issues, input, output }) {
  output.write('\nSelect issues (comma-separated numbers, "all", or empty for all):\n');
  issues.forEach((issue, index) => {
    output.write(`  ${index + 1}. #${issue.id}  ${issue.title}\n`);
  });

  const rl = readline.createInterface({ input, output });

  try {
    const answer = (await rl.question('Selection: ')).trim();

    if (!answer || answer.toLowerCase() === 'all') {
      return issues;
    }

    const selected = [];

    for (const entry of answer.split(',')) {
      const index = Number.parseInt(entry.trim(), 10) - 1;

      if (Number.isInteger(index) && index >= 0 && index < issues.length) {
        selected.push(issues[index]);
      }
    }

    return selected.length > 0 ? selected : issues;
  } finally {
    rl.close();
  }
}

async function selectIssues({ source, config, isTTY, input, output }) {
  const selected = [];
  const failures = [];

  if (config.issues) {
    const ids = splitIds(config.issues);
    const limited = config.limit ? ids.slice(0, config.limit) : ids;

    for (const id of limited) {
      try {
        selected.push(await source.getIssue(id));
      } catch (error) {
        failures.push({
          issue: { id, title: '', body: '', labels: [], comments: [], url: '', source: config.source },
          reason: `Could not load issue ${id}: ${error.message}`
        });
      }
    }

    return { issues: selected, failures };
  }

  const listed = await source.listIssues({
    labels: config.labels,
    state: config.state,
    jql: config.jql,
    limit: config.limit
  });
  const ordered = sortIssues(listed);
  let candidates = config.limit ? ordered.slice(0, config.limit) : ordered;

  if (isTTY && !config.noInteractive && candidates.length > 0) {
    candidates = await promptIssueSelection({ issues: candidates, input, output });
  }

  for (const issue of candidates) {
    try {
      selected.push(await source.getIssue(issue.id));
    } catch (error) {
      failures.push({ issue, reason: `Could not load issue ${issue.id}: ${error.message}` });
    }
  }

  return { issues: selected, failures };
}

function resolveBaseName(git, configured) {
  let base = String(configured || 'origin/HEAD').trim();

  if (base === 'origin/HEAD' || base === 'HEAD' || base === 'origin') {
    base = git.resolveOriginHead();
  }

  return base
    .replace(/^refs\/remotes\/origin\//, '')
    .replace(/^remotes\/origin\//, '')
    .replace(/^refs\/heads\//, '')
    .replace(/^origin\//, '');
}

function buildSummary({ branch, base, previous = null }) {
  if (previous) {
    return {
      ...previous,
      branch: previous.branch || branch,
      base: previous.base || base,
      runs: Array.isArray(previous.runs) ? previous.runs : [],
      startedAt: previous.startedAt || new Date().toISOString()
    };
  }

  return {
    branch,
    base,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    runs: [],
    counts: {}
  };
}

function collectSecrets(env, config) {
  const names = [
    config.github?.tokenEnv,
    config.gitlab?.tokenEnv,
    config.jira?.tokenEnv,
    'GITHUB_TOKEN',
    'GH_TOKEN',
    'GITLAB_TOKEN',
    'GLAB_TOKEN',
    'JIRA_TOKEN'
  ].filter(Boolean);

  return [...new Set(names.map((name) => env[name]).filter(Boolean))];
}

function statusIcon(status) {
  if (status === 'fixed') {
    return '✓';
  }

  if (status === 'blocked') {
    return '✗';
  }

  return '⚠';
}

export async function runFixBugs(options = {}) {
  const {
    argv = [],
    cwd = process.cwd(),
    env = process.env,
    fetchImpl = globalThis.fetch,
    spawnImpl = undefined,
    stdin = process.stdin,
    stdout = process.stdout,
    stderr = process.stderr,
    isTTY = Boolean(stdin?.isTTY && stdout?.isTTY),
    now = () => new Date(),
    sleep = defaultSleep,
    platform = process.platform,
    gitFactory = createGit,
    sourceFactory = createSource,
    detectAgentFn = detectAgent,
    runAgentFn = runAgentProcess,
    config: providedConfig = null,
    signal = null
  } = options;

  let config = null;
  let activeGit = null;
  let stashActive = false;
  let redact = (text) => String(text ?? '');
  let jsonMode = env.SDD_BUGFIX_OUTPUT === 'json'
    || argv.some((entry, index) => entry === '--output=json' || (entry === '--output' && argv[index + 1] === 'json'));

  try {
    const args = parseFixBugsArgs(argv);

    if (args.help) {
      return { exitCode: 0, output: formatFixBugsHelp() };
    }

    if (args.ui) {
      const { startUiServer } = await import('./ui.js');
      const ui = await startUiServer({
        cwd,
        env,
        port: args.port ?? 0,
        open: !args.noOpen,
        fetchImpl,
        spawnImpl,
        platform
      });

      return {
        exitCode: 0,
        output: `SDD fix-bugs UI: ${ui.url}\nPress Ctrl+C to stop the server.`
      };
    }

    jsonMode = args.output === 'json' || jsonMode;

    config = providedConfig || await resolveBugfixConfig({
      options: args,
      env,
      cwd,
      interactive: isTTY && !args.noInteractive,
      input: stdin,
      output: jsonMode ? stderr : stdout
    });

    jsonMode = config.output === 'json';
    const timeoutMs = parseDuration(config.timeout);
    redact = makeRedactor(collectSecrets(env, config));
    const progressStream = jsonMode ? stderr : stdout;
    const progress = (line) => progressStream.write(`${redact(line)}\n`);

    if (config.configInvalid) {
      progress(`[sdd] ${relativeForDisplay(cwd, config.configPath)} could not be parsed; using defaults and flags.`);
    }

    const git = gitFactory({ cwd });
    activeGit = git;
    const repositoryRoot = git.repositoryRoot();

    if (!repositoryRoot) {
      throw new PreflightError('The current directory is not inside a Git repository.');
    }

    const agent = config.dryRun
      ? tryDetectAgent({ cwd, requested: config.agent, detectAgentFn })
      : detectAgentFn({ cwd, requested: config.agent });

    if (agent?.warning) {
      progress(`[sdd] ${agent.warning}`);
    }

    const resumeSummary = config.resume ? readSummary(path.resolve(cwd, config.resume)) : null;

    if (config.resume && !resumeSummary) {
      throw new PreflightError(`No summary.json was found in ${config.resume}.`);
    }

    const runDir = config.resume
      ? path.resolve(cwd, config.resume)
      : computeRunDirectory(cwd, now());

    const baseBranch = resolveBaseName(git, config.resume ? resumeSummary.base || config.base : config.base);
    const baseRef = `origin/${baseBranch}`;

    progress(`→ git fetch origin ${baseBranch}`);
    git.fetch(baseBranch);

    if (!git.verifyRef(baseRef)) {
      throw new PreflightError(`Base branch ${baseRef} does not exist after fetching.`);
    }

    let branch = config.resume
      ? (resumeSummary.branch || config.branch)
      : config.branch;

    if (!branch) {
      branch = nextBranchName(now(), git.listLocalBranches());
    } else if (!config.resume && git.branchExists(branch)) {
      throw new PreflightError(`Branch ${branch} already exists. Choose another --branch or use --resume.`);
    }

    if (config.resume && !branch) {
      throw new PreflightError('summary.json does not contain a branch name.');
    }

    if (!config.dryRun && git.isDirty()) {
      if (config.stash) {
        stashActive = git.stash();

        if (stashActive) {
          progress('[sdd] Stashed the dirty working tree; it will be restored after the run.');
        }
      } else if (config.noInteractive || !isTTY) {
        throw new PreflightError('The working tree is dirty. Commit or stash the changes, or use --stash.');
      } else if (!(await promptStashDecision({ input: stdin, output: progressStream }))) {
        throw new PreflightError('The working tree is dirty and the run was cancelled.');
      } else {
        stashActive = git.stash();
      }
    }

    const source = await sourceFactory({
      config,
      env,
      fetchImpl,
      sleep,
      now,
      cwd,
      platform,
      spawnImpl
    });
    const selection = await selectIssues({
      source,
      config,
      isTTY,
      input: stdin,
      output: progressStream
    });
    const total = selection.issues.length + selection.failures.length;

    if (total === 0) {
      if (stashActive && activeGit) {
        try {
          activeGit.stashPop();
          stashActive = false;
        } catch {
          // Nothing else to restore; report the empty selection.
        }
      }

      progress('No issues matched the selection.');
      return { exitCode: 0, output: '' };
    }

    if (config.dryRun) {
      const lines = [
        'Dry run: no branch is created, no agent runs, and nothing is committed.',
        `Source: ${config.source}`,
        `Base: ${baseRef}`,
        `Branch: ${branch}`,
        `Agent: ${agent ? agentLabel(agent.id, agent.detected) : '(not detected)'}`,
        'Issues:'
      ];

      for (const issue of selection.issues) {
        lines.push(`  #${issue.id}  ${issue.title}`);
      }
      for (const failure of selection.failures) {
        lines.push(`  #${failure.issue.id}  ${failure.reason}`);
      }

      lines.push('Prompt files:');
      for (const issue of selection.issues) {
        lines.push(`  ${relativeForDisplay(cwd, path.join(runDir, promptFileName(issue.id)))}`);
      }

      if (jsonMode) {
        stderr.write(`${redact(lines.join('\n'))}\n`);
        return { exitCode: 0, output: '' };
      }

      return { exitCode: 0, output: lines.join('\n') };
    }

    fs.mkdirSync(runDir, { recursive: true });
    const summary = buildSummary({ branch, base: baseRef, previous: resumeSummary });
    writeSummary(runDir, summary);

    if (config.resume && typeof git.branchExists === 'function' && git.branchExists(branch)) {
      progress(`→ git switch ${branch}`);
      git.switchBranch(branch);
    } else if (config.resume) {
      progress(`→ git switch -c ${branch} ${baseRef}`);
      git.createBranch(branch, baseRef);
    } else {
      progress(`→ git switch -c ${branch} ${baseRef}`);
      git.createBranch(branch, baseRef);
    }

    const completed = new Set();

    if (resumeSummary) {
      for (const run of summary.runs) {
        const resultPath = path.join(runDir, run.file || resultFileName(run.issue));

        if (isCompletedStatus(run.status) && fs.existsSync(resultPath)) {
          completed.add(String(run.issue));
        }
      }
    }

    const emitted = [];
    const allIssues = [
      ...selection.issues.map((issue) => ({ issue, failure: null })),
      ...selection.failures.map((failure) => ({ issue: failure.issue, failure: failure.reason }))
    ];
    let processed = 0;
    let stopped = false;

    const writeResult = (issue, result) => {
      const file = resultFileName(issue.id);
      fs.writeFileSync(path.join(runDir, file), `${redact(JSON.stringify(result, null, 2))}\n`, 'utf8');
      recordRun(summary, issue.id, result.status, file);
      writeSummary(runDir, summary);
      emitted.push(result);
      return file;
    };

    try {
      for (const entry of allIssues) {
        processed += 1;
        const { issue, failure } = entry;

        if (signal?.aborted) {
          stopped = true;
          progress('[sdd] Run cancelled.');
          break;
        }

        if (completed.has(String(issue.id))) {
          progress(`[${processed}/${total}] #${issue.id}  ${issue.title || '(skipped)'} — already completed, skipping`);
          continue;
        }

        progress(`[${processed}/${total}] #${issue.id}  ${issue.title || issue.id}`);

        if (failure) {
          const result = createBlockedResult({ issue, maxTurns: config.maxTurns, reason: failure });
          writeResult(issue, result);
          progress(`      ${statusIcon(result.status)} ${result.status}`);
        } else {
          const prompt = buildIssuePrompt({ issue, maxTurns: config.maxTurns, branch });
          fs.writeFileSync(path.join(runDir, promptFileName(issue.id)), `${redact(prompt)}\n`, 'utf8');
          progress(`      agent: ${agentLabel(agent.id, agent.detected)}`);

          const promptAbsolute = path.join(runDir, promptFileName(issue.id));
          const promptRelative = path.relative(repositoryRoot, promptAbsolute).split(path.sep).join('/');
          const invocation = buildAgentInvocation(agent.id, promptRelative);
          let agentResult;

          try {
            agentResult = (await runAgentFn({
              ...invocation,
              cwd: repositoryRoot,
              env,
              timeoutMs,
              spawnImpl,
              platform,
              signal
            })) || {};
          } catch (error) {
            agentResult = { stdout: '', stderr: error.message, code: null, timedOut: false, error };
          }

          let result;

          if (agentResult.cancelled) {
            result = createBlockedResult({
              issue,
              maxTurns: config.maxTurns,
              reason: 'Agent run was cancelled.'
            });
            stopped = true;
          } else if (agentResult.timedOut) {
            result = createBlockedResult({
              issue,
              maxTurns: config.maxTurns,
              reason: `Agent timed out after ${config.timeout}.`
            });
          } else if (agentResult.error) {
            result = createBlockedResult({
              issue,
              maxTurns: config.maxTurns,
              reason: `Agent failed: ${agentResult.error.message || agentResult.stderr || 'unknown error'}.`
            });
          } else {
            const parsed = extractJsonObject(agentResult.stdout);

            if (!parsed) {
              result = createBlockedResult({
                issue,
                maxTurns: config.maxTurns,
                reason: 'The agent did not return a parseable bug-fix JSON object.'
              });
            } else {
              const errors = validateBugFixResult(parsed);

              result = errors.length === 0
                ? normalizeBugFixResult(parsed)
                : createBlockedResult({
                  issue,
                  maxTurns: config.maxTurns,
                  reason: `The agent returned an invalid bug-fix result: ${errors[0]}.`
                });
            }
          }

          writeResult(issue, result);
          const commitMessage = result.status === 'fixed' && result.commit?.message ? ` (${result.commit.message})` : '';
          progress(`      ${statusIcon(result.status)} ${result.status}${commitMessage}`);

          if (agentResult.cancelled) {
            break;
          }
        }

        if (config.failFast && summary.runs[summary.runs.length - 1]?.status !== 'fixed') {
          stopped = true;
          progress('[sdd] --fail-fast: stopping after the first issue that was not fixed.');
          break;
        }
      }
    } finally {
      if (stashActive) {
        try {
          git.stashPop();
          stashActive = false;
        } catch (error) {
          progress(`[sdd] ${error.message}`);
        }
      }
    }

    let pushError = null;

    if (config.push) {
      progress(`→ git push -u origin ${branch}`);
      try {
        git.push(branch);
      } catch (error) {
        pushError = error;
        progress(`[sdd] ${error.message}`);
      }
    }

    const runs = summary.runs || [];
    const allFixed = runs.length === total
      && runs.every((run) => run.status === 'fixed')
      && !pushError
      && !stopped;
    const exitCode = allFixed ? 0 : 1;

    const counts = countRuns(runs);
    const countText = Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(', ');

    if (jsonMode) {
      stderr.write(`${redact(`Branch: ${branch}\nSummary: ${countText || '0 issues'}\nOutput: ${relativeForDisplay(cwd, runDir)}`)}\n`);

      if (config.push && !pushError) {
        stderr.write(`Pushed origin/${branch}\n`);
      }

      return {
        exitCode,
        output: emitted.map((result) => redact(JSON.stringify(result))).join('\n')
      };
    }

    const lines = [
      '',
      `Özet: ${countText || '0 issues'}`,
      `Output: ${relativeForDisplay(cwd, runDir)}`,
      config.push
        ? (pushError ? `Push failed: ${pushError.message}` : `Pushed origin/${branch}`)
        : `Next: git push -u origin ${branch}`
    ];

    if (stopped) {
      lines.push(signal?.aborted
        ? 'Stopped by the user.'
        : 'Stopped early because of --fail-fast.');
    }

    return { exitCode, output: lines.join('\n') };
  } catch (error) {
    if (stashActive && activeGit) {
      try {
        activeGit.stashPop();
        stashActive = false;
      } catch {
        // The original failure is more useful than the stash error.
      }
    }

    const resolvedJsonMode = config?.output === 'json' || jsonMode;
    const message = redact(error instanceof PreflightError
      ? error.message
      : `Unexpected failure: ${error.message}`);
    const exitCode = error.exitCode || 2;

    if (resolvedJsonMode) {
      stderr.write(`sdd fix-bugs: ${message}\n`);
      return { exitCode, output: '' };
    }

    return { exitCode, output: `sdd fix-bugs: ${message}` };
  }
}

function tryDetectAgent({ cwd, requested, detectAgentFn }) {
  try {
    return detectAgentFn({ cwd, requested });
  } catch {
    return null;
  }
}
