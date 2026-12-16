import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';

import { parseFixBugsArgs } from './args.js';
import { formatFixBugsHelp } from './help.js';
import { parseDuration, resolveBugfixConfig } from './config.js';
import { createGit, nextBranchName } from './git.js';
import { buildIssuePrompt, buildPromptPreview, promptFileName, resultFileName } from './prompt.js';
import {
  createBlockedResult,
  extractJsonObject,
  makeRedactor,
  normalizeBugFixResult,
  validateBugFixResult
} from './result.js';
import {
  agentLabel,
  buildAgentCommand,
  describeAgentInvocation,
  detectAgent,
  findNativeExecutable,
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

function createAgentOutputTracker(progress, { intervalMs = 1_200, maxChars = 220 } = {}) {
  let buffer = '';
  let lastWriteAt = 0;
  let pending = null;
  let stopped = false;

  const write = (line) => {
    const text = String(line).replace(/\s+/g, ' ').trim();

    if (!text) {
      return;
    }

    const clipped = text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
    progress(`      │ ${clipped}`);
  };

  return {
    push(chunk) {
      if (stopped) {
        return;
      }

      buffer += String(chunk);
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      const line = [...lines].reverse().find((entry) => entry.trim());

      if (!line) {
        return;
      }

      const nowMs = Date.now();

      if (nowMs - lastWriteAt < intervalMs) {
        pending = line;
        return;
      }

      lastWriteAt = nowMs;
      pending = null;
      write(line);
    },

    flush() {
      if (pending) {
        write(pending);
        pending = null;
      }

      if (buffer.trim()) {
        write(buffer);
        buffer = '';
      }
    },

    stop() {
      this.flush();
      stopped = true;
    }
  };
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

    if (args.daemon) {
      const { runDaemon } = await import('./daemon.js');

      return runDaemon({
        cwd,
        env,
        fetchImpl,
        gitFactory,
        sourceFactory,
        detectAgentFn,
        runAgentFn,
        platform,
        spawnImpl,
        now,
        sleep,
        output: stdout,
        signal
      });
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

    // A dry run tolerates "nothing is installed" so the preview still shows the commands it
    // would use. An explicitly requested agent is different: a typo or an unsupported target is a
    // real mistake and must fail the dry run instead of being previewed as if it would work.
    let agent = null;

    if (!config.dryRun) {
      agent = detectAgentFn({ cwd, requested: config.agent });
    } else if (config.agent) {
      try {
        agent = detectAgentFn({ cwd, requested: config.agent });
      } catch (error) {
        if (error instanceof PreflightError) {
          throw error;
        }

        agent = null;
      }
    } else {
      agent = tryDetectAgent({ cwd, requested: config.agent, detectAgentFn });
    }

    if (agent?.warning) {
      progress(`[sdd] ${agent.warning}`);
    }

    const agentExecutable = agent ? findNativeExecutable(agent.id, { env, platform }) : null;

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

    if (source?.authWarning) {
      progress('[sdd] ' + redact(source.authWarning));
    }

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

      // Dry run writes nothing, so the label has to say what these paths would be.
      lines.push('Would write prompt files:');
      for (const issue of selection.issues) {
        lines.push(`  ${relativeForDisplay(cwd, path.join(runDir, promptFileName(issue.id)))}`);
      }

      lines.push('Commands:');

      if (agent) {
        for (const issue of selection.issues) {
          const preview = redact(buildPromptPreview({ issue, maxTurns: config.maxTurns }));
          const command = describeAgentInvocation(agent.id, preview, {
            platform,
            executable: agentExecutable,
            promptLabel: null
          });

          lines.push(`  #${issue.id}  ${command}`);
        }
      } else {
        for (const agentId of ['claude', 'codex', 'opencode']) {
          const executable = findNativeExecutable(agentId, { env, platform });
          const command = describeAgentInvocation(agentId, '<prompt>', { platform, executable, promptLabel: '<prompt>' });

          lines.push(`  ${agentId}  ${command}`);
        }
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
    const fixedIssues = [];
    const warnings = [];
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
          const prompt = redact(buildIssuePrompt({ issue, maxTurns: config.maxTurns, branch }));
          fs.writeFileSync(path.join(runDir, promptFileName(issue.id)), `${prompt}\n`, 'utf8');
          progress(`      agent: ${agentLabel(agent.id, agent.detected)}`);

          const invocation = buildAgentCommand(agent.id, prompt, { platform, executable: agentExecutable });
          const agentOutput = createAgentOutputTracker(progress);
          const startedAtMs = Date.now();
          const heartbeat = setInterval(() => {
            const seconds = Math.max(1, Math.round((Date.now() - startedAtMs) / 1_000));
            progress(`      … agent still running (${seconds}s)`);
          }, 15_000);
          heartbeat.unref?.();
          let agentResult;

          try {
            agentResult = (await runAgentFn({
              ...invocation,
              cwd: repositoryRoot,
              env,
              timeoutMs,
              spawnImpl,
              platform,
              signal,
              onOutput: agentOutput.push
            })) || {};
          } catch (error) {
            agentResult = { stdout: '', stderr: error.message, code: null, timedOut: false, error };
          } finally {
            clearInterval(heartbeat);
            agentOutput.stop();
          }

          let result;

          if (agentResult.cancelled) {
            result = createBlockedResult({
              issue,
              maxTurns: config.maxTurns,
              reason: 'Agent run was cancelled.'
            });
            warnings.push(`#${issue.id}: run cancelled.`);
            stopped = true;
          } else if (agentResult.timedOut) {
            result = createBlockedResult({
              issue,
              maxTurns: config.maxTurns,
              reason: `Agent timed out after ${config.timeout}.`
            });
            warnings.push(`#${issue.id}: agent timed out after ${config.timeout}.`);
          } else if (agentResult.error) {
            const reason = agentResult.error.message || agentResult.stderr || 'unknown error';
            result = createBlockedResult({
              issue,
              maxTurns: config.maxTurns,
              reason: `Agent failed: ${reason}.`
            });
            warnings.push(`#${issue.id}: agent failed: ${reason}.`);
          } else {
            const parsed = extractJsonObject(agentResult.stdout);

            if (!parsed) {
              const cause = describeAgentFailure(agentResult);
              const suffix = cause ? ` (${cause})` : '';
              result = createBlockedResult({
                issue,
                maxTurns: config.maxTurns,
                reason: `The agent did not return a parseable bug-fix JSON object${suffix}.`
              });
              warnings.push(`#${issue.id}: agent did not return parseable bug-fix JSON${suffix}.`);
            } else {
              const errors = validateBugFixResult(parsed);

              result = errors.length === 0
                ? normalizeBugFixResult(parsed)
                : createBlockedResult({
                  issue,
                  maxTurns: config.maxTurns,
                  reason: `The agent returned an invalid bug-fix result: ${errors[0]}.`
                });

              if (errors.length > 0) {
                warnings.push(`#${issue.id}: invalid bug-fix result: ${errors[0]}.`);
              }
            }
          }

          writeResult(issue, result);

          if (result.status === 'fixed' && result.commit?.created) {
            fixedIssues.push(issue);
          }

          const commitMessage = result.status === 'fixed' && result.commit?.message ? ` (${result.commit.message})` : '';
          progress(`      ${statusIcon(result.status)} ${result.status}${commitMessage}`);

          if (result.status === 'blocked' && result.unresolved_issues?.[0]) {
            progress(`      ⚠ ${result.unresolved_issues[0]}`);
          }

          if (agentResult.cancelled) {
            break;
          }
        }

        if (config.failFast && summary.runs[summary.runs.length - 1]?.status !== 'fixed') {
          stopped = true;
          warnings.push('Stopped early because of --fail-fast.');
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
        warnings.push(`Push failed: ${error.message}`);
        progress(`[sdd] ${error.message}`);
      }
    }

    const closedIssues = [];
    const closeFailures = [];

    if (config.push && !pushError && fixedIssues.length > 0) {
      if (typeof source.closeIssue !== 'function') {
        closeFailures.push({ id: null, message: 'The provider does not support closing issues.' });
      } else {
        for (const issue of fixedIssues) {
          try {
            await source.closeIssue(issue.id);
            closedIssues.push(String(issue.id));
            progress(`      closed #${issue.id}`);
          } catch (error) {
            closeFailures.push({ id: String(issue.id), message: error.message || String(error) });
            progress(`      could not close #${issue.id}: ${error.message || String(error)}`);
          }
        }
      }
    }

    for (const entry of closeFailures) {
      warnings.push(entry.id ? `Could not close #${entry.id}: ${entry.message}` : entry.message);
    }

    if (fixedIssues.length > 0 && !config.push) {
      warnings.push('Fixed issues were not closed because the branch was not pushed.');
    }

    if (fixedIssues.length > 0 && pushError) {
      warnings.push('Fixed issues were not closed because the push failed.');
    }

    const runs = summary.runs || [];
    const allFixed = runs.length === total
      && runs.every((run) => run.status === 'fixed')
      && !pushError
      && !stopped;
    const exitCode = allFixed ? 0 : 1;

    const counts = countRuns(runs);
    const countText = Object.entries(counts).map(([status, count]) => `${count} ${status}`).join(', ');
    const closedText = closedIssues.length > 0
      ? `Closed: ${closedIssues.map((id) => `#${id}`).join(', ')}`
      : '';
    const closeFailureText = closeFailures.length > 0
      ? `Close failed: ${closeFailures.map((entry) => (entry.id ? `#${entry.id}: ${entry.message}` : entry.message)).join('; ')}`
      : '';
    const closeSkipText = fixedIssues.length === 0
      ? ''
      : (!config.push
        ? 'Fixed issues were not closed because the branch was not pushed.'
        : (pushError ? 'Fixed issues were not closed because the push failed.' : ''));

    if (jsonMode) {
      stderr.write(`${redact(`Branch: ${branch}\nSummary: ${countText || '0 issues'}\nOutput: ${relativeForDisplay(cwd, runDir)}`)}\n`);

      if (config.push && !pushError) {
        stderr.write(`Pushed origin/${branch}\n`);
      }

      if (closedText) {
        stderr.write(`${redact(closedText)}\n`);
      }

      if (closeFailureText) {
        stderr.write(`${redact(closeFailureText)}\n`);
      }

      if (closeSkipText) {
        stderr.write(`${redact(closeSkipText)}\n`);
      }

      for (const warning of warnings) {
        stderr.write(`[sdd] ${redact(warning)}\n`);
      }

      return {
        exitCode,
        output: emitted.map((result) => redact(JSON.stringify(result))).join('\n'),
        warnings: warnings.map((entry) => redact(entry))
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

    if (closedText) {
      lines.push(closedText);
    }

    if (closeFailureText) {
      lines.push(closeFailureText);
    }

    if (closeSkipText) {
      lines.push(closeSkipText);
    }

    if (stopped) {
      lines.push(signal?.aborted
        ? 'Stopped by the user.'
        : 'Stopped early because of --fail-fast.');
    }

    // Per-issue reasons (agent exit code, invalid result, cancelled) only lived in the warnings
    // array, which no output channel printed, so a blocked issue looked unexplained.
    for (const warning of warnings) {
      if (warning === 'Stopped early because of --fail-fast.') {
        continue;
      }

      lines.push(redact(warning));
    }

    return { exitCode, output: lines.join('\n'), warnings: warnings.map((entry) => redact(entry)) };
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

// A missing exit code or stderr used to leave "no JSON" as the only clue; naming the code, the
// first stderr line and the truncation makes the real cause reachable.
function describeAgentFailure(agentResult = {}) {
  const parts = [];
  const code = agentResult.code === null || agentResult.code === undefined ? null : Number(agentResult.code);

  if (code !== null && Number.isFinite(code)) {
    parts.push('exit code ' + code);
  }

  const stderr = String(agentResult.stderr || '').split('\n').map((line) => line.trim()).find(Boolean);
  if (stderr) {
    parts.push('stderr: ' + stderr.slice(0, 300));
  }

  if (agentResult.truncated) {
    parts.push('agent output truncated at 10 MB');
  }

  return parts.join(', ');
}

function tryDetectAgent({ cwd, requested, detectAgentFn }) {
  try {
    return detectAgentFn({ cwd, requested });
  } catch {
    return null;
  }
}
