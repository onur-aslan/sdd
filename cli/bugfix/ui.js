import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
  CONFIG_RELATIVE_PATH,
  DEFAULT_CONFIG,
  configForPersistence,
  parseDuration,
  readConfigFile,
  saveConfigFile,
  sanitizeConfigForDisk
} from './config.js';
import { createGit } from './git.js';
import { detectAgent, findInstalledAgents } from './agents.js';
import { checkCliAuth } from './cli-auth.js';
import { createSource } from './sources/index.js';
import { makeRedactor } from './result.js';
import { PreflightError } from './errors.js';
import {
  DAEMON_LOG_RELATIVE_PATH,
  clearDaemonStop,
  clearSchedule,
  normalizeSchedule,
  readDaemonStatus,
  readLogTail,
  readSchedule,
  requestDaemonStop,
  writeSchedule
} from './schedule.js';

const HOST = '127.0.0.1';
const MAX_BODY_BYTES = 1024 * 1024;
const SOURCE_IDS = ['github', 'gitlab', 'jira'];
const AGENT_IDS = ['claude', 'codex', 'opencode'];

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function splitList(value) {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => splitList(entry));
  }

  if (typeof value !== 'string') {
    return [];
  }

  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function positiveInteger(value, label, fallback = null) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const parsed = Number.parseInt(String(value), 10);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new PreflightError(`${label} must be a positive integer.`);
  }

  return parsed;
}

function findSecretKey(value, prefix = '') {
  if (!isObject(value)) {
    return null;
  }

  for (const [key, entry] of Object.entries(value)) {
    if (key === 'tokenEnv') {
      continue;
    }

    if (/token|password|secret|credential/i.test(key)) {
      return `${prefix}${key}`;
    }

    const nested = findSecretKey(entry, `${prefix}${key}.`);

    if (nested) {
      return nested;
    }
  }

  return null;
}

function parseBoolean(value) {
  return value === true || value === 'true' || value === 'on' || value === 1;
}

export function configToForm(config = {}) {
  const safe = sanitizeConfigForDisk(isObject(config) ? config : {});
  const github = { ...DEFAULT_CONFIG.github, ...(isObject(safe.github) ? safe.github : {}) };
  const gitlab = { ...DEFAULT_CONFIG.gitlab, ...(isObject(safe.gitlab) ? safe.gitlab : {}) };
  const jira = { ...DEFAULT_CONFIG.jira, ...(isObject(safe.jira) ? safe.jira : {}) };
  const labels = splitList(safe.labels ?? safe.label ?? github.label ?? gitlab.label);

  return {
    source: SOURCE_IDS.includes(safe.source) ? safe.source : 'github',
    github,
    gitlab,
    jira,
    base: text(safe.base) || DEFAULT_CONFIG.base,
    agent: safe.agent || 'auto',
    maxTurns: safe.maxTurns ?? DEFAULT_CONFIG.maxTurns,
    timeout: safe.timeout ?? DEFAULT_CONFIG.timeout,
    output: safe.output ?? DEFAULT_CONFIG.output,
    labels: labels.join(', '),
    state: text(safe.state ?? github.state ?? gitlab.state),
    jql: text(safe.jql ?? jira.jql),
    issues: Array.isArray(safe.issues) ? safe.issues.join(', ') : text(safe.issues),
    limit: safe.limit ?? ''
  };
}

export function buildConfigFromForm(raw = {}, cwd = process.cwd(), { dryRun = false } = {}) {
  if (!isObject(raw)) {
    throw new PreflightError('The settings payload must be an object.');
  }

  const secretKey = findSecretKey(raw);

  if (secretKey) {
    throw new PreflightError(
      `${secretKey} is not accepted by the UI. Store the token in an environment variable and use its name in tokenEnv.`
    );
  }

  const source = text(raw.source || 'github').toLowerCase();

  if (!SOURCE_IDS.includes(source)) {
    throw new PreflightError('Source must be github, gitlab, or jira.');
  }

  const githubInput = isObject(raw.github) ? raw.github : {};
  const gitlabInput = isObject(raw.gitlab) ? raw.gitlab : {};
  const jiraInput = isObject(raw.jira) ? raw.jira : {};
  const labels = splitList(raw.labels ?? raw.label ?? '');
  const explicitIssues = splitList(raw.issues ?? '');
  const state = text(raw.state) || null;
  const jql = text(raw.jql) || text(jiraInput.jql) || null;
  const base = text(raw.base) || DEFAULT_CONFIG.base;
  const output = text(raw.output) || DEFAULT_CONFIG.output;
  const agent = text(raw.agent).toLowerCase();
  const maxTurns = positiveInteger(raw.maxTurns ?? DEFAULT_CONFIG.maxTurns, 'Max turns');
  const limit = positiveInteger(raw.limit, 'Limit', null);
  const timeout = text(raw.timeout) || DEFAULT_CONFIG.timeout;

  if (!['text', 'json'].includes(output)) {
    throw new PreflightError('Output must be text or json.');
  }

  parseDuration(timeout);

  let selectedAgent = null;

  if (agent && agent !== 'auto') {
    if (agent === 'cursor') {
      throw new PreflightError('Cursor is not supported in v1. Use claude, codex, or opencode.');
    }

    if (!AGENT_IDS.includes(agent)) {
      throw new PreflightError('Agent must be claude, codex, opencode, or auto.');
    }

    selectedAgent = agent;
  }

  const github = {
    baseUrl: text(githubInput.baseUrl) || DEFAULT_CONFIG.github.baseUrl,
    repo: text(githubInput.repo) || null,
    tokenEnv: text(githubInput.tokenEnv) || DEFAULT_CONFIG.github.tokenEnv,
    label: labels.length > 0 ? labels.join(',') : (text(githubInput.label) || null),
    state: state || text(githubInput.state) || null
  };
  const gitlab = {
    baseUrl: text(gitlabInput.baseUrl) || DEFAULT_CONFIG.gitlab.baseUrl,
    project: text(gitlabInput.project) || null,
    tokenEnv: text(gitlabInput.tokenEnv) || DEFAULT_CONFIG.gitlab.tokenEnv,
    label: labels.length > 0 ? labels.join(',') : (text(gitlabInput.label) || null),
    state: state || text(gitlabInput.state) || null
  };
  const jira = {
    baseUrl: text(jiraInput.baseUrl) || null,
    email: text(jiraInput.email) || null,
    auth: text(jiraInput.auth) || DEFAULT_CONFIG.jira.auth,
    apiVersion: String(jiraInput.apiVersion || DEFAULT_CONFIG.jira.apiVersion),
    tokenEnv: text(jiraInput.tokenEnv) || DEFAULT_CONFIG.jira.tokenEnv,
    jql
  };

  if ((source === 'github' && !github.repo) || (source === 'gitlab' && !gitlab.project)) {
    let inferred = null;

    try {
      inferred = createGit({ cwd }).inferRepository();
    } catch {
      inferred = null;
    }

    if (source === 'github' && !github.repo && inferred?.target && (!inferred.source || inferred.source === 'github')) {
      github.repo = inferred.target;
    }

    if (source === 'gitlab' && !gitlab.project && inferred?.target && (!inferred.source || inferred.source === 'gitlab')) {
      gitlab.project = inferred.target;
    }
  }

  if (source === 'github' && !github.repo) {
    throw new PreflightError('GitHub repository is required (owner/repo).');
  }

  if (source === 'gitlab' && !gitlab.project) {
    throw new PreflightError('GitLab project is required (group/project or numeric id).');
  }

  if (source === 'jira') {
    if (!jira.baseUrl) {
      throw new PreflightError('Jira base URL is required.');
    }

    if (!['basic', 'bearer'].includes(jira.auth)) {
      throw new PreflightError('Jira auth must be basic or bearer.');
    }

    if (jira.auth === 'basic' && !jira.email) {
      throw new PreflightError('Jira basic auth requires an account email.');
    }

    if (!['2', '3'].includes(jira.apiVersion)) {
      throw new PreflightError('Jira API version must be 2 or 3.');
    }
  }

  return {
    source,
    cwd,
    agent: selectedAgent,
    base,
    maxTurns,
    timeout,
    output,
    labels,
    state,
    jql,
    issues: explicitIssues.length > 0 ? explicitIssues : null,
    limit,
    branch: null,
    resume: null,
    push: parseBoolean(raw.push),
    failFast: parseBoolean(raw.failFast),
    dryRun: Boolean(dryRun),
    stash: parseBoolean(raw.stash),
    noInteractive: true,
    noSave: false,
    github,
    gitlab,
    jira,
    configPath: path.resolve(cwd, CONFIG_RELATIVE_PATH),
    configInvalid: false
  };
}

function collectSecrets(env, config = {}) {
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

  return [...new Set(names.map((name) => env[name]).filter((value) => typeof value === 'string' && value.length > 0))];
}

function envPresence(env, form) {
  const names = new Set(['GITHUB_TOKEN', 'GITLAB_TOKEN', 'JIRA_TOKEN', 'JIRA_EMAIL']);

  for (const name of ['GH_TOKEN', 'GLAB_TOKEN']) {
    if (env[name]) {
      names.add(name);
    }
  }

  for (const name of [form.github?.tokenEnv, form.gitlab?.tokenEnv, form.jira?.tokenEnv]) {
    if (name) {
      names.add(name);
    }
  }

  return Object.fromEntries(
    [...names].sort().map((name) => [name, Boolean(env[name])])
  );
}

function createCapture() {
  let value = '';

  return {
    write(chunk) {
      value += String(chunk);
    },
    text() {
      return value;
    }
  };
}

function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let rejected = false;

    req.on('data', (chunk) => {
      if (rejected) {
        return;
      }

      body += chunk;

      if (body.length > MAX_BODY_BYTES) {
        rejected = true;
        reject(new PreflightError('The settings payload is too large.'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (rejected) {
        return;
      }

      if (!body.trim()) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new PreflightError('The settings payload is not valid JSON.'));
      }
    });

    req.on('error', (error) => {
      if (!rejected) {
        reject(error);
      }
    });
  });
}

function serveAsset(res, name) {
  const contentTypes = {
    'index.html': 'text/html; charset=utf-8',
    'app.js': 'text/javascript; charset=utf-8',
    'styles.css': 'text/css; charset=utf-8'
  };

  try {
    const content = fs.readFileSync(new URL(`./ui/${name}`, import.meta.url));
    res.statusCode = 200;
    res.setHeader('Content-Type', contentTypes[name] || 'application/octet-stream');
    res.end(content);
  } catch {
    json(res, 404, { error: 'Not found.' });
  }
}

function openBrowser(url) {
  try {
    const platform = process.platform;
    const command = platform === 'win32'
      ? (process.env.ComSpec || 'cmd.exe')
      : (platform === 'darwin' ? 'open' : 'xdg-open');
    const args = platform === 'win32'
      ? ['/c', 'start', '', url]
      : [url];
    const child = spawn(command, args, {
      stdio: 'ignore',
      detached: true,
      windowsHide: true
    });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The URL is printed by the CLI, so opening the browser is only a convenience.
  }
}

async function defaultRunFixBugs(options) {
  const { runFixBugs } = await import('./runner.js');
  return runFixBugs(options);
}

function spawnDaemonProcess({ cwd, env }) {
  const script = fileURLToPath(new URL('../../bin/sdd.js', import.meta.url));
  const child = spawn(process.execPath, [script, 'fix-bugs', '--daemon'], {
    cwd,
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  });

  child.on('error', () => {});
  child.unref();
  return child;
}

export async function startUiServer({
  cwd = process.cwd(),
  env = process.env,
  port = 0,
  open = true,
  fetchImpl = globalThis.fetch,
  sleep = undefined,
  now = () => new Date(),
  gitFactory = createGit,
  sourceFactory = createSource,
  detectAgentFn = detectAgent,
  findInstalledAgentsFn = findInstalledAgents,
  runFixBugsFn = null,
  runAgentFn = null,
  openUrlFn = openBrowser,
  platform = process.platform,
  spawnImpl = undefined,
  spawnDaemonFn = spawnDaemonProcess,
  autoStartDaemon = true,
  cliAuthFn = checkCliAuth
} = {}) {
  const sessionToken = randomBytes(24).toString('hex');
  const executeRun = runFixBugsFn || defaultRunFixBugs;
  const jobs = new Map();
  let activeJob = null;
  let server = null;
  let actualPort = port;

  const safeCliAuth = async (input) => {
    try {
      return await cliAuthFn(input);
    } catch (error) {
      return {
        supported: true,
        command: input.source === 'github' ? 'gh' : 'glab',
        host: null,
        label: input.source === 'github' ? 'GitHub CLI' : 'GitLab CLI',
        installed: false,
        authenticated: false,
        message: error.message || 'Could not check the provider CLI.'
      };
    }
  };

  const runOptions = () => ({
    cwd,
    env,
    fetchImpl,
    gitFactory,
    sourceFactory,
    detectAgentFn,
    platform,
    spawnImpl,
    now,
    sleep,
    ...(runAgentFn ? { runAgentFn } : {})
  });

  const ensureDaemon = () => {
    const current = readDaemonStatus(cwd, now());

    if (current?.running) {
      return { running: true, starting: false, pid: current.pid ?? null, status: current };
    }

    try {
      const child = spawnDaemonFn({ cwd, env });
      return { running: false, starting: true, pid: child?.pid ?? null, status: null };
    } catch (error) {
      throw new PreflightError(`The schedule was saved, but the daemon could not start: ${error.message || String(error)}`);
    }
  };

  const scheduleState = () => {
    const state = readSchedule(cwd);
    const daemon = readDaemonStatus(cwd, now());
    const logPath = daemon?.runningLogPath || daemon?.lastRun?.logPath || DAEMON_LOG_RELATIVE_PATH;
    const log = readLogTail(cwd, logPath);

    return {
      schedule: state.schedule,
      schedulePath: state.path,
      scheduleExists: state.exists,
      scheduleInvalid: state.invalid,
      daemon,
      log
    };
  };

  const authorized = (req, url) => {
    const header = req.headers['x-sdd-token'];
    const query = url.searchParams.get('token');

    return header === sessionToken || query === sessionToken;
  };

  const buildState = async () => {
    const fileState = readConfigFile(cwd);
    const form = configToForm(fileState.config);
    let git = { repo: null };
    let inferred = null;
    let installed = [];
    let detected = null;
    let agentError = null;

    try {
      const gitClient = gitFactory({ cwd });
      const repo = gitClient.repositoryRoot();

      if (repo) {
        try {
          inferred = gitClient.inferRepository ? gitClient.inferRepository() : null;
        } catch {
          inferred = null;
        }

        git = {
          repo,
          branch: gitClient.currentBranch ? gitClient.currentBranch() : null,
          dirty: gitClient.isDirty ? Boolean(gitClient.isDirty()) : false,
          originHead: gitClient.resolveOriginHead ? gitClient.resolveOriginHead() : null,
          branches: gitClient.listRemoteBranches ? gitClient.listRemoteBranches() : [],
          remote: inferred?.remote || null
        };
      }
    } catch (error) {
      git = { repo: null, error: error.message };
    }

    try {
      installed = findInstalledAgentsFn(cwd);
    } catch {
      installed = [];
    }

    try {
      detected = detectAgentFn({
        cwd,
        requested: form.agent === 'auto' ? null : form.agent
      });
    } catch (error) {
      agentError = error.message;
    }

    const [githubCli, gitlabCli] = await Promise.all([
      safeCliAuth({ source: 'github', config: form.github, cwd, env, platform, spawnImpl }),
      safeCliAuth({ source: 'gitlab', config: form.gitlab, cwd, env, platform, spawnImpl })
    ]);

    return {
      cwd,
      configPath: fileState.path,
      configExists: fileState.exists,
      configInvalid: fileState.invalid,
      form,
      inferred,
      defaults: DEFAULT_CONFIG,
      git,
      agents: {
        installed,
        detected,
        error: agentError
      },
      cliAuth: {
        github: githubCli,
        gitlab: gitlabCli
      },
      envPresence: envPresence(env, form)
    };
  };

  const startJob = (config) => {
    if (activeJob && !activeJob.done) {
      const error = new Error('A fix-bugs run is already in progress.');
      error.statusCode = 409;
      throw error;
    }

    const id = randomBytes(8).toString('hex');
    const controller = new AbortController();
    const redact = makeRedactor(collectSecrets(env, config));
    const job = {
      id,
      buffer: '',
      done: false,
      exitCode: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      warnings: [],
      controller
    };
    const stream = {
      write(chunk) {
        job.buffer += redact(chunk);
      }
    };

    jobs.set(id, job);
    activeJob = job;

    Promise.resolve().then(async () => {
      try {
        const result = await executeRun({
          ...runOptions(),
          argv: ['--no-interactive'],
          config,
          isTTY: false,
          stdin: process.stdin,
          stdout: stream,
          stderr: stream,
          signal: controller.signal
        });

        if (result?.output) {
          stream.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
        }

        job.exitCode = Number.isInteger(result?.exitCode) ? result.exitCode : 1;
        job.warnings = Array.isArray(result?.warnings)
          ? result.warnings.map((entry) => redact(String(entry)))
          : [];
      } catch (error) {
        stream.write(`Unexpected failure: ${redact(error.message || String(error))}\n`);
        job.exitCode = 2;
      } finally {
        job.done = true;
        job.finishedAt = new Date().toISOString();
        if (activeJob === job) {
          activeJob = null;
        }
      }
    });

    return job;
  };

  const handler = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'"
    );

    try {
      const url = new URL(req.url || '/', `http://${HOST}:${actualPort}`);

      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        serveAsset(res, 'index.html');
        return;
      }

      if (req.method === 'GET' && url.pathname === '/app.js') {
        serveAsset(res, 'app.js');
        return;
      }

      if (req.method === 'GET' && url.pathname === '/styles.css') {
        serveAsset(res, 'styles.css');
        return;
      }

      if (req.method === 'GET' && url.pathname === '/favicon.ico') {
        res.statusCode = 204;
        res.end();
        return;
      }

      if (!url.pathname.startsWith('/api/')) {
        json(res, 404, { error: 'Not found.' });
        return;
      }

      if (!authorized(req, url)) {
        json(res, 401, { error: 'Unauthorized. Open the URL printed by the CLI.' });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/state') {
        json(res, 200, await buildState());
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/schedule') {
        json(res, 200, scheduleState());
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/schedule') {
        const raw = await readJson(req);
        const repeat = raw.repeat === 'daily' ? 'daily' : (raw.repeat === 'once' ? 'once' : null);

        if (!repeat) {
          throw new PreflightError('Schedule repeat must be "once" or "daily".');
        }

        const config = buildConfigFromForm(raw, cwd);

        saveConfigFile(configForPersistence(config), cwd);

        const schedule = normalizeSchedule({
          runAt: raw.runAt,
          repeat,
          config
        }, now());
        const savedPath = writeSchedule(schedule, cwd);
        clearDaemonStop(cwd);

        let daemon;

        try {
          daemon = ensureDaemon();
        } catch (error) {
          clearSchedule(cwd);
          throw error;
        }

        json(res, 200, {
          saved: true,
          path: savedPath,
          schedule,
          daemon
        });
        return;
      }

      if (req.method === 'DELETE' && url.pathname === '/api/schedule') {
        clearSchedule(cwd);
        requestDaemonStop(cwd);
        json(res, 200, {
          cancelled: true,
          ...scheduleState()
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/config') {
        const raw = await readJson(req);
        const config = buildConfigFromForm(raw, cwd);
        const savedPath = saveConfigFile(configForPersistence(config), cwd);

        json(res, 200, {
          saved: true,
          path: savedPath,
          form: configToForm(configForPersistence(config))
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/filter-options') {
        const raw = await readJson(req);
        const config = buildConfigFromForm(raw, cwd);
        const redact = makeRedactor(collectSecrets(env, config));

        try {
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

          if (typeof source.listFilterOptions !== 'function') {
            throw new PreflightError('This provider does not support filter options.');
          }

          const options = await source.listFilterOptions();
          const labels = Array.isArray(options?.labels)
            ? [...new Set(options.labels.filter((entry) => typeof entry === 'string' && entry.trim()).map((entry) => entry.trim()))]
            : [];
          const states = Array.isArray(options?.states)
            ? [...new Set(options.states.filter((entry) => typeof entry === 'string' && entry.trim()).map((entry) => entry.trim()))]
            : [];

          json(res, 200, { ok: true, labels, states });
        } catch (error) {
          json(res, 400, { ok: false, error: redact(error.message || 'Could not load filter options.') });
        }

        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/test-connection') {
        const raw = await readJson(req);
        const config = buildConfigFromForm(raw, cwd);
        const redact = makeRedactor(collectSecrets(env, config));

        try {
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
          let issues;

          if (config.issues) {
            const ids = config.limit ? config.issues.slice(0, config.limit) : config.issues;
            issues = [];

            for (const id of ids) {
              issues.push(await source.getIssue(id));
            }
          } else {
            issues = await source.listIssues({
              labels: config.labels,
              state: config.state,
              jql: config.jql,
              limit: config.limit || 10
            });
          }

          let first = null;
          let warning = null;

          if (issues.length > 0) {
            try {
              const full = config.issues
                ? issues[0]
                : await source.getIssue(issues[0].id);
              first = {
                id: String(full.id),
                comments: Array.isArray(full.comments) ? full.comments.length : 0
              };
            } catch (error) {
              warning = redact(error.message || 'The issue list worked, but loading the first issue failed.');
            }
          }

          json(res, 200, {
            ok: true,
            count: issues.length,
            issues: issues.map((issue) => ({
              id: String(issue.id),
              title: issue.title,
              url: issue.url,
              labels: Array.isArray(issue.labels) ? issue.labels : []
            })),
            first,
            warning
          });
        } catch (error) {
          json(res, 400, { ok: false, error: redact(error.message || 'Connection failed.') });
        }

        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/dry-run') {
        const raw = await readJson(req);
        const config = buildConfigFromForm(raw, cwd, { dryRun: true });
        config.output = 'text';
        const capture = createCapture();
        const redact = makeRedactor(collectSecrets(env, config));
        const result = await executeRun({
          ...runOptions(),
          argv: ['--no-interactive'],
          config,
          isTTY: false,
          stdin: process.stdin,
          stdout: capture,
          stderr: capture
        });
        const output = `${capture.text()}${result?.output ? `\n${result.output}` : ''}`.trim();

        json(res, 200, {
          exitCode: Number.isInteger(result?.exitCode) ? result.exitCode : 1,
          output: redact(output)
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/run') {
        const raw = await readJson(req);
        const config = buildConfigFromForm(raw, cwd);
        saveConfigFile(configForPersistence(config), cwd);
        const job = startJob(config);

        json(res, 202, {
          jobId: job.id,
          startedAt: job.startedAt
        });
        return;
      }

      const jobMatch = /^\/api\/jobs\/([a-f0-9]+)$/.exec(url.pathname);

      if (req.method === 'GET' && jobMatch) {
        const job = jobs.get(jobMatch[1]);

        if (!job) {
          json(res, 404, { error: 'Run not found.' });
          return;
        }

        json(res, 200, {
          id: job.id,
          output: job.buffer,
          done: job.done,
          exitCode: job.exitCode,
          warnings: job.warnings,
          startedAt: job.startedAt,
          finishedAt: job.finishedAt
        });
        return;
      }

      const stopMatch = /^\/api\/jobs\/([a-f0-9]+)\/stop$/.exec(url.pathname);

      if (req.method === 'POST' && stopMatch) {
        const job = jobs.get(stopMatch[1]);

        if (!job) {
          json(res, 404, { error: 'Run not found.' });
          return;
        }

        job.controller.abort();
        json(res, 200, { stopped: true });
        return;
      }

      json(res, 404, { error: 'Not found.' });
    } catch (error) {
      const redact = makeRedactor(collectSecrets(env, {}));
      const status = error.statusCode || (error instanceof PreflightError ? 400 : 500);
      json(res, status, { error: redact(error.message || 'Request failed.') });
    }
  };

  server = http.createServer(handler);

  await new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('error', onError);
      reject(error);
    };

    server.once('error', onError);
    server.listen(port, HOST, () => {
      server.off('error', onError);
      resolve();
    });
  });

  const address = server.address();
  actualPort = typeof address === 'object' && address ? address.port : port;
  const url = `http://${HOST}:${actualPort}/?token=${sessionToken}`;

  if (open) {
    openUrlFn(url);
  }

  if (autoStartDaemon) {
    const state = readSchedule(cwd);

    if (state.exists && !state.invalid && !readDaemonStatus(cwd, now())?.running) {
      try {
        clearDaemonStop(cwd);
        ensureDaemon();
      } catch {
        // The UI still opens; the schedule endpoint reports daemon errors.
      }
    }
  }

  const close = () => new Promise((resolve) => {
    for (const job of jobs.values()) {
      job.controller.abort();
    }

    server.closeAllConnections?.();
    server.close(() => resolve());
  });

  return {
    server,
    url,
    port: actualPort,
    token: sessionToken,
    close
  };
}
