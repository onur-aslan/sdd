import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';

import { run } from '../cli/index.js';
import { parseDuration, parseFixBugsArgs } from '../cli/bugfix/args.js';
import {
  CONFIG_RELATIVE_PATH,
  readConfigFile,
  resolveBugfixConfig,
  sanitizeConfigForDisk,
  saveConfigFile
} from '../cli/bugfix/config.js';
import { HttpError, parseRetryAfter, requestJson } from '../cli/bugfix/http.js';
import {
  createGithubSource,
  githubApiBase,
  normalizeGithubIssue
} from '../cli/bugfix/sources/github.js';
import {
  createGitlabSource,
  normalizeGitlabIssue
} from '../cli/bugfix/sources/gitlab.js';
import {
  adfToText,
  createJiraSource,
  normalizeJiraIssue
} from '../cli/bugfix/sources/jira.js';
import {
  createBlockedResult,
  extractJsonObject,
  findJsonObjects,
  normalizeBugFixResult,
  parseAgentOutput,
  validateBugFixResult
} from '../cli/bugfix/result.js';
import {
  buildAgentCommand,
  describeAgentInvocation,
  detectAgent,
  findInstalledAgents,
  findNativeExecutable,
  runAgentProcess,
  selectAgent
} from '../cli/bugfix/agents.js';
import { createGit, nextBranchName, parseRemoteUrl, resolveBranchName, uniqueName } from '../cli/bugfix/git.js';
import { buildIssuePrompt, buildPromptPreview, MAX_PROMPT_CHARS } from '../cli/bugfix/prompt.js';
import { runFixBugs, formatRunStamp } from '../cli/bugfix/runner.js';

function tempDir(prefix = 'sdd-bugfix-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createStream() {
  let text = '';

  return {
    write(chunk) {
      text += String(chunk);
    },
    text() {
      return text;
    }
  };
}

function response(status, body, headers = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);

  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headers[String(name).toLowerCase()] ?? headers[name] ?? null;
      }
    },
    async text() {
      return text;
    }
  };
}

function githubIssue(overrides = {}) {
  return {
    number: 142,
    title: 'Checkout total is wrong',
    body: 'The total ignores the discount.',
    labels: [{ name: 'bug' }, { name: 'checkout' }],
    html_url: 'https://github.com/acme/app/issues/142',
    ...overrides
  };
}

function fixedResult(overrides = {}) {
  return {
    skill: 'bug-fix',
    status: 'fixed',
    max_turns: 10,
    bug: {
      description: 'Checkout total is wrong',
      root_cause: 'The discount is applied too early.'
    },
    reproduction: {
      reproduced: true,
      attempts: 1,
      evidence: ['Failing test: checkout applies a discount']
    },
    fix: {
      attempted: true,
      attempts: 1,
      summary: 'Recompute the total after applying the discount.',
      files_changed: ['src/checkout.js']
    },
    verification: {
      verified: true,
      checks: [{ tool: 'node --test', target: 'checkout.test.js', passed: true, details: '1 passed' }]
    },
    commit: {
      created: true,
      hash: 'abc1234',
      branch: 'sdd/bugfix-20261128-1430',
      message: 'fix: recompute checkout total',
      files: ['src/checkout.js']
    },
    unresolved_issues: [],
    limitations: [],
    ...overrides
  };
}

function promptFromArgs(args) {
  return Array.isArray(args) ? (args[1] || '') : '';
}

function issueIdFromPrompt(prompt) {
  const match = String(prompt).match(/(?:# Issue |issue #)([^:\n]+):/);

  return match ? match[1].trim() : null;
}

function issue(id, overrides = {}) {
  return {
    id: String(id),
    title: `Issue ${id}`,
    body: 'Body',
    labels: ['bug'],
    comments: [],
    url: `https://example.com/${id}`,
    source: 'github',
    ...overrides
  };
}

function fakeGit({ dirty = false, existingBranches = [] } = {}) {
  const calls = [];

  return {
    calls,
    repositoryRoot: () => '/repo',
    fetch: (branch) => calls.push(['fetch', branch]),
    resolveOriginHead: () => 'main',
    verifyRef: () => true,
    listLocalBranches: () => [...existingBranches],
    branchExists: (branch) => existingBranches.includes(branch),
    isDirty: () => dirty,
    stash: () => {
      calls.push(['stash']);
      return true;
    },
    stashPop: () => {
      calls.push(['pop']);
      return true;
    },
    createBranch: (branch, start) => calls.push(['create', branch, start]),
    switchBranch: (branch) => calls.push(['switch', branch]),
    push: (branch) => calls.push(['push', branch])
  };
}

async function runWithFakes({
  args,
  cwd,
  git = fakeGit(),
  source,
  agent = async () => ({ stdout: JSON.stringify(fixedResult()), stderr: '', code: 0, timedOut: false }),
  env = { GITHUB_TOKEN: 'secret-token' },
  isTTY = false,
  detectAgent = () => ({ id: 'claude', detected: false, warning: null })
}) {
  git.repositoryRoot = () => cwd;
  const stdout = createStream();
  const stderr = createStream();
  const result = await runFixBugs({
    argv: args,
    cwd,
    env,
    isTTY,
    stdout,
    stderr,
    now: () => new Date(2026, 10, 28, 14, 30),
    gitFactory: () => git,
    sourceFactory: () => source,
    detectAgentFn: detectAgent,
    runAgentFn: agent,
    platform: 'linux'
  });

  return { result, stdout: stdout.text(), stderr: stderr.text(), git };
}

const runArgs = (extra = []) => [
  '--source', 'github',
  '--repo', 'acme/app',
  '--agent', 'claude',
  '--no-interactive',
  ...extra
];

test('help lists fix-bugs and the subcommand has its own help', async () => {
  const globalHelp = await run(['--help']);
  assert.match(globalHelp, /fix-bugs/);
  assert.match(globalHelp, /--output <text\|json>/);

  const fixHelp = await run(['fix-bugs', '--help']);
  assert.match(fixHelp, /sdd fix-bugs \[options\]/);
  assert.match(fixHelp, /--source <github\|gitlab\|jira>/);
  assert.match(fixHelp, /--issues <ids>/);
});

test('arguments support equals, repeats, #ids, booleans, and durations', () => {
  const options = parseFixBugsArgs([
    '--source=github',
    '--label', 'bug',
    '--label=ui,checkout',
    '--issues', '#142,139',
    '--limit=1',
    '--max-turns', '5',
    '--timeout', '90s',
    '--push',
    '--no-interactive',
    '--output=json'
  ]);

  assert.equal(options.source, 'github');
  assert.deepEqual(options.labels, ['bug', 'ui', 'checkout']);
  assert.deepEqual(options.label, ['bug', 'ui', 'checkout']);
  assert.deepEqual(options.issues, ['142', '139']);
  assert.equal(options.limit, 1);
  assert.equal(options.maxTurns, 5);
  assert.equal(options.timeoutMs, 90_000);
  assert.equal(options.push, true);
  assert.equal(options.interactive, false);
  assert.equal(options.output, 'json');

  assert.equal(parseDuration('30m'), 1_800_000);
  assert.equal(parseDuration('2h'), 7_200_000);
  assert.equal(parseDuration('30'), 30_000);
  assert.equal(parseFixBugsArgs(['--push=false']).push, false);
  assert.throws(() => parseFixBugsArgs(['--repo']), /Missing value/);
  assert.throws(() => parseFixBugsArgs(['--nope']), /Unknown option/);
  assert.throws(() => parseFixBugsArgs(['--issues', ' , ']), /at least one issue id/);
});

test('config saves only token environment names and never token values', () => {
  const cwd = tempDir();
  const config = {
    source: 'github',
    github: { repo: 'acme/app', tokenEnv: 'GITHUB_TOKEN', token: 'supersecret' },
    jira: { tokenEnv: 'JIRA_TOKEN', password: 'supersecret', auth: 'basic' }
  };

  const filePath = saveConfigFile(config, cwd);
  const text = fs.readFileSync(filePath, 'utf8');

  assert.ok(text.includes('GITHUB_TOKEN'));
  assert.ok(!text.includes('supersecret'));
  assert.equal(JSON.parse(text).github.token, undefined);
  assert.equal(JSON.parse(text).jira.password, undefined);
  assert.ok(text.includes('JIRA_TOKEN'));

  const sanitized = sanitizeConfigForDisk({ apiToken: 'x', tokenEnv: 'GITHUB_TOKEN' });
  assert.deepEqual(sanitized, { tokenEnv: 'GITHUB_TOKEN' });
});

test('configuration priority is CLI > environment > file', async () => {
  const cwd = tempDir();
  const filePath = path.join(cwd, CONFIG_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify({
    source: 'github',
    base: 'file-base',
    github: { repo: 'file/repo', tokenEnv: 'GITHUB_TOKEN' }
  }), 'utf8');

  const fromFile = await resolveBugfixConfig({
    options: parseFixBugsArgs(['--source', 'github']),
    env: {},
    cwd
  });
  assert.equal(fromFile.github.repo, 'file/repo');
  assert.equal(fromFile.base, 'file-base');
  assert.equal(fromFile.timeout, '2h');
  assert.equal(parseDuration(fromFile.timeout), 7_200_000);

  const fromEnv = await resolveBugfixConfig({
    options: parseFixBugsArgs(['--source', 'github']),
    env: { SDD_BUGFIX_REPO: 'env/repo', SDD_BUGFIX_BASE: 'env-base', SDD_BUGFIX_OUTPUT: 'json' },
    cwd
  });
  assert.equal(fromEnv.github.repo, 'env/repo');
  assert.equal(fromEnv.base, 'env-base');
  assert.equal(fromEnv.output, 'json');

  const fromCli = await resolveBugfixConfig({
    options: parseFixBugsArgs(['--source', 'github', '--repo', 'cli/repo', '--base', 'cli-base']),
    env: { SDD_BUGFIX_REPO: 'env/repo', SDD_BUGFIX_BASE: 'env-base' },
    cwd
  });
  assert.equal(fromCli.github.repo, 'cli/repo');
  assert.equal(fromCli.base, 'cli-base');
});

test('non-interactive resolution fails cleanly instead of hanging', async () => {
  const cwd = tempDir();

  await assert.rejects(
    () => resolveBugfixConfig({
      options: parseFixBugsArgs(['--no-interactive']),
      env: {},
      cwd,
      interactive: false
    }),
    /No bug source configured/
  );

  const { result } = await runWithFakes({
    args: ['--no-interactive'],
    cwd,
    env: {},
    source: { getIssue: async () => issue(1) }
  });

  assert.equal(result.exitCode, 2);
  assert.match(result.output, /No bug source configured/);
});

test('HTTP retry honors Retry-After and caps 5xx attempts', async () => {
  const sleeps = [];
  let attempts = 0;
  const fetchImpl = async () => {
    attempts += 1;

    return attempts === 1
      ? response(429, { message: 'slow down' }, { 'retry-after': '2' })
      : response(200, { ok: true });
  };

  const data = await requestJson('https://api.example.com/x', {
    fetchImpl,
    sleep: async (ms) => sleeps.push(ms)
  });

  assert.deepEqual(data, { ok: true });
  assert.equal(attempts, 2);
  assert.deepEqual(sleeps, [2000]);

  const dateWait = parseRetryAfter(new Date(Date.now() + 5000).toUTCString(), Date.now());
  assert.ok(dateWait > 4000 && dateWait <= 5000);

  let serverAttempts = 0;
  await assert.rejects(
    () => requestJson('https://api.example.com/y', {
      fetchImpl: async () => {
        serverAttempts += 1;
        return response(500, { message: 'boom' });
      },
      sleep: async () => {}
    }),
    (error) => error instanceof HttpError && error.status === 500
  );
  assert.equal(serverAttempts, 2);

  let authAttempts = 0;
  await assert.rejects(
    () => requestJson('https://api.example.com/z', {
      fetchImpl: async () => {
        authAttempts += 1;
        return response(401, { message: 'no' });
      },
      sleep: async () => {}
    }),
    (error) => error instanceof HttpError && error.status === 401
  );
  assert.equal(authAttempts, 1);
});

test('GitHub source normalizes issues, skips pull requests, and reads comments', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers });

    if (url.includes('/issues?')) {
      return response(200, [
        githubIssue(),
        githubIssue({ number: 143, pull_request: { url: 'https://api.github.com/pulls/143' } })
      ]);
    }

    if (url.endsWith('/issues/142')) {
      return response(200, githubIssue());
    }

    if (url.includes('/issues/142/comments')) {
      return response(200, [{
        user: { login: 'alice' },
        body: 'I can reproduce this.',
        created_at: '2026-01-01T10:00:00Z'
      }]);
    }

    return response(404, { message: 'not found' });
  };

  const source = createGithubSource({
    config: { repo: 'acme/app', baseUrl: 'https://github.com' },
    token: 'secret-token',
    fetchImpl,
    sleep: async () => {}
  });

  const issues = await source.listIssues({ labels: ['bug', 'checkout'] });
  assert.equal(issues.length, 1);
  assert.deepEqual(issues[0], {
    id: '142',
    title: 'Checkout total is wrong',
    body: 'The total ignores the discount.',
    labels: ['bug', 'checkout'],
    comments: [],
    url: 'https://github.com/acme/app/issues/142',
    source: 'github'
  });
  assert.equal(calls[0].headers.Authorization, 'Bearer secret-token');
  assert.match(calls[0].url, /labels=bug%2Ccheckout/);
  assert.match(calls[0].url, /state=open/);

  const full = await source.getIssue('142');
  assert.deepEqual(full.comments, [{
    author: 'alice',
    body: 'I can reproduce this.',
    createdAt: '2026-01-01T10:00:00Z'
  }]);

  assert.equal(githubApiBase('https://github.com'), 'https://api.github.com');
  assert.equal(githubApiBase('https://github.example.com'), 'https://github.example.com/api/v3');
  assert.equal(normalizeGithubIssue(githubIssue()).source, 'github');
});

test('GitLab source encodes the project and filters system notes', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers });

    if (url.includes('/issues?')) {
      return response(200, [{
        iid: 7,
        title: 'CSV export is broken',
        description: 'The CSV has no header.',
        labels: ['bug'],
        web_url: 'https://gitlab.example.com/group/project/-/issues/7'
      }]);
    }

    if (url.endsWith('/issues/7')) {
      return response(200, {
        iid: 7,
        title: 'CSV export is broken',
        description: 'The CSV has no header.',
        labels: ['bug'],
        web_url: 'https://gitlab.example.com/group/project/-/issues/7'
      });
    }

    if (url.includes('/notes')) {
      return response(200, [
        { system: true, body: 'changed the description', author: { name: 'System' } },
        { system: false, body: 'Reproduced.', author: { name: 'Alice' }, created_at: '2026-01-01T10:00:00Z' }
      ]);
    }

    return response(404, {});
  };

  const source = createGitlabSource({
    config: { project: 'group/project', baseUrl: 'https://gitlab.example.com' },
    token: 'gl-secret',
    fetchImpl,
    sleep: async () => {}
  });

  const issues = await source.listIssues();
  assert.equal(issues[0].id, '7');
  assert.equal(issues[0].source, 'gitlab');
  assert.match(calls[0].url, /\/api\/v4\/projects\/group%2Fproject\/issues/);
  assert.equal(calls[0].headers['PRIVATE-TOKEN'], 'gl-secret');

  await source.listIssues({ labels: ['sdd-bug'], state: 'opened' });
  const scheduledUrl = new URL(calls[1].url);
  assert.equal(scheduledUrl.searchParams.get('labels'), 'sdd-bug');
  assert.equal(scheduledUrl.searchParams.get('state'), 'opened');

  await source.listIssues({ state: 'all' });
  assert.equal(new URL(calls[2].url).searchParams.get('state'), null);

  const full = await source.getIssue('7');
  assert.deepEqual(full.comments, [{ author: 'Alice', body: 'Reproduced.', createdAt: '2026-01-01T10:00:00Z' }]);
  assert.equal(normalizeGitlabIssue({ iid: 1, title: 't', description: 'b' }).labels.length, 0);
});

test('Jira source converts ADF and supports basic/bearer auth with api v2/v3', async () => {
  const adf = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'The total is ' }, { type: 'text', text: 'wrong.' }] },
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Step one' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Step two' }] }] }
        ]
      }
    ]
  };

  assert.match(adfToText(adf), /The total is wrong\./);
  assert.match(adfToText(adf), /- Step one/);
  assert.equal(adfToText('plain text'), 'plain text');

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers });

    if (url.includes('/search?')) {
      return response(200, {
        issues: [{
          key: 'APP-12',
          fields: {
            summary: 'Checkout fails',
            description: adf,
            labels: ['bug'],
            comment: { comments: [{ author: { displayName: 'Deniz' }, body: adf, created: '2026-01-01T10:00:00Z' }] }
          }
        }]
      });
    }

    return response(200, {
      key: 'APP-12',
      fields: { summary: 'Checkout fails', description: adf, labels: ['bug'] }
    });
  };

  const source = createJiraSource({
    config: {
      baseUrl: 'https://jira.example.com',
      email: 'dev@example.com',
      auth: 'basic',
      apiVersion: '2',
      jql: 'project = APP AND type = Bug'
    },
    token: 'jira-secret',
    fetchImpl,
    sleep: async () => {}
  });

  const issues = await source.listIssues();
  assert.equal(issues[0].id, 'APP-12');
  assert.equal(issues[0].url, 'https://jira.example.com/browse/APP-12');
  assert.match(issues[0].body, /- Step one/);
  assert.equal(issues[0].comments[0].author, 'Deniz');
  assert.equal(calls[0].headers.Authorization, `Basic ${Buffer.from('dev@example.com:jira-secret').toString('base64')}`);
  assert.match(calls[0].url, /\/rest\/api\/2\/search/);

  const bearer = createJiraSource({
    config: { baseUrl: 'https://jira.example.com', auth: 'bearer', apiVersion: '3', jql: 'project = APP' },
    token: 'pat-secret',
    fetchImpl: async (url, init) => {
      assert.match(url, /\/rest\/api\/3\/search/);
      assert.equal(init.headers.Authorization, 'Bearer pat-secret');
      return response(200, { values: [] });
    }
  });

  assert.deepEqual(await bearer.listIssues(), []);
  assert.equal(normalizeJiraIssue({ key: 'X-1', fields: { summary: 's', description: 'd' } }, { baseUrl: 'https://j' }).source, 'jira');
});

test('Jira combines required labels with an existing JQL', async () => {
  const calls = [];
  const source = createJiraSource({
    config: {
      baseUrl: 'https://jira.example.com',
      auth: 'bearer',
      apiVersion: '3',
      jql: 'project = APP ORDER BY created DESC'
    },
    token: 'pat-secret',
    fetchImpl: async (url) => {
      calls.push(url);
      return response(200, { issues: [] });
    }
  });

  await source.listIssues({ labels: ['sdd-bug'], state: 'open' });

  const jql = new URL(calls[0]).searchParams.get('jql');
  assert.equal(
    jql,
    'project = APP AND labels = "sdd-bug" AND status = "open" ORDER BY created DESC'
  );
});

test('provider issue lists page through every result instead of truncating', async () => {
  const githubCalls = [];
  const githubPage = (count, start, extra = {}) => Array.from({ length: count }, (_, index) => ({
    number: start + index,
    title: `Issue ${start + index}`,
    body: 'body',
    labels: [],
    html_url: `https://github.com/acme/app/issues/${start + index}`,
    ...extra
  }));
  const github = createGithubSource({
    config: { repo: 'acme/app', baseUrl: 'https://github.com' },
    token: 't',
    fetchImpl: async (url) => {
      githubCalls.push(url);
      const page = new URL(url).searchParams.get('page');

      if (page === '1') {
        return response(200, [...githubPage(99, 1), ...githubPage(1, 100, { pull_request: { url: 'pr' } })]);
      }

      return response(200, githubPage(2, 101));
    }
  });

  assert.equal((await github.listIssues()).length, 101);
  assert.equal(githubCalls.length, 2);
  assert.equal(new URL(githubCalls[0]).searchParams.get('page'), '1');
  assert.equal(new URL(githubCalls[1]).searchParams.get('page'), '2');
  assert.equal((await github.listIssues({ limit: 1 })).length, 1);

  const gitlabCalls = [];
  const gitlab = createGitlabSource({
    config: { project: 'group/project', baseUrl: 'https://gitlab.com' },
    token: 't',
    fetchImpl: async (url) => {
      gitlabCalls.push(url);
      const page = new URL(url).searchParams.get('page');
      const start = page === '1' ? 1 : 101;
      const count = page === '1' ? 100 : 1;

      return response(200, Array.from({ length: count }, (_, index) => ({
        iid: start + index,
        title: `Issue ${start + index}`,
        description: 'body',
        labels: []
      })));
    }
  });

  assert.equal((await gitlab.listIssues()).length, 101);
  assert.equal(new URL(gitlabCalls[1]).searchParams.get('page'), '2');

  const jiraCalls = [];
  const jira = createJiraSource({
    config: {
      baseUrl: 'https://jira.example.com',
      auth: 'bearer',
      apiVersion: '3',
      jql: 'project = APP'
    },
    token: 't',
    fetchImpl: async (url) => {
      jiraCalls.push(url);
      const startAt = Number(new URL(url).searchParams.get('startAt') || 0);
      const count = startAt === 0 ? 100 : 1;

      return response(200, {
        startAt,
        maxResults: 100,
        total: 101,
        issues: Array.from({ length: count }, (_, index) => ({
          key: `APP-${startAt + index + 1}`,
          fields: { summary: 'summary', description: 'body' }
        }))
      });
    }
  });

  assert.equal((await jira.listIssues()).length, 101);
  assert.equal(jiraCalls.length, 2);
  assert.equal(new URL(jiraCalls[1]).searchParams.get('startAt'), '100');
});

test('provider sources close fixed issues', async () => {
  const githubCalls = [];
  const github = createGithubSource({
    config: { repo: 'acme/app', baseUrl: 'https://github.com' },
    token: 'secret-token',
    fetchImpl: async (url, init) => {
      githubCalls.push({ url, init });
      return response(200, {});
    }
  });

  await github.closeIssue('142');
  assert.equal(githubCalls[0].init.method, 'PATCH');
  assert.match(githubCalls[0].url, /\/repos\/acme\/app\/issues\/142$/);
  assert.deepEqual(JSON.parse(githubCalls[0].init.body), {
    state: 'closed',
    state_reason: 'completed'
  });

  const gitlabCalls = [];
  const gitlab = createGitlabSource({
    config: { project: 'group/project', baseUrl: 'https://gitlab.example.com' },
    token: 'gl-secret',
    fetchImpl: async (url, init) => {
      gitlabCalls.push({ url, init });
      return response(200, {});
    }
  });

  await gitlab.closeIssue('7');
  assert.equal(gitlabCalls[0].init.method, 'PUT');
  assert.match(gitlabCalls[0].url, /\/projects\/group%2Fproject\/issues\/7$/);
  assert.deepEqual(JSON.parse(gitlabCalls[0].init.body), { state_event: 'close' });

  const jiraCalls = [];
  const jira = createJiraSource({
    config: {
      baseUrl: 'https://jira.example.com',
      email: 'dev@example.com',
      auth: 'basic',
      apiVersion: '3'
    },
    token: 'jira-secret',
    fetchImpl: async (url, init) => {
      jiraCalls.push({ url, init });

      if (init?.method === 'POST') {
        return response(204, '');
      }

      return response(200, {
        transitions: [
          { id: '11', name: 'Start', to: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } },
          {
            id: '31',
            name: 'Done',
            to: { name: 'Done', statusCategory: { key: 'done' } },
            fields: { resolution: { allowedValues: [{ name: 'Done' }] } }
          }
        ]
      });
    }
  });

  await jira.closeIssue('APP-12');
  assert.match(jiraCalls[0].url, /\/rest\/api\/3\/issue\/APP-12\/transitions/);
  assert.equal(jiraCalls[0].init.method, 'GET');
  assert.equal(jiraCalls[1].init.method, 'POST');
  assert.deepEqual(JSON.parse(jiraCalls[1].init.body), {
    transition: { id: '31' },
    fields: { resolution: { name: 'Done' } }
  });
});

test('provider sources expose sorted labels and provider-specific states', async () => {
  const githubCalls = [];
  const github = createGithubSource({
    config: { repo: 'acme/app', baseUrl: 'https://github.com' },
    token: 'secret-token',
    fetchImpl: async (url, init) => {
      githubCalls.push({ url, init });
      return response(200, [{ name: 'ui' }, { name: 'bug' }, { name: 'bug' }]);
    }
  });
  assert.deepEqual(await github.listFilterOptions(), {
    labels: ['bug', 'ui'],
    states: ['open', 'closed', 'all']
  });
  assert.match(githubCalls[0].url, /\/repos\/acme\/app\/labels\?per_page=100&page=1/);

  const gitlabCalls = [];
  const gitlab = createGitlabSource({
    config: { project: 'group/app', baseUrl: 'https://gitlab.example.com' },
    token: 'gl-secret',
    fetchImpl: async (url, init) => {
      gitlabCalls.push({ url, init });
      return response(200, [{ name: 'ui' }, { name: 'bug' }]);
    }
  });
  assert.deepEqual(await gitlab.listFilterOptions(), {
    labels: ['bug', 'ui'],
    states: ['opened', 'closed', 'all']
  });
  assert.match(gitlabCalls[0].url, /\/projects\/group%2Fapp\/labels\?per_page=100&page=1/);

  const jiraCalls = [];
  const jira = createJiraSource({
    config: {
      baseUrl: 'https://jira.example.com',
      email: 'dev@example.com',
      auth: 'basic',
      apiVersion: '2'
    },
    token: 'jira-secret',
    fetchImpl: async (url, init) => {
      jiraCalls.push({ url, init });

      if (url.includes('/label?')) {
        return response(200, { values: ['ui', 'bug'], isLast: true, total: 2 });
      }

      if (url.endsWith('/status')) {
        return response(200, [{ name: 'In Progress' }, { name: 'To Do' }]);
      }

      return response(404, {});
    }
  });
  assert.deepEqual(await jira.listFilterOptions(), {
    labels: ['bug', 'ui'],
    states: ['In Progress', 'To Do']
  });
  assert.ok(jiraCalls.some((call) => /\/rest\/api\/2\/label\?startAt=0&maxResults=100/.test(call.url)));
  assert.ok(jiraCalls.some((call) => call.url.endsWith('/rest/api/2/status')));
});

test('agent JSON extraction prefers bug-fix and invalid output becomes blocked', () => {
  const noisy = `starting agent\n{"not":"the result"}\nlogs...\n${JSON.stringify(fixedResult())}\ndone`;

  const extracted = extractJsonObject(noisy);
  assert.equal(extracted.skill, 'bug-fix');
  assert.ok(normalizeBugFixResult(extracted));

  assert.equal(normalizeBugFixResult(fixedResult({ status: 'done' })), null);
  assert.ok(validateBugFixResult(fixedResult()).length === 0);

  const blocked = parseAgentOutput('no json at all', { maxTurns: 7, issue: { id: '1', title: 'Broken' } });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.max_turns, 7);
  assert.ok(normalizeBugFixResult(blocked));
  assert.equal(createBlockedResult({ issue: { id: '1', title: 'Broken' }, maxTurns: 7, reason: 'x' }).limitations.length, 1);
});

test('JSON extraction recovers the result from prose and stays linear on brace-heavy output', () => {
  const result = fixedResult();
  const prose = `Agent log:\nretry when (x) { y(); }\nResult:\n${JSON.stringify(result)}\ndone`;

  assert.equal(extractJsonObject(prose).skill, 'bug-fix');

  // Valid JSON wrapped in balanced but invalid braces is still recovered.
  const wrapped = `{ pseudo code {"skill":"bug-fix","status":"blocked"} }`;
  assert.equal(extractJsonObject(wrapped).status, 'blocked');

  // A truncated brace blob before the real object must not stop the lookup.
  const truncated = `${'{'.repeat(500)} truncated output\n${JSON.stringify(result)}`;
  assert.equal(extractJsonObject(truncated).skill, 'bug-fix');

  const startedAt = Date.now();
  assert.deepEqual(findJsonObjects('{'.repeat(200_000)), []);
  const elapsed = Date.now() - startedAt;

  assert.ok(elapsed < 2_000, `brace-heavy output took ${elapsed}ms`);
});

test('prompt building caps context and truncates comments last', () => {
  const comments = Array.from({ length: 30 }, (_, index) => ({
    author: `user${index}`,
    body: 'x'.repeat(5000),
    createdAt: null
  }));
  const prompt = buildIssuePrompt({
    id: '142',
    title: 'Huge issue',
    body: 'body '.repeat(1000),
    labels: ['bug'],
    comments,
    url: 'https://example.com/142',
    source: 'jira'
  }, { maxTurns: 4, branch: 'sdd/x' });

  assert.ok(prompt.length <= MAX_PROMPT_CHARS);
  assert.match(prompt, /^\/bug-fix 4 --output json/);
  assert.match(prompt, /# Issue 142: Huge issue/);
  assert.match(prompt, /## Comments/);

  const hugeBody = buildIssuePrompt({
    id: '1',
    title: 'Huge body',
    body: 'x'.repeat(60_000),
    labels: [],
    comments: [],
    url: '',
    source: 'jira'
  }, { maxTurns: 1 });

  assert.ok(hugeBody.length <= MAX_PROMPT_CHARS);
});

test('prompt embeds the issue context read by the CLI, preview shows only the title', () => {
  const github = buildIssuePrompt({
    id: '142',
    title: 'Checkout total is wrong',
    body: 'Steps: add item, open checkout, total is 0.\nMore details follow.',
    labels: ['bug', 'checkout'],
    comments: [{ author: 'qa', body: 'Happens on mobile too.', createdAt: '2026-12-01' }],
    url: 'https://github.com/acme/app/issues/142',
    source: 'github'
  }, { maxTurns: 4 });

  assert.match(github, /^\/bug-fix 4 --output json\n\n# Issue 142: Checkout total is wrong\n/);
  assert.match(github, /- Source: github/);
  assert.match(github, /https:\/\/github\.com\/acme\/app\/issues\/142/);
  assert.match(github, /- Labels: bug, checkout/);
  assert.match(github, /## Description\n\nSteps: add item, open checkout, total is 0\.\nMore details follow\./);
  assert.match(github, /### Comments/);
  assert.match(github, /Happens on mobile too\./);
  assert.doesNotMatch(github, /issue view/);

  const preview = buildPromptPreview({ issue: { id: '142', title: 'Checkout total is wrong\nwith a long title', source: 'github' }, maxTurns: 4 });

  assert.equal(preview, '/bug-fix 4 --output json — GitHub issue #142: Checkout total is wrong with a long title');
  assert.equal(preview.includes('\n'), false);

  const gitlab = buildPromptPreview({ id: '7', title: 'Login fails', source: 'gitlab' }, { maxTurns: 2 });

  assert.equal(gitlab, '/bug-fix 2 --output json — GitLab issue #7: Login fails');
});

test('agent detection, overrides, cursor rejection, and commands', () => {
  const warnings = [];
  const selected = selectAgent({ installed: ['opencode', 'claude'], warn: (message) => warnings.push(message) });
  assert.equal(selected.agent, 'claude');
  assert.equal(selected.auto, true);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /using claude/);

  assert.equal(selectAgent({ requested: 'codex', installed: ['claude'] }).agent, 'codex');
  assert.throws(() => selectAgent({ requested: 'cursor' }), /Cursor is not supported/);
  assert.throws(() => selectAgent({ installed: ['cursor'] }), /Only Cursor/);

  assert.throws(() => detectAgent({ requested: 'cursor' }), /not supported in v1/);

  const claude = buildAgentCommand('claude', 'fix it', { platform: 'linux' });
  assert.equal(claude.command, 'claude');
  assert.ok(claude.args.includes('fix it'));
  assert.ok(claude.args.includes('-p'));
  assert.equal(claude.stdin, null);

  assert.equal(buildAgentCommand('codex', 'fix it', { platform: 'linux' }).args[0], 'exec');
  assert.equal(buildAgentCommand('opencode', 'fix it', { platform: 'linux' }).args[0], 'run');
  assert.ok(buildAgentCommand('claude', 'x'.repeat(120_000), { platform: 'linux' }).stdin);
  assert.equal(buildAgentCommand('claude', 'x'.repeat(30_000), { platform: 'linux' }).stdin, null);

  const windows = buildAgentCommand('claude', 'a & b %PATH%', { platform: 'win32' });
  assert.equal(windows.promptInArgs, false);
  assert.match(windows.stdin, /a & b/);

  const nativeWindows = buildAgentCommand('claude', '/bug-fix 4 --output json', {
    platform: 'win32',
    executable: 'C:\\bin\\claude.exe'
  });
  assert.equal(nativeWindows.promptInArgs, true);
  assert.equal(nativeWindows.stdin, null);
  assert.equal(
    describeAgentInvocation('claude', '/bug-fix 4 --output json', {
      platform: 'win32',
      executable: 'C:\\bin\\claude.exe'
    }),
    'claude -p "<prompt>" --output-format text --dangerously-skip-permissions'
  );

  const exePath = path.win32.join('C:\\Users\\pair', 'claude.exe');
  assert.equal(
    findNativeExecutable('claude', {
      platform: 'win32',
      env: { PATH: 'C:\\Windows;C:\\Users\\pair', PATHEXT: '.EXE;.CMD' },
      exists: (candidate) => candidate === exePath
    }),
    exePath
  );
  assert.equal(
    findNativeExecutable('opencode', {
      platform: 'win32',
      env: { PATH: 'C:\\npm', PATHEXT: '.CMD' },
      exists: () => true
    }),
    null
  );
  assert.equal(findNativeExecutable('claude', { platform: 'linux', exists: () => true }), null);

  const slash = buildAgentCommand('claude', '/bug-fix 4 --output json', { platform: 'linux' });
  assert.equal(slash.args[1], '/bug-fix 4 --output json');
  assert.equal(slash.stdin, null);
});

test('branch names include collision suffixes and --branch overrides exactly', () => {
  const date = new Date(2026, 10, 28, 14, 30, 0);
  const existing = new Set(['sdd/bugfix-20261128-1430', 'sdd/bugfix-20261128-1430-2']);

  assert.equal(nextBranchName(date, [...existing]), 'sdd/bugfix-20261128-1430-3');
  assert.equal(resolveBranchName({ date, exists: (name) => existing.has(name) }), 'sdd/bugfix-20261128-1430-3');
  assert.equal(resolveBranchName({ requested: 'custom/branch', date, exists: () => true }), 'custom/branch');
  assert.equal(uniqueName('x', (name) => name === 'x' || name === 'x-2'), 'x-3');
  assert.equal(formatRunStamp(date), '20261128-1430');
});

test('remote URLs infer GitHub and GitLab targets', () => {
  const githubHttps = parseRemoteUrl('https://github.com/acme/app.git');
  assert.equal(githubHttps.host, 'github.com');
  assert.equal(githubHttps.source, 'github');
  assert.equal(githubHttps.target, 'acme/app');

  const githubSsh = parseRemoteUrl('git@github.com:acme/app.git');
  assert.equal(githubSsh.source, 'github');
  assert.equal(githubSsh.target, 'acme/app');

  const gitlab = parseRemoteUrl('ssh://git@gitlab.com/group/sub/project.git');
  assert.equal(gitlab.source, 'gitlab');
  assert.equal(gitlab.target, 'group/sub/project');

  const selfHosted = parseRemoteUrl('git@gitlab.example.com:team/app.git');
  assert.equal(selfHosted.source, 'gitlab');
  assert.equal(selfHosted.target, 'team/app');

  const unknown = parseRemoteUrl('https://example.com/team/app.git');
  assert.equal(unknown.source, null);
  assert.equal(unknown.target, 'team/app');

  assert.equal(parseRemoteUrl('not-a-remote'), null);
  assert.equal(parseRemoteUrl('https://github.com/acme'), null);
});

test('git client and config resolve repository from origin', async () => {
  const cwd = tempDir();
  assert.equal(spawnSync('git', ['init'], { cwd, encoding: 'utf8' }).status, 0);
  assert.equal(
    spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/app.git'], { cwd, encoding: 'utf8' }).status,
    0
  );

  assert.equal(createGit({ cwd }).inferRepository().target, 'acme/app');
  const inferred = await resolveBugfixConfig({
    options: { noInteractive: true },
    env: {},
    cwd,
    interactive: false
  });
  assert.equal(inferred.source, 'github');
  assert.equal(inferred.github.repo, 'acme/app');

  const gitlabCwd = tempDir();
  assert.equal(spawnSync('git', ['init'], { cwd: gitlabCwd, encoding: 'utf8' }).status, 0);
  assert.equal(
    spawnSync('git', ['remote', 'add', 'origin', 'git@gitlab.com:group/sub/project.git'], { cwd: gitlabCwd, encoding: 'utf8' }).status,
    0
  );

  const gitlab = await resolveBugfixConfig({
    options: { source: 'gitlab', noInteractive: true },
    env: {},
    cwd: gitlabCwd,
    interactive: false
  });
  assert.equal(gitlab.source, 'gitlab');
  assert.equal(gitlab.gitlab.project, 'group/sub/project');
});

test('dirty-tree checks ignore .sdd config and run artifacts', () => {
  const cwd = tempDir();
  assert.equal(spawnSync('git', ['init'], { cwd, encoding: 'utf8' }).status, 0);

  const git = createGit({ cwd });
  assert.equal(git.isDirty(), false);

  fs.mkdirSync(path.join(cwd, '.sdd', 'bugfix-runs', 'run-1'), { recursive: true });
  fs.writeFileSync(path.join(cwd, '.sdd', 'bugfix.json'), '{"source":"github"}\n', 'utf8');
  fs.writeFileSync(path.join(cwd, '.sdd', 'bugfix-runs', 'run-1', '1.json'), '{}\n', 'utf8');
  fs.mkdirSync(path.join(cwd, 'nested', '.sdd', 'bugfix-runs', 'run-2'), { recursive: true });
  fs.writeFileSync(path.join(cwd, 'nested', '.sdd', 'bugfix.json'), '{"source":"github"}\n', 'utf8');
  fs.writeFileSync(path.join(cwd, 'nested', '.sdd', 'bugfix-runs', 'run-2', '1.json'), '{}\n', 'utf8');
  assert.equal(git.isDirty(), false);

  fs.writeFileSync(path.join(cwd, 'code.js'), 'const x = 1;\n', 'utf8');
  assert.equal(git.isDirty(), true);
});

test('runner writes bug-fix JSON, prompt files, and a summary, and exits 1 on a non-fixed issue', async () => {
  const cwd = tempDir();
  const source = {
    async getIssue(id) {
      return issue(id, { body: id === '2' ? 'The token secret-token leaked into the report.' : 'Body' });
    }
  };
  const agentCalls = [];
  const { result, stdout, stderr, git } = await runWithFakes({
    args: runArgs(['--issues', '2,1', '--base', 'develop']),
    cwd,
    source,
    agent: async ({ args }) => {
      const prompt = promptFromArgs(args);
      assert.match(prompt, /^\/bug-fix 10 --output json/);
      const id = issueIdFromPrompt(prompt);
      agentCalls.push(id);

      return {
        stdout: JSON.stringify(fixedResult({
          status: id === '1' ? 'not_reproduced' : 'fixed',
          bug: { description: `Issue ${id}`, root_cause: null },
          limitations: id === '2' ? ['agent echoed secret-token'] : []
        })),
        stderr: '',
        code: 0,
        timedOut: false
      };
    }
  });

  assert.equal(result.exitCode, 1);
  assert.deepEqual(agentCalls, ['2', '1']);
  assert.equal(stderr, '');
  assert.ok(git.calls.some((call) => call[0] === 'fetch' && call[1] === 'develop'));
  assert.ok(git.calls.some((call) => call[0] === 'create' && call[2] === 'origin/develop'));
  assert.match(result.output, /Özet: 1 fixed, 1 not_reproduced/);
  assert.match(result.output, /git push -u origin/);
  assert.doesNotMatch(result.output, /secret-token/);
  assert.doesNotMatch(stdout, /secret-token/);

  const runRoots = fs.readdirSync(path.join(cwd, '.sdd', 'bugfix-runs'));
  assert.equal(runRoots.length, 1);
  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', runRoots[0]);
  const summary = JSON.parse(fs.readFileSync(path.join(runDir, 'summary.json'), 'utf8'));

  assert.equal(summary.counts.fixed, 1);
  assert.equal(summary.counts.not_reproduced, 1);
  assert.deepEqual(summary.runs.map((entry) => entry.issue), ['2', '1']);
  assert.deepEqual(Object.keys(summary.runs[0]).sort(), ['file', 'issue', 'status']);
  assert.ok(summary.branch.startsWith('sdd/bugfix-'));
  assert.ok(fs.existsSync(path.join(runDir, '1.json')));
  assert.ok(fs.existsSync(path.join(runDir, '2.prompt.md')));

  const result2 = JSON.parse(fs.readFileSync(path.join(runDir, '2.json'), 'utf8'));
  assert.deepEqual(Object.keys(result2).sort(), [
    'bug', 'commit', 'fix', 'limitations', 'max_turns', 'reproduction', 'skill', 'status', 'unresolved_issues', 'verification'
  ]);
  assert.ok(normalizeBugFixResult(result2));
  assert.ok(!fs.readFileSync(path.join(runDir, '2.json'), 'utf8').includes('secret-token'));
  assert.ok(!fs.readFileSync(path.join(runDir, '2.prompt.md'), 'utf8').includes('secret-token'));
  assert.match(fs.readFileSync(path.join(runDir, '2.prompt.md'), 'utf8'), /# Issue 2: Issue 2/);
  assert.match(fs.readFileSync(path.join(runDir, '2.prompt.md'), 'utf8'), /\[redacted\]/);
});

test('issues run sequentially with at most one agent process', async () => {
  const cwd = tempDir();
  let active = 0;
  let maxActive = 0;
  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1,2,3']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return { stdout: JSON.stringify(fixedResult()), stderr: '', code: 0, timedOut: false };
    }
  });

  assert.equal(result.exitCode, 0);
  assert.equal(maxActive, 1);
});

test('runner --output json writes only NDJSON to stdout', async () => {
  const cwd = tempDir();
  const { result, stdout, stderr } = await runWithFakes({
    args: runArgs(['--issues', '5', '--output', 'json']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async () => ({ stdout: JSON.stringify(fixedResult()), stderr: '', code: 0, timedOut: false })
  });

  assert.equal(result.exitCode, 0);
  const lines = result.output.trim().split('\n');
  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]);
  assert.equal(parsed.skill, 'bug-fix');
  assert.equal(parsed.status, 'fixed');
  assert.match(stderr, /Branch: sdd\/bugfix-/);
  assert.doesNotMatch(stdout, /secret-token/);
  assert.doesNotMatch(result.output, /secret-token/);
});

test('dry-run shows the selection and writes nothing', async () => {
  const cwd = tempDir();
  let agentCalled = false;
  const { result, stdout } = await runWithFakes({
    args: runArgs(['--issues', '9', '--dry-run']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    detectAgent: () => {
      throw new Error('no agent installed');
    },
    agent: async () => {
      agentCalled = true;
      return { stdout: '', stderr: '', code: 0, timedOut: false };
    }
  });

  assert.equal(result.exitCode, 0);
  assert.equal(agentCalled, false);
  assert.match(result.output, /Dry run/);
  assert.match(result.output, /Agent: \(not detected\)/);
  assert.match(result.output, /Branch: sdd\/bugfix-/);
  assert.match(result.output, /9\.prompt\.md/);
  assert.match(result.output, /Commands:/);
  assert.match(result.output, /claude -p "<prompt>" --output-format text --dangerously-skip-permissions/);
  assert.match(result.output, /codex exec --full-auto "<prompt>"/);
  assert.match(result.output, /opencode run "<prompt>"/);
  assert.ok(!fs.existsSync(path.join(cwd, '.sdd')));
});

test('dry-run shows the detected agent invocation per issue', async () => {
  const cwd = tempDir();
  const { result } = await runWithFakes({
    args: ['--source', 'github', '--repo', 'acme/app', '--no-interactive', '--issues', '1', '--dry-run'],
    cwd,
    source: { getIssue: async (id) => issue(id) },
    detectAgent: () => ({ id: 'codex', detected: true, warning: null })
  });

  assert.equal(result.exitCode, 0);
  assert.match(result.output, /Agent: codex \(auto\)/);
  assert.match(result.output, /#1  codex exec --full-auto "\/bug-fix 10 --output json — GitHub issue #1: Issue 1"/);
  assert.doesNotMatch(result.output, /Body/);
});

test('TTY selection accepts a comma-separated subset', async () => {
  const cwd = tempDir();
  const input = new PassThrough();
  const stdout = createStream();
  const originalWrite = stdout.write.bind(stdout);
  let selectionPrompted;
  const selectionReady = new Promise((resolve) => {
    selectionPrompted = resolve;
  });
  stdout.write = (chunk) => {
    originalWrite(chunk);

    if (String(chunk).includes('Selection:')) {
      selectionPrompted();
    }
  };
  const agentCalls = [];
  const promise = runFixBugs({
    argv: ['--source', 'github', '--repo', 'acme/app', '--agent', 'claude'],
    cwd,
    env: { GITHUB_TOKEN: 'secret-token' },
    isTTY: true,
    stdin: input,
    stdout,
    stderr: createStream(),
    now: () => new Date(2026, 10, 28, 14, 30),
    gitFactory: () => {
      const git = fakeGit();
      git.repositoryRoot = () => cwd;
      return git;
    },
    sourceFactory: () => ({
      listIssues: async () => [issue(1), issue(2), issue(3)],
      getIssue: async (id) => issue(id)
    }),
    detectAgentFn: () => ({ id: 'claude', detected: false, warning: null }),
    runAgentFn: async ({ args }) => {
      agentCalls.push(issueIdFromPrompt(promptFromArgs(args)));
      return { stdout: JSON.stringify(fixedResult()), stderr: '', code: 0, timedOut: false };
    },
    platform: 'linux'
  });

  await selectionReady;
  input.write('1,3\n');
  await new Promise((resolve) => setTimeout(resolve, 20));
  input.end();

  const result = await promise;
  assert.equal(result.exitCode, 0);
  assert.equal(agentCalls.length, 2);
  assert.deepEqual(agentCalls, ['1', '3']);
  assert.match(stdout.text(), /Select issues/);
  assert.match(stdout.text(), /#2/);
});

test('a dirty tree fails fast without --stash and is restored with --stash', async () => {
  const cwd = tempDir();
  const git = fakeGit({ dirty: true });

  const failed = await runWithFakes({
    args: runArgs(['--issues', '1']),
    cwd,
    git,
    source: { getIssue: async (id) => issue(id) }
  });

  assert.equal(failed.result.exitCode, 2);
  assert.match(failed.result.output, /working tree is dirty/i);

  const stashed = await runWithFakes({
    args: runArgs(['--issues', '1', '--stash']),
    cwd,
    git: fakeGit({ dirty: true }),
    source: { getIssue: async (id) => issue(id) }
  });

  assert.equal(stashed.result.exitCode, 0);
  assert.deepEqual(
    stashed.git.calls.filter((call) => call[0] === 'stash' || call[0] === 'pop').slice(-2).map((call) => call[0]),
    ['stash', 'pop']
  );
});

test('agent timeout becomes a blocked result and the batch continues', async () => {
  const cwd = tempDir();
  const { result, stdout } = await runWithFakes({
    args: runArgs(['--issues', '1,2']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async () => ({ stdout: '', stderr: '', code: null, timedOut: true })
  });

  assert.equal(result.exitCode, 1);
  assert.match(result.output, /Özet: 2 blocked/);
  assert.ok(result.warnings.some((warning) => /#1: agent timed out/.test(warning)));
  assert.ok(result.warnings.some((warning) => /#2: agent timed out/.test(warning)));

  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', fs.readdirSync(path.join(cwd, '.sdd', 'bugfix-runs'))[0]);
  const blocked = JSON.parse(fs.readFileSync(path.join(runDir, '1.json'), 'utf8'));

  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.limitations[0], /timed out/);
});

test('fail-fast stops after the first non-fixed issue', async () => {
  const cwd = tempDir();
  const calls = [];
  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1,2', '--fail-fast']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async ({ args }) => {
      const prompt = promptFromArgs(args);
      const id = issueIdFromPrompt(prompt);
      calls.push(id);
      return {
        stdout: JSON.stringify(fixedResult({ status: id === '1' ? 'unresolved' : 'fixed' })),
        stderr: '',
        code: 0,
        timedOut: false
      };
    }
  });

  assert.equal(result.exitCode, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], '1');
});

test('an issue that fails to load becomes blocked while the batch continues', async () => {
  const cwd = tempDir();
  const agentCalls = [];
  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1,2']),
    cwd,
    source: {
      async getIssue(id) {
        if (id === '1') {
          throw new Error('HTTP 500: provider exploded');
        }

        return issue(id);
      }
    },
    agent: async ({ args }) => {
      agentCalls.push(issueIdFromPrompt(promptFromArgs(args)));
      return { stdout: JSON.stringify(fixedResult()), stderr: '', code: 0, timedOut: false };
    }
  });

  assert.equal(result.exitCode, 1);
  assert.equal(agentCalls.length, 1);
  assert.equal(agentCalls[0], '2');

  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', fs.readdirSync(path.join(cwd, '.sdd', 'bugfix-runs'))[0]);
  const blocked = JSON.parse(fs.readFileSync(path.join(runDir, '1.json'), 'utf8'));
  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.limitations[0], /HTTP 500/);
});

test('agent failures and invalid output become blocked while the batch continues', async () => {
  const cwd = tempDir();
  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1,2']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async ({ args }) => {
      if (issueIdFromPrompt(promptFromArgs(args)) === '1') {
        throw new Error('agent crashed');
      }

      return { stdout: 'not json', stderr: '', code: 0, timedOut: false };
    }
  });

  assert.equal(result.exitCode, 1);

  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', fs.readdirSync(path.join(cwd, '.sdd', 'bugfix-runs'))[0]);

  for (const id of ['1', '2']) {
    const blocked = JSON.parse(fs.readFileSync(path.join(runDir, `${id}.json`), 'utf8'));
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.max_turns, 10);
  }

  assert.match(JSON.parse(fs.readFileSync(path.join(runDir, '1.json'), 'utf8')).limitations[0], /agent crashed/);
});

test('runtime errors redact token values from console output', async () => {
  const cwd = tempDir();
  const makeGit = () => {
    const git = fakeGit();
    git.fetch = () => {
      throw new Error('fetch failed for https://secret-token@example.com/repo');
    };
    return git;
  };

  const text = await runWithFakes({
    args: runArgs(['--issues', '1']),
    cwd,
    git: makeGit(),
    source: { getIssue: async (id) => issue(id) }
  });

  assert.equal(text.result.exitCode, 2);
  assert.doesNotMatch(text.result.output, /secret-token/);
  assert.match(text.result.output, /\[redacted\]/);

  const json = await runWithFakes({
    args: runArgs(['--issues', '1', '--output', 'json']),
    cwd,
    git: makeGit(),
    source: { getIssue: async (id) => issue(id) }
  });

  assert.equal(json.result.exitCode, 2);
  assert.equal(json.result.output, '');
  assert.doesNotMatch(json.stderr, /secret-token/);
  assert.match(json.stderr, /\[redacted\]/);
});

test('resume skips completed issues and retries blocked ones', async () => {
  const cwd = tempDir();
  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', '20261128-1430');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({
    branch: 'sdd/bugfix-20261128-1430',
    base: 'origin/develop',
    runs: [
      { issue: '1', status: 'fixed', file: '1.json' },
      { issue: '2', status: 'blocked', file: '2.json' }
    ],
    counts: { fixed: 1, blocked: 1 }
  }), 'utf8');
  fs.writeFileSync(path.join(runDir, '1.json'), JSON.stringify(fixedResult()), 'utf8');
  fs.writeFileSync(path.join(runDir, '2.json'), JSON.stringify(createBlockedResult({ issue: issue(2), maxTurns: 10, reason: 'x' })), 'utf8');

  const agentCalls = [];
  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1,2', '--resume', runDir]),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async ({ args }) => {
      agentCalls.push(issueIdFromPrompt(promptFromArgs(args)));
      return { stdout: JSON.stringify(fixedResult()), stderr: '', code: 0, timedOut: false };
    }
  });

  assert.equal(result.exitCode, 0);
  assert.equal(agentCalls.length, 1);
  assert.equal(agentCalls[0], '2');

  const summary = JSON.parse(fs.readFileSync(path.join(runDir, 'summary.json'), 'utf8'));
  assert.equal(summary.counts.fixed, 2);
  assert.equal(summary.counts.blocked, undefined);
});

test('first-run wizard writes .sdd/bugfix.json and --no-save leaves no file', async () => {
  const cwd = tempDir();
  const input = new PassThrough();
  const output = new PassThrough();
  let prompts = '';
  output.on('data', (chunk) => {
    prompts += chunk.toString();
  });

  const answers = [
    'github',
    'develop',
    '',
    'acme/app',
    'bug',
    'open',
    'GITHUB_TOKEN',
    '10',
    '30m',
    'claude'
  ];
  const promise = resolveBugfixConfig({
    options: parseFixBugsArgs([]),
    env: {},
    cwd,
    interactive: true,
    input,
    output
  });

  for (const answer of answers) {
    await new Promise((resolve) => setTimeout(resolve, 1));
    input.write(`${answer}\n`);
  }

  const config = await promise;
  input.end();

  assert.equal(config.source, 'github');
  assert.equal(config.base, 'develop');
  assert.equal(config.github.repo, 'acme/app');
  assert.equal(config.agent, null);
  assert.match(prompts, /Source/);
  assert.match(prompts, /Token environment variable|token environment variable/);

  const saved = JSON.parse(fs.readFileSync(path.join(cwd, CONFIG_RELATIVE_PATH), 'utf8'));
  assert.equal(saved.source, 'github');
  assert.equal(saved.github.repo, 'acme/app');
  assert.equal(saved.github.tokenEnv, 'GITHUB_TOKEN');
  assert.ok(!JSON.stringify(saved).includes('secret'));

  const noSaveCwd = tempDir();
  const noSaveInput = new PassThrough();
  const noSaveOutput = new PassThrough();
  const noSavePromise = resolveBugfixConfig({
    options: parseFixBugsArgs(['--no-save']),
    env: {},
    cwd: noSaveCwd,
    interactive: true,
    input: noSaveInput,
    output: noSaveOutput
  });

  for (const answer of answers) {
    await new Promise((resolve) => setTimeout(resolve, 1));
    noSaveInput.write(`${answer}\n`);
  }

  await noSavePromise;
  noSaveInput.end();

  assert.ok(!fs.existsSync(path.join(noSaveCwd, CONFIG_RELATIVE_PATH)));
});

test('agent auto-detection reads the installed target sdd.json metadata', () => {
  const cwd = tempDir();
  fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
  fs.writeFileSync(
    path.join(cwd, '.claude', 'sdd.json'),
    JSON.stringify({ version: '5.0.0', plugins: ['sdd'], skills: ['bug-fix'] }),
    'utf8'
  );

  const detected = detectAgent({ cwd });
  assert.equal(detected.id, 'claude');
  assert.equal(detected.detected, true);

  const overridden = detectAgent({ cwd, requested: 'opencode' });
  assert.equal(overridden.id, 'opencode');
  assert.equal(overridden.detected, false);
});

test('agent process timeout kills the child and reports timedOut', async () => {
  const calls = [];
  const child = new EventEmitter();
  child.pid = 4242;
  child.killed = false;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = { end() {} };
  child.kill = () => {
    child.killed = true;
  };

  const spawnImpl = (command, args) => {
    calls.push({ command, args });

    if (command === 'taskkill') {
      const killer = new EventEmitter();
      setTimeout(() => {
        child.killed = true;
        child.emit('close', null);
      }, 5);
      return killer;
    }

    return child;
  };

  const outcome = await runAgentProcess({
    agent: 'claude',
    prompt: 'fix it',
    timeoutMs: 10,
    spawnImpl,
    platform: 'win32'
  });

  assert.equal(outcome.timedOut, true);
  assert.equal(child.killed, true);
  assert.ok(calls.some((call) => call.command === 'taskkill'));
  assert.ok(calls[0].args.join(' ').includes('/d /s /c'));
});

test('an agent that exits before reading stdin does not crash the batch', async () => {
  const outcome = await runAgentProcess({
    command: process.execPath,
    args: ['-e', 'process.exit(0)'],
    stdin: 'x'.repeat(1_000_000),
    executable: process.execPath,
    platform: process.platform,
    timeoutMs: 30_000
  });

  assert.equal(outcome.error, null);
  assert.equal(outcome.code, 0);
  assert.equal(outcome.timedOut, false);
});

test('agent process streams output through onOutput', async () => {
  const child = new EventEmitter();
  child.pid = 4243;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = { end() {} };

  const spawnImpl = () => {
    setTimeout(() => {
      child.stdout.emit('data', Buffer.from('first line\n'));
      child.stderr.emit('data', Buffer.from('progress log\n'));
      child.emit('close', 0);
    }, 5);

    return child;
  };

  const chunks = [];
  const outcome = await runAgentProcess({
    agent: 'claude',
    prompt: 'fix it',
    timeoutMs: 1_000,
    spawnImpl,
    platform: 'win32',
    onOutput: (text, stream) => chunks.push({ text, stream })
  });

  assert.equal(outcome.code, 0);
  assert.ok(chunks.some((chunk) => chunk.stream === 'stdout' && chunk.text.includes('first line')));
  assert.ok(chunks.some((chunk) => chunk.stream === 'stderr' && chunk.text.includes('progress log')));
});

test('--push pushes the batch branch at the end', async () => {
  const cwd = tempDir();
  const git = fakeGit();
  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1', '--push']),
    cwd,
    git,
    source: { getIssue: async (id) => issue(id) }
  });

  assert.equal(result.exitCode, 0);
  assert.ok(git.calls.some((call) => call[0] === 'push'));
});

test('--push closes fixed issues after a successful push', async () => {
  const cwd = tempDir();
  const closed = [];

  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1,2', '--push']),
    cwd,
    source: {
      getIssue: async (id) => issue(id),
      closeIssue: async (id) => closed.push(String(id))
    },
    agent: async ({ args }) => {
      const id = issueIdFromPrompt(promptFromArgs(args));
      const status = id === '1' ? 'fixed' : 'blocked';

      return {
        stdout: JSON.stringify(fixedResult({
          status,
          commit: status === 'fixed'
            ? fixedResult().commit
            : { created: false, hash: null, branch: null, message: null, files: [] }
        })),
        stderr: '',
        code: 0,
        timedOut: false
      };
    }
  });

  assert.equal(result.exitCode, 1);
  assert.deepEqual(closed, ['1']);
  assert.match(result.output, /Closed: #1/);
});

test('fixed issues are not closed when the push fails', async () => {
  const cwd = tempDir();
  const closed = [];
  const git = fakeGit();
  git.push = () => {
    throw new Error('push denied');
  };

  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1', '--push']),
    cwd,
    git,
    source: {
      getIssue: async (id) => issue(id),
      closeIssue: async (id) => closed.push(String(id))
    }
  });

  assert.equal(result.exitCode, 1);
  assert.deepEqual(closed, []);
  assert.match(result.output, /Push failed: push denied/);
  assert.match(result.output, /not closed because the push failed/);
  assert.ok(result.warnings.some((warning) => /Push failed: push denied/.test(warning)));
});

test('close failures become warnings without failing the batch', async () => {
  const cwd = tempDir();

  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1', '--push']),
    cwd,
    source: {
      getIssue: async (id) => issue(id),
      closeIssue: async () => {
        throw new Error('transition denied');
      }
    }
  });

  assert.equal(result.exitCode, 0);
  assert.ok(result.warnings.some((warning) => /Could not close #1: transition denied/.test(warning)));
});

test('fixed issues are not closed without --push', async () => {
  const cwd = tempDir();
  const closed = [];

  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1']),
    cwd,
    source: {
      getIssue: async (id) => issue(id),
      closeIssue: async (id) => closed.push(String(id))
    }
  });

  assert.equal(result.exitCode, 0);
  assert.deepEqual(closed, []);
  assert.match(result.output, /not closed because the branch was not pushed/);
  assert.ok(result.warnings.some((warning) => /not closed because the branch was not pushed/.test(warning)));
});


test('an agent that returns no JSON reports its exit code and stderr', async () => {
  const cwd = tempDir();

  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async () => ({ stdout: '', stderr: 'Claude Code does not recognize the model', code: 2, timedOut: false })
  });

  assert.equal(result.exitCode, 1);

  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', fs.readdirSync(path.join(cwd, '.sdd', 'bugfix-runs'))[0]);
  const blocked = JSON.parse(fs.readFileSync(path.join(runDir, '1.json'), 'utf8'));

  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.limitations[0], /exit code 2/);
  assert.match(blocked.limitations[0], /stderr: Claude Code does not recognize the model/);
  // The warning array is the only channel that used to reach the summary silently.
  assert.match(result.output, /exit code 2/);
});

test('a truncated agent output says so instead of reporting an unexplained parse failure', async () => {
  const cwd = tempDir();

  const { result } = await runWithFakes({
    args: runArgs(['--issues', '1']),
    cwd,
    source: { getIssue: async (id) => issue(id) },
    agent: async () => ({ stdout: 'x'.repeat(10), stderr: '', code: 0, timedOut: false, truncated: true })
  });

  const runDir = path.join(cwd, '.sdd', 'bugfix-runs', fs.readdirSync(path.join(cwd, '.sdd', 'bugfix-runs'))[0]);
  const blocked = JSON.parse(fs.readFileSync(path.join(runDir, '1.json'), 'utf8'));

  assert.match(blocked.limitations[0], /agent output truncated at 10 MB/);
  assert.equal(result.exitCode, 1);
});

test('dry-run fails on an unsupported --agent instead of silently previewing', async () => {
  const cwd = tempDir();

  const { result } = await runWithFakes({
    args: ['--source', 'github', '--repo', 'acme/app', '--no-interactive', '--issues', '1', '--dry-run', '--agent', 'cursor'],
    cwd,
    source: { getIssue: async (id) => issue(id) },
    detectAgent: (options) => detectAgent(options)
  });

  assert.equal(result.exitCode, 2);
  assert.match(result.output, /not supported in v1/);
});

test('a corrupt agent metadata record is reported, not read as "not installed"', () => {
  const cwd = tempDir();
  fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(cwd, '.claude', 'sdd.json'), '{ not json', 'utf8');

  const report = [];
  findInstalledAgents(cwd, { report });

  assert.ok(report.some((entry) => entry.startsWith('claude (project): corrupt')), report.join(' | '));
  assert.ok(report.some((entry) => /sdd.json/.test(entry)));
});

test('git branch fallbacks report the underlying git error', () => {
  const git = createGit({
    run: (args) => ({
      status: 1,
      stdout: '',
      stderr: 'fatal: a branch named \'sdd/bugfix-1\' already exists',
      error: null
    })
  });

  assert.throws(
    () => git.createBranch('sdd/bugfix-1', 'origin/main'),
    /Unable to create branch sdd.bugfix-1 from origin.main: fatal: a branch named/
  );
  assert.throws(
    () => git.switchBranch('sdd/bugfix-1'),
    /Unable to switch to branch sdd.bugfix-1: fatal: a branch named/
  );
});
