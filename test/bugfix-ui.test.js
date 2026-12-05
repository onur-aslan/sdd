import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseFixBugsArgs } from '../cli/bugfix/args.js';
import { CONFIG_RELATIVE_PATH } from '../cli/bugfix/config.js';
import { buildConfigFromForm, configToForm, startUiServer } from '../cli/bugfix/ui.js';

function tempDir(prefix = 'sdd-bugfix-ui-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function form(overrides = {}) {
  return {
    source: 'github',
    github: {
      repo: 'acme/app',
      baseUrl: 'https://github.com',
      tokenEnv: 'GITHUB_TOKEN'
    },
    gitlab: {
      project: 'group/project',
      baseUrl: 'https://gitlab.com',
      tokenEnv: 'GITLAB_TOKEN'
    },
    jira: {
      baseUrl: 'https://acme.atlassian.net',
      email: 'dev@example.com',
      auth: 'basic',
      apiVersion: '3',
      tokenEnv: 'JIRA_TOKEN',
      jql: 'project = APP AND type = Bug'
    },
    labels: 'bug, checkout',
    state: 'open',
    limit: '5',
    jql: '',
    base: 'origin/HEAD',
    agent: 'claude',
    output: 'text',
    maxTurns: '10',
    timeout: '30m',
    stash: false,
    push: false,
    failFast: false,
    ...overrides
  };
}

function fakeGit(cwd, inferred = null) {
  return {
    repositoryRoot: () => cwd,
    currentBranch: () => 'main',
    isDirty: () => false,
    resolveOriginHead: () => 'main',
    listRemoteBranches: () => ['origin/develop', 'origin/main'],
    ...(inferred ? { inferRepository: () => inferred } : {})
  };
}

async function fakeCliAuth({ source }) {
  return {
    supported: true,
    command: source === 'github' ? 'gh' : 'glab',
    host: source === 'github' ? 'github.com' : 'gitlab.com',
    label: source === 'github' ? 'GitHub CLI' : 'GitLab CLI',
    installed: true,
    authenticated: true,
    message: null
  };
}

async function request(server, pathname, { method = 'GET', body = null, token = server.token } = {}) {
  const headers = {};

  if (token) {
    headers['X-SDD-Token'] = token;
  }

  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(new URL(pathname, server.url), {
    method,
    headers,
    body: body === null ? undefined : JSON.stringify(body)
  });
  let payload = {};

  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  return { status: response.status, data: payload };
}

async function waitForJob(server, jobId) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { status, data } = await request(server, `/api/jobs/${jobId}`);

    assert.equal(status, 200);

    if (data.done) {
      return data;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error('Timed out waiting for the UI job.');
}

test('fix-bugs --ui parses port and no-open flags and documents the interface', () => {
  const options = parseFixBugsArgs(['--ui', '--port', '0', '--no-open']);

  assert.equal(options.ui, true);
  assert.equal(options.port, 0);
  assert.equal(options.noOpen, true);
  assert.throws(() => parseFixBugsArgs(['--port', 'abc']), /--port/);
  assert.throws(() => parseFixBugsArgs(['--port', '70000']), /--port/);
  assert.throws(() => parseFixBugsArgs(['--port', '-1']), /--port/);
});

test('buildConfigFromForm validates provider settings and never accepts secrets', () => {
  const cwd = tempDir();
  const config = buildConfigFromForm(form(), cwd);

  assert.equal(config.source, 'github');
  assert.equal(config.github.repo, 'acme/app');
  assert.deepEqual(config.labels, ['bug', 'checkout']);
  assert.equal(config.github.label, 'bug,checkout');
  assert.equal(config.agent, 'claude');
  assert.equal(config.noInteractive, true);
  assert.deepEqual(buildConfigFromForm(form({ issues: '7, 8' }), cwd).issues, ['7', '8']);
  assert.equal(config.configPath, path.resolve(cwd, CONFIG_RELATIVE_PATH));

  assert.throws(
    () => buildConfigFromForm(form({ github: { repo: 'acme/app', token: 'supersecret' } }), cwd),
    /not accepted by the UI/
  );
  assert.throws(() => buildConfigFromForm(form({ source: 'github', github: {} }), cwd), /repository is required/i);
  assert.throws(() => buildConfigFromForm(form({ agent: 'cursor' }), cwd), /Cursor is not supported/);
  assert.throws(() => buildConfigFromForm(form({ maxTurns: '0' }), cwd), /positive integer/);
  assert.throws(
    () => buildConfigFromForm(form({ source: 'jira', jira: { baseUrl: 'https://jira.example.com', auth: 'basic' } }), cwd),
    /account email/i
  );

  const jiraForm = form({
    source: 'jira',
    jira: {
      baseUrl: 'https://jira.example.com',
      email: 'dev@example.com',
      auth: 'basic',
      apiVersion: '2',
      tokenEnv: 'JIRA_TOKEN',
      jql: 'project = APP'
    }
  });
  const jira = buildConfigFromForm(jiraForm, cwd);
  assert.equal(jira.jira.apiVersion, '2');
  assert.equal(jira.jira.jql, 'project = APP');
  assert.equal(configToForm(jira).jira.baseUrl, 'https://jira.example.com');
});

test('UI form infers GitHub and GitLab targets from origin when omitted', () => {
  const githubCwd = tempDir();
  assert.equal(spawnSync('git', ['init'], { cwd: githubCwd, encoding: 'utf8' }).status, 0);
  assert.equal(
    spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/app.git'], { cwd: githubCwd, encoding: 'utf8' }).status,
    0
  );
  assert.equal(buildConfigFromForm({ source: 'github', github: {} }, githubCwd).github.repo, 'acme/app');

  const gitlabCwd = tempDir();
  assert.equal(spawnSync('git', ['init'], { cwd: gitlabCwd, encoding: 'utf8' }).status, 0);
  assert.equal(
    spawnSync('git', ['remote', 'add', 'origin', 'git@gitlab.com:group/sub/project.git'], { cwd: gitlabCwd, encoding: 'utf8' }).status,
    0
  );
  assert.equal(buildConfigFromForm({ source: 'gitlab', gitlab: {} }, gitlabCwd).gitlab.project, 'group/sub/project');
});

test('UI server serves the page, protects the API, and reports state without secrets', async () => {
  const cwd = tempDir();
  let opened = false;
  const server = await startUiServer({
    cwd,
    env: { GITHUB_TOKEN: 'secret-token' },
    port: 0,
    open: false,
    openUrlFn: () => {
      opened = true;
    },
    gitFactory: () => fakeGit(cwd, {
      remote: 'https://github.com/acme/app.git',
      host: 'github.com',
      source: 'github',
      target: 'acme/app',
      path: 'acme/app'
    }),
    cliAuthFn: fakeCliAuth,
    sourceFactory: () => ({ listIssues: async () => [], getIssue: async () => ({ comments: [] }) }),
    runFixBugsFn: async () => ({ exitCode: 0, output: '' }),
    detectAgentFn: () => ({ id: 'claude', detected: true, warning: null }),
    findInstalledAgentsFn: () => ['claude']
  });

  try {
    const page = await fetch(new URL('/', server.url));
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /SDD fix-bugs|fix-bugs/);
    assert.match(html, /Load issues/);
    assert.match(html, /Advanced settings/);
    assert.match(html, /issue-list/);
    assert.match(html, /id="labels-dropdown"/);
    assert.match(html, /id="labels" name="labels" type="hidden"/);
    assert.match(html, /<select id="state" name="state">/);
    assert.match(html, /<select id="limit" name="limit">/);
    assert.match(html, /id="push" name="push" type="checkbox" checked/);
    assert.match(html, /<select id="base" name="base">/);
    assert.match(html, /id="base-input" name="base-input"/);
    assert.match(html, /id="run-meta"/);
    assert.match(html, /id="run-warnings"/);
    assert.match(html, /id="jump-latest"/);
    assert.doesNotMatch(html, /<input id="(?:state|limit)"/);
    assert.doesNotMatch(html, /Test connection/);
    assert.equal(opened, false);

    const unauthorized = await fetch(new URL('/api/state', server.url));
    assert.equal(unauthorized.status, 401);

    const { status, data } = await request(server, '/api/state');
    assert.equal(status, 200);
    assert.equal(data.git.repo, cwd);
    assert.equal(data.git.branch, 'main');
    assert.deepEqual(data.git.branches, ['origin/develop', 'origin/main']);
    assert.equal(data.agents.detected.id, 'claude');
    assert.deepEqual(data.agents.installed, ['claude']);
    assert.equal(data.envPresence.GITHUB_TOKEN, true);
    assert.equal(data.cliAuth.github.authenticated, true);
    assert.equal(data.cliAuth.github.host, 'github.com');
    assert.equal(data.form.source, 'github');
    assert.equal(data.form.github.repo ?? '', '');
    assert.equal(data.inferred.source, 'github');
    assert.equal(data.inferred.target, 'acme/app');
    assert.equal(data.git.remote, 'https://github.com/acme/app.git');
    assert.doesNotMatch(JSON.stringify(data), /secret-token/);
  } finally {
    await server.close();
  }
});

test('UI saves sanitized settings and rejects pasted token values', async () => {
  const cwd = tempDir();
  const server = await startUiServer({
    cwd,
    env: {},
    port: 0,
    open: false,
    gitFactory: () => fakeGit(cwd),
    cliAuthFn: fakeCliAuth,
    sourceFactory: () => ({ listIssues: async () => [], getIssue: async () => ({ comments: [] }) }),
    runFixBugsFn: async () => ({ exitCode: 0, output: '' }),
    detectAgentFn: () => ({ id: 'claude', detected: false, warning: null }),
    findInstalledAgentsFn: () => []
  });

  try {
    const saved = await request(server, '/api/config', {
      method: 'POST',
      body: form()
    });

    assert.equal(saved.status, 200);
    assert.equal(saved.data.saved, true);
    assert.equal(saved.data.form.limit, 5);

    const configPath = path.join(cwd, CONFIG_RELATIVE_PATH);
    const disk = fs.readFileSync(configPath, 'utf8');

    assert.match(disk, /acme\/app/);
    assert.match(disk, /GITHUB_TOKEN/);
    assert.match(disk, /bug,checkout/);
    assert.match(disk, /"limit": 5/);
    assert.doesNotMatch(disk, /supersecret/);

    const rejected = await request(server, '/api/config', {
      method: 'POST',
      body: form({
        github: {
          repo: 'acme/app',
          baseUrl: 'https://github.com',
          tokenEnv: 'GITHUB_TOKEN',
          token: 'supersecret'
        }
      })
    });

    assert.equal(rejected.status, 400);
    assert.match(rejected.data.error, /not accepted by the UI/);
    assert.doesNotMatch(fs.readFileSync(configPath, 'utf8'), /supersecret/);
  } finally {
    await server.close();
  }
});

test('UI connection test lists issues and reads the first issue comments', async () => {
  const cwd = tempDir();
  const calls = [];
  const sourceFactory = ({ config, env }) => {
    const tokenEnv = config.github?.tokenEnv;

    if (!tokenEnv || !env[tokenEnv]) {
      throw new Error(`Missing credential in environment variable ${tokenEnv || 'token'}.`);
    }

    return {
      async listIssues(options) {
        calls.push({ kind: 'list', options });
        return [{
          id: '7',
          title: 'Checkout fails',
          body: 'body',
          labels: ['bug'],
          comments: [],
          url: 'https://github.com/acme/app/issues/7',
          source: 'github'
        }];
      },
      async getIssue(id) {
        calls.push({ kind: 'get', id });
        return { id, comments: [{ author: 'a', body: 'x', createdAt: null }, { author: 'b', body: 'y', createdAt: null }] };
      }
    };
  };
  const server = await startUiServer({
    cwd,
    env: { GITHUB_TOKEN: 'secret-token' },
    port: 0,
    open: false,
    gitFactory: () => fakeGit(cwd),
    cliAuthFn: fakeCliAuth,
    sourceFactory,
    runFixBugsFn: async () => ({ exitCode: 0, output: '' }),
    detectAgentFn: () => ({ id: 'claude', detected: false, warning: null }),
    findInstalledAgentsFn: () => ['claude']
  });

  try {
    const { status, data } = await request(server, '/api/test-connection', {
      method: 'POST',
      body: form()
    });

    assert.equal(status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.count, 1);
    assert.equal(data.issues[0].id, '7');
    assert.equal(data.first.comments, 2);
    assert.equal(calls[0].options.labels.length, 2);
    assert.equal(calls[0].options.limit, 5);
    assert.equal(calls[1].id, '7');
    assert.doesNotMatch(JSON.stringify(data), /secret-token/);

    const explicit = await request(server, '/api/test-connection', {
      method: 'POST',
      body: form({ issues: '7, 8' })
    });
    assert.equal(explicit.status, 200);
    assert.equal(explicit.data.count, 2);
    assert.deepEqual(explicit.data.issues.map((issue) => issue.id), ['7', '8']);

    const missing = await request(server, '/api/test-connection', {
      method: 'POST',
      body: form({ github: { repo: 'acme/app', tokenEnv: 'MISSING_TOKEN' } })
    });
    assert.equal(missing.status, 400);
    assert.match(missing.data.error, /Missing credential/);
  } finally {
    await server.close();
  }
});

test('UI loads provider filter options without exposing credentials', async () => {
  const cwd = tempDir();
  const configs = [];
  const server = await startUiServer({
    cwd,
    env: { GITHUB_TOKEN: 'secret-token' },
    port: 0,
    open: false,
    gitFactory: () => fakeGit(cwd),
    cliAuthFn: fakeCliAuth,
    sourceFactory: ({ config }) => {
      configs.push(config);
      return {
        async listFilterOptions() {
          return {
            labels: ['ui', 'bug', 'ui', ''],
            states: ['open', 'closed', 'all', 'open']
          };
        },
        listIssues: async () => [],
        getIssue: async () => ({ comments: [] })
      };
    },
    detectAgentFn: () => ({ id: 'claude', detected: false, warning: null }),
    findInstalledAgentsFn: () => ['claude']
  });

  try {
    const { status, data } = await request(server, '/api/filter-options', {
      method: 'POST',
      body: form()
    });

    assert.equal(status, 200);
    assert.equal(data.ok, true);
    assert.deepEqual(data.labels, ['ui', 'bug']);
    assert.deepEqual(data.states, ['open', 'closed', 'all']);
    assert.equal(configs[0].github.repo, 'acme/app');
    assert.equal(configs[0].labels.length, 2);
    assert.doesNotMatch(JSON.stringify(data), /secret-token/);
  } finally {
    await server.close();
  }
});

test('UI dry-run and run capture output and persist settings', async () => {
  const cwd = tempDir();
  const runCalls = [];
  const runFixBugsFn = async (options) => {
    runCalls.push(options);

    if (options.config.dryRun) {
      options.stdout.write('→ git fetch origin main\n');
      return { exitCode: 0, output: 'Dry run: preview' };
    }

    options.stdout.write('agent: claude\n');
    return { exitCode: 1, output: 'Summary: 1 blocked', warnings: ['#1: agent timed out after 2h.'] };
  };
  const server = await startUiServer({
    cwd,
    env: { GITHUB_TOKEN: 'secret-token' },
    port: 0,
    open: false,
    gitFactory: () => fakeGit(cwd),
    cliAuthFn: fakeCliAuth,
    sourceFactory: () => ({ listIssues: async () => [], getIssue: async () => ({ comments: [] }) }),
    runFixBugsFn,
    detectAgentFn: () => ({ id: 'claude', detected: false, warning: null }),
    findInstalledAgentsFn: () => ['claude']
  });

  try {
    const preview = await request(server, '/api/dry-run', {
      method: 'POST',
      body: form()
    });

    assert.equal(preview.status, 200);
    assert.equal(preview.data.exitCode, 0);
    assert.match(preview.data.output, /git fetch/);
    assert.match(preview.data.output, /Dry run: preview/);
    assert.equal(runCalls[0].config.dryRun, true);
    assert.equal(runCalls[0].isTTY, false);

    const started = await request(server, '/api/run', {
      method: 'POST',
      body: form()
    });

    assert.equal(started.status, 202);
    assert.match(started.data.jobId, /^[a-f0-9]+$/);

    const job = await waitForJob(server, started.data.jobId);
    assert.equal(job.exitCode, 1);
    assert.match(job.output, /agent: claude/);
    assert.deepEqual(job.warnings, ['#1: agent timed out after 2h.']);
    assert.match(job.output, /Summary: 1 blocked/);
    assert.equal(runCalls[1].config.dryRun, false);
    assert.equal(runCalls[1].signal instanceof AbortSignal, true);
    assert.ok(fs.existsSync(path.join(cwd, CONFIG_RELATIVE_PATH)));
  } finally {
    await server.close();
  }
});

test('UI schedules one-time and daily runs and cancels the daemon', async () => {
  const cwd = tempDir();
  const serverNow = new Date(Date.now() + 60 * 60 * 1_000);
  const spawned = [];
  const server = await startUiServer({
    cwd,
    port: 0,
    open: false,
    now: () => serverNow,
    autoStartDaemon: false,
    spawnDaemonFn: () => {
      spawned.push('spawn');
      return { pid: 1234 };
    },
    gitFactory: () => fakeGit(cwd),
    cliAuthFn: fakeCliAuth,
    sourceFactory: () => ({ listIssues: async () => [], getIssue: async () => ({ comments: [] }) }),
    detectAgentFn: () => ({ id: 'claude', detected: true, warning: null }),
    findInstalledAgentsFn: () => ['claude']
  });

  try {
    const page = await fetch(new URL('/', server.url));
    const html = await page.text();
    assert.match(html, /Schedule run/);
    assert.match(html, /Repeat daily/);
    assert.match(html, /Cancel schedule/);
    assert.match(html, /labeled <code>sdd-bug<\/code>/);

    const runAt = new Date(serverNow.getTime() + 60 * 60 * 1_000).toISOString();
    const oneTime = await request(server, '/api/schedule', {
      method: 'POST',
      body: form({ issues: '7, 8', runAt, repeat: 'once' })
    });
    assert.equal(oneTime.status, 200);
    assert.equal(oneTime.data.schedule.repeat, 'once');
    assert.equal(oneTime.data.schedule.config.issues, null);
    assert.deepEqual(oneTime.data.schedule.config.labels, ['sdd-bug']);
    assert.equal(oneTime.data.schedule.config.push, true);
    assert.equal(spawned.length, 1);

    const scheduleFile = path.join(cwd, '.sdd', 'bugfix-schedule.json');
    assert.equal(fs.existsSync(scheduleFile), true);
    assert.doesNotMatch(fs.readFileSync(scheduleFile, 'utf8'), /secret/i);

    const daily = await request(server, '/api/schedule', {
      method: 'POST',
      body: form({ issues: '7, 8', runAt, repeat: 'daily' })
    });
    assert.equal(daily.status, 200);
    assert.equal(daily.data.schedule.repeat, 'daily');
    assert.equal(daily.data.schedule.config.issues, null);
    assert.deepEqual(daily.data.schedule.config.labels, ['sdd-bug']);

    const state = await request(server, '/api/schedule');
    assert.equal(state.status, 200);
    assert.equal(state.data.schedule.repeat, 'daily');
    assert.equal(state.data.scheduleInvalid, false);

    const cancelled = await request(server, '/api/schedule', { method: 'DELETE' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.cancelled, true);
    assert.equal(fs.existsSync(scheduleFile), false);
    assert.equal(fs.existsSync(path.join(cwd, '.sdd', 'bugfix-daemon.stop')), true);
  } finally {
    await server.close();
  }
});

test('UI stop aborts the active run', async () => {
  const cwd = tempDir();
  const server = await startUiServer({
    cwd,
    env: { GITHUB_TOKEN: 'secret-token' },
    port: 0,
    open: false,
    gitFactory: () => fakeGit(cwd),
    cliAuthFn: fakeCliAuth,
    sourceFactory: () => ({ listIssues: async () => [], getIssue: async () => ({ comments: [] }) }),
    runFixBugsFn: async (options) => {
      options.stdout.write('waiting\n');
      await new Promise((resolve) => {
        if (options.signal.aborted) {
          resolve();
          return;
        }

        options.signal.addEventListener('abort', resolve, { once: true });
      });
      return { exitCode: 1, output: 'cancelled by test' };
    },
    detectAgentFn: () => ({ id: 'claude', detected: false, warning: null }),
    findInstalledAgentsFn: () => ['claude']
  });

  try {
    const started = await request(server, '/api/run', {
      method: 'POST',
      body: form()
    });
    assert.equal(started.status, 202);

    const stopped = await request(server, `/api/jobs/${started.data.jobId}/stop`, {
      method: 'POST',
      body: {}
    });
    assert.equal(stopped.status, 200);
    assert.equal(stopped.data.stopped, true);

    const job = await waitForJob(server, started.data.jobId);
    assert.equal(job.exitCode, 1);
    assert.match(job.output, /cancelled by test/);
  } finally {
    await server.close();
  }
});
