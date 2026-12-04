import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';

import { PreflightError } from './errors.js';
import { createGit } from './git.js';

export const CONFIG_RELATIVE_PATH = path.join('.sdd', 'bugfix.json');

export const DEFAULT_CONFIG = {
  source: null,
  agent: null,
  base: 'origin/HEAD',
  maxTurns: 10,
  timeout: '2h',
  output: 'text',
  github: {
    baseUrl: 'https://github.com',
    tokenEnv: 'GITHUB_TOKEN'
  },
  gitlab: {
    baseUrl: 'https://gitlab.com',
    tokenEnv: 'GITLAB_TOKEN'
  },
  jira: {
    baseUrl: null,
    email: null,
    auth: 'basic',
    apiVersion: '3',
    tokenEnv: 'JIRA_TOKEN'
  }
};

function pick(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') {
      return value;
    }
  }

  return null;
}

function splitLabels(value) {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => splitLabels(entry));
  }

  if (typeof value !== 'string') {
    return [];
  }

  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

export function readConfigFile(cwd = process.cwd()) {
  const configPath = path.resolve(cwd, CONFIG_RELATIVE_PATH);

  if (!fs.existsSync(configPath)) {
    return { config: {}, path: configPath, exists: false, invalid: false };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { config: {}, path: configPath, exists: true, invalid: true };
    }

    return { config: parsed, path: configPath, exists: true, invalid: false };
  } catch {
    return { config: {}, path: configPath, exists: true, invalid: true };
  }
}

// Only env variable names may reach the disk. Every other credential-shaped key is dropped,
// even if a hand-edited config file contains one.
export function sanitizeConfigForDisk(config) {
  const sanitized = {};

  for (const [key, value] of Object.entries(config)) {
    if (value === undefined || value === null) {
      continue;
    }

    if (key !== 'tokenEnv' && /token|password|secret|credential/i.test(key)) {
      continue;
    }

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeConfigForDisk(value);
      continue;
    }

    sanitized[key] = value;
  }

  return sanitized;
}

export function saveConfigFile(config, cwd = process.cwd()) {
  const configPath = path.resolve(cwd, CONFIG_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(sanitizeConfigForDisk(config), null, 2)}\n`, 'utf8');
  return configPath;
}

export function parseDuration(value, fallback = '2h') {
  const input = String(value ?? fallback).trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/.exec(input);

  if (!match) {
    throw new PreflightError(`Invalid duration: ${value}. Use a value like 30m, 90s, or 2h.`);
  }

  const amount = Number.parseFloat(match[1]);
  const unit = match[2] || 's';
  const multipliers = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  const milliseconds = Math.round(amount * multipliers[unit]);

  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    throw new PreflightError(`Invalid duration: ${value}.`);
  }

  return milliseconds;
}

function envValue(env, name) {
  return env[name] === undefined ? null : env[name];
}

async function ask(rl, question, fallback) {
  const suffix = fallback === null || fallback === undefined || fallback === ''
    ? ''
    : ` [${fallback}]`;
  const answer = (await rl.question(`${question}${suffix}: `)).trim();

  return answer || fallback || '';
}

async function runWizard({ cwd, env, file, options, input, output, inferred = null }) {
  const rl = readline.createInterface({ input, output });

  try {
    output.write('\nSDD bug-fix setup\n');

    const inferredSource = inferred?.source && ['github', 'gitlab'].includes(inferred.source)
      ? inferred.source
      : null;
    const defaultSource = pick(options.source, env.SDD_BUGFIX_SOURCE, file.source, inferredSource, 'github');
    const sourceAnswer = await ask(rl, 'Source (github|jira|gitlab)', defaultSource);
    const source = String(sourceAnswer).toLowerCase();

    if (!['github', 'jira', 'gitlab'].includes(source)) {
      throw new PreflightError(`Unknown source: ${sourceAnswer}`);
    }

    const inferredTarget = inferred?.target && (!inferred.source || inferred.source === source)
      ? inferred.target
      : null;
    const base = await ask(rl, 'Base branch', pick(options.base, env.SDD_BUGFIX_BASE, file.base, 'origin/HEAD'));
    const wizard = {
      source,
      base,
      github: { ...DEFAULT_CONFIG.github, ...(file.github || {}) },
      gitlab: { ...DEFAULT_CONFIG.gitlab, ...(file.gitlab || {}) },
      jira: { ...DEFAULT_CONFIG.jira, ...(file.jira || {}) }
    };

    if (source === 'github') {
      wizard.github.baseUrl = await ask(rl, 'GitHub base URL', pick(env.SDD_BUGFIX_GITHUB_BASE_URL, wizard.github.baseUrl));
      wizard.github.repo = await ask(rl, 'GitHub repository (owner/repo)', pick(options.repo, env.SDD_BUGFIX_REPO, wizard.github.repo, inferredTarget));
      wizard.github.label = await ask(rl, 'Issue label filter (optional)', pick(options.labels.join(','), wizard.github.label, 'bug'));
      wizard.github.state = await ask(rl, 'Issue state (optional)', pick(options.state, wizard.github.state, 'open'));
      wizard.github.tokenEnv = await ask(rl, 'GitHub token environment variable', wizard.github.tokenEnv || 'GITHUB_TOKEN');
    } else if (source === 'gitlab') {
      wizard.gitlab.baseUrl = await ask(rl, 'GitLab base URL', pick(env.SDD_BUGFIX_GITLAB_BASE_URL, wizard.gitlab.baseUrl));
      wizard.gitlab.project = await ask(rl, 'GitLab project (group/project or id)', pick(options.project, env.SDD_BUGFIX_PROJECT, wizard.gitlab.project, inferredTarget));
      wizard.gitlab.label = await ask(rl, 'Issue label filter (optional)', pick(options.labels.join(','), wizard.gitlab.label, 'bug'));
      wizard.gitlab.state = await ask(rl, 'Issue state (optional)', pick(options.state, wizard.gitlab.state, 'opened'));
      wizard.gitlab.tokenEnv = await ask(rl, 'GitLab token environment variable', wizard.gitlab.tokenEnv || 'GITLAB_TOKEN');
    } else {
      wizard.jira.baseUrl = await ask(rl, 'Jira base URL', pick(env.SDD_BUGFIX_JIRA_BASE_URL, wizard.jira.baseUrl, 'https://your-domain.atlassian.net'));
      wizard.jira.email = await ask(rl, 'Jira account email', pick(env.JIRA_EMAIL, wizard.jira.email));
      wizard.jira.auth = await ask(rl, 'Jira auth (basic|bearer)', pick(env.SDD_BUGFIX_JIRA_AUTH, wizard.jira.auth, 'basic'));
      wizard.jira.apiVersion = await ask(rl, 'Jira API version (2|3)', pick(env.SDD_BUGFIX_JIRA_API_VERSION, wizard.jira.apiVersion, '3'));
      wizard.jira.jql = await ask(rl, 'Jira JQL', pick(options.jql, env.SDD_BUGFIX_JQL, wizard.jira.jql));
      wizard.jira.tokenEnv = await ask(rl, 'Jira token environment variable', wizard.jira.tokenEnv || 'JIRA_TOKEN');
    }

    wizard.maxTurns = Number.parseInt(await ask(rl, 'Max turns per issue', pick(options.maxTurns, env.SDD_BUGFIX_MAX_TURNS, file.maxTurns, 10)), 10);
    wizard.timeout = await ask(rl, 'Per-issue timeout', pick(options.timeout, env.SDD_BUGFIX_TIMEOUT, file.timeout, '2h'));
    wizard.agent = pick(options.agent, env.SDD_BUGFIX_AGENT, file.agent);

    return wizard;
  } finally {
    rl.close();
  }
}

export async function resolveBugfixConfig({
  options = {},
  env = process.env,
  cwd = process.cwd(),
  interactive = false,
  input = process.stdin,
  output = process.stdout
} = {}) {
  const fileState = readConfigFile(cwd);
  const file = fileState.config;
  const fileGithub = file.github || {};
  const fileGitlab = file.gitlab || {};
  const fileJira = file.jira || {};
  const optionLabels = Array.isArray(options.labels) ? options.labels : [];
  let inferred = null;

  try {
    inferred = createGit({ cwd }).inferRepository();
  } catch {
    inferred = null;
  }

  const needsWizard = interactive
    && !options.noInteractive
    && !options.source
    && !env.SDD_BUGFIX_SOURCE
    && !file.source;

  const wizard = needsWizard
    ? await runWizard({ cwd, env, file, options, input, output, inferred })
    : null;

  if (wizard && !options.noSave) {
    saveConfigFile(wizard, cwd);
  }

  const source = pick(options.source, env.SDD_BUGFIX_SOURCE, file.source, wizard?.source, inferred?.source);

  if (!source) {
    throw new PreflightError('No bug source configured. Run "sdd fix-bugs" interactively, pass --source <github|jira|gitlab>, or set SDD_BUGFIX_SOURCE.');
  }

  if (!['github', 'jira', 'gitlab'].includes(source)) {
    throw new PreflightError(`Unknown source: ${source}`);
  }

  const labels = optionLabels.length > 0
    ? optionLabels
    : splitLabels(pick(env.SDD_BUGFIX_LABEL, file.label, file.labels, fileGithub.label, fileGitlab.label));
  const configuredGithubRepo = pick(options.repo, env.SDD_BUGFIX_REPO, fileGithub.repo, file.repo, wizard?.github?.repo);
  const configuredGitlabProject = pick(options.project, env.SDD_BUGFIX_PROJECT, fileGitlab.project, file.project, wizard?.gitlab?.project);
  const inferredTarget = inferred?.target && (!inferred.source || inferred.source === source)
    ? inferred.target
    : null;
  const githubRepo = configuredGithubRepo || (source === 'github' ? inferredTarget : null);
  const gitlabProject = configuredGitlabProject || (source === 'gitlab' ? inferredTarget : null);

  const config = {
    source,
    cwd,
    agent: pick(options.agent, env.SDD_BUGFIX_AGENT, file.agent, wizard?.agent),
    base: pick(options.base, env.SDD_BUGFIX_BASE, file.base, wizard?.base, DEFAULT_CONFIG.base),
    maxTurns: Number.parseInt(pick(options.maxTurns, env.SDD_BUGFIX_MAX_TURNS, file.maxTurns, wizard?.maxTurns, DEFAULT_CONFIG.maxTurns), 10),
    timeout: pick(options.timeout, env.SDD_BUGFIX_TIMEOUT, file.timeout, wizard?.timeout, DEFAULT_CONFIG.timeout),
    output: pick(options.output, env.SDD_BUGFIX_OUTPUT, file.output, DEFAULT_CONFIG.output),
    labels,
    state: pick(options.state, env.SDD_BUGFIX_STATE, file.state, fileGithub.state, fileGitlab.state),
    jql: pick(options.jql, env.SDD_BUGFIX_JQL, fileJira.jql, file.jql),
    issues: options.issues || null,
    limit: options.limit || null,
    branch: options.branch || null,
    resume: options.resume || null,
    push: Boolean(options.push),
    failFast: Boolean(options.failFast),
    dryRun: Boolean(options.dryRun),
    stash: Boolean(options.stash),
    noInteractive: Boolean(options.noInteractive),
    noSave: Boolean(options.noSave),
    github: {
      baseUrl: pick(options.githubBaseUrl, env.SDD_BUGFIX_GITHUB_BASE_URL, fileGithub.baseUrl, wizard?.github?.baseUrl, DEFAULT_CONFIG.github.baseUrl),
      repo: githubRepo,
      tokenEnv: pick(env.SDD_BUGFIX_GITHUB_TOKEN_ENV, fileGithub.tokenEnv, wizard?.github?.tokenEnv, DEFAULT_CONFIG.github.tokenEnv),
      label: pick(optionLabels.length ? options.labels.join(',') : null, env.SDD_BUGFIX_LABEL, fileGithub.label, wizard?.github?.label),
      state: pick(options.state, env.SDD_BUGFIX_STATE, fileGithub.state, wizard?.github?.state)
    },
    gitlab: {
      baseUrl: pick(env.SDD_BUGFIX_GITLAB_BASE_URL, fileGitlab.baseUrl, wizard?.gitlab?.baseUrl, DEFAULT_CONFIG.gitlab.baseUrl),
      project: gitlabProject,
      tokenEnv: pick(env.SDD_BUGFIX_GITLAB_TOKEN_ENV, fileGitlab.tokenEnv, wizard?.gitlab?.tokenEnv, DEFAULT_CONFIG.gitlab.tokenEnv),
      label: pick(optionLabels.length ? options.labels.join(',') : null, env.SDD_BUGFIX_LABEL, fileGitlab.label, wizard?.gitlab?.label),
      state: pick(options.state, env.SDD_BUGFIX_STATE, fileGitlab.state, wizard?.gitlab?.state)
    },
    jira: {
      baseUrl: pick(env.SDD_BUGFIX_JIRA_BASE_URL, fileJira.baseUrl, wizard?.jira?.baseUrl),
      email: pick(env.SDD_BUGFIX_JIRA_EMAIL, env.JIRA_EMAIL, fileJira.email, wizard?.jira?.email),
      auth: pick(env.SDD_BUGFIX_JIRA_AUTH, fileJira.auth, wizard?.jira?.auth, DEFAULT_CONFIG.jira.auth),
      apiVersion: String(pick(env.SDD_BUGFIX_JIRA_API_VERSION, fileJira.apiVersion, wizard?.jira?.apiVersion, DEFAULT_CONFIG.jira.apiVersion)),
      tokenEnv: pick(env.SDD_BUGFIX_JIRA_TOKEN_ENV, fileJira.tokenEnv, wizard?.jira?.tokenEnv, DEFAULT_CONFIG.jira.tokenEnv),
      jql: pick(options.jql, env.SDD_BUGFIX_JQL, fileJira.jql, file.jql, wizard?.jira?.jql)
    },
    configPath: fileState.path,
    configInvalid: fileState.invalid
  };

  if (!Number.isInteger(config.maxTurns) || config.maxTurns <= 0) {
    throw new PreflightError('maxTurns must be a positive integer.');
  }

  if (config.jira.auth !== 'basic' && config.jira.auth !== 'bearer') {
    throw new PreflightError('Jira auth must be "basic" or "bearer".');
  }

  if (!['2', '3'].includes(String(config.jira.apiVersion))) {
    throw new PreflightError('Jira apiVersion must be "2" or "3".');
  }

  if (config.output !== 'text' && config.output !== 'json') {
    throw new PreflightError('output must be "text" or "json".');
  }

  return config;
}

export function configForPersistence(config) {
  return sanitizeConfigForDisk({
    source: config.source,
    agent: config.agent,
    base: config.base,
    maxTurns: config.maxTurns,
    timeout: config.timeout,
    output: config.output,
    limit: config.limit,
    github: config.github,
    gitlab: config.gitlab,
    jira: config.jira
  });
}
