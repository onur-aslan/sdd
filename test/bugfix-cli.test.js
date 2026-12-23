import { EventEmitter } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';

import { checkCliAuth } from '../cli/bugfix/cli-auth.js';
import { createCliFetch } from '../cli/bugfix/cli-fetch.js';
import { createSource } from '../cli/bugfix/sources/index.js';

function fakeSpawn({ code = 0, stdout = '', stderr = '', error = null } = {}) {
  return (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    child.command = command;
    child.args = args;
    child.options = options;

    queueMicrotask(() => {
      if (stdout) {
        child.stdout.emit('data', Buffer.from(stdout));
      }
      if (stderr) {
        child.stderr.emit('data', Buffer.from(stderr));
      }
      if (error) {
        child.emit('error', error);
        return;
      }
      child.emit('close', code);
    });

    return child;
  };
}

function githubConfig(overrides = {}) {
  return {
    source: 'github',
    github: {
      baseUrl: 'https://github.com',
      repo: 'acme/app',
      tokenEnv: 'GITHUB_TOKEN',
      ...overrides
    },
    gitlab: {
      baseUrl: 'https://gitlab.com',
      project: 'group/app',
      tokenEnv: 'GITLAB_TOKEN'
    },
    jira: {
      baseUrl: 'https://acme.atlassian.net',
      email: 'dev@example.com',
      tokenEnv: 'JIRA_TOKEN',
      auth: 'basic',
      apiVersion: '3'
    }
  };
}

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    async text() {
      return JSON.stringify(payload);
    }
  };
}

test('checkCliAuth reports installed, authenticated, and missing CLI states', async () => {
  const authenticated = await checkCliAuth({
    source: 'github',
    config: { baseUrl: 'https://github.com' },
    env: {},
    spawnImpl: fakeSpawn({ code: 0, stdout: 'Logged in to github.com' })
  });

  assert.equal(authenticated.installed, true);
  assert.equal(authenticated.authenticated, true);
  assert.equal(authenticated.host, 'github.com');

  const loggedOut = await checkCliAuth({
    source: 'gitlab',
    config: { baseUrl: 'https://gitlab.com' },
    env: {},
    spawnImpl: fakeSpawn({ code: 1, stderr: 'not logged in' })
  });

  assert.equal(loggedOut.installed, true);
  assert.equal(loggedOut.authenticated, false);
  assert.match(loggedOut.message, /not logged in/);

  const missing = await checkCliAuth({
    source: 'github',
    config: { baseUrl: 'https://github.com' },
    env: {},
    spawnImpl: fakeSpawn({
      error: Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' })
    })
  });

  assert.equal(missing.installed, false);
  assert.equal(missing.authenticated, false);
});

test('createCliFetch maps provider URLs and query parameters to gh/glab api', async () => {
  const calls = [];
  const githubFetch = createCliFetch({
    source: 'github',
    config: { baseUrl: 'https://github.com' },
    env: {},
    runCliImpl: async (command, args, options) => {
      calls.push({ command, args, options });
      return { code: 0, stdout: '[]', stderr: '', timedOut: false };
    }
  });
  const githubResponse = await githubFetch(
    'https://api.github.com/repos/acme/app/issues?state=open&labels=bug%2Cui',
    { method: 'GET' }
  );

  assert.equal(githubResponse.status, 200);
  assert.equal(await githubResponse.text(), '[]');
  assert.equal(calls[0].command, 'gh');
  assert.deepEqual(calls[0].args, [
    'api',
    '--hostname',
    'github.com',
    '--method',
    'GET',
    'repos/acme/app/issues',
    '-f',
    'state=open',
    '-f',
    'labels=bug,ui'
  ]);

  const gitlabFetch = createCliFetch({
    source: 'gitlab',
    config: { baseUrl: 'https://gitlab.com' },
    env: {},
    runCliImpl: async (command, args) => {
      calls.push({ command, args });
      return { code: 1, stdout: '{"message":"404 Project Not Found"}', stderr: 'glab: 404 Not Found (HTTP 404)', timedOut: false };
    }
  });
  const gitlabResponse = await gitlabFetch(
    'https://gitlab.com/api/v4/projects/group%2Fapp/issues?state=opened&per_page=100',
    { method: 'GET' }
  );

  assert.equal(calls[1].command, 'glab');
  assert.deepEqual(calls[1].args, [
    'api',
    '--hostname',
    'gitlab.com',
    '--method',
    'GET',
    'projects/group%2Fapp/issues',
    '-f',
    'state=opened',
    '-f',
    'per_page=100'
  ]);
  assert.equal(gitlabResponse.status, 404);
  assert.equal(await gitlabResponse.text(), '{"message":"404 Project Not Found"}');
});

test('createSource uses the provider CLI when no token is set', async () => {
  const authCalls = [];
  const cliFetch = async () => jsonResponse([{
    number: 7,
    title: 'Checkout fails',
    body: 'body',
    labels: [{ name: 'bug' }],
    html_url: 'https://github.com/acme/app/issues/7'
  }]);
  const source = await createSource({
    config: githubConfig(),
    env: {},
    fetchImpl: globalThis.fetch,
    cliAuthFn: (input) => {
      authCalls.push(input);
      return {
        supported: true,
        command: 'gh',
        host: 'github.com',
        installed: true,
        authenticated: true,
        message: null
      };
    },
    cliFetchFactory: () => cliFetch
  });
  const issues = await source.listIssues({ labels: ['bug'] });

  assert.equal(authCalls.length, 1);
  assert.equal(authCalls[0].source, 'github');
  assert.equal(issues[0].id, '7');
  assert.equal(issues[0].source, 'github');
});

test('createSource keeps token-based HTTP as a fallback and for injected fetch clients', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse([{
      number: 9,
      title: 'Token path',
      body: 'body',
      labels: [],
      html_url: 'https://github.com/acme/app/issues/9'
    }]);
  };
  const source = await createSource({
    config: githubConfig(),
    env: { GITHUB_TOKEN: 'secret' },
    fetchImpl,
    cliAuthFn: () => {
      throw new Error('CLI should not be checked when a custom fetch is injected.');
    }
  });
  const issues = await source.listIssues();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret');
  assert.equal(issues[0].id, '9');
});

test('createSource fails clearly when neither a token nor CLI auth is available', () => {
  assert.throws(
    () => createSource({
      config: githubConfig(),
      env: {},
      fetchImpl: globalThis.fetch,
      cliAuthFn: () => ({
        supported: true,
        command: 'gh',
        host: 'github.com',
        installed: true,
        authenticated: false,
        message: 'not logged in'
      })
    }),
    /GitHub CLI \(gh\) is not authenticated/
  );
});

test('checkCliAuth separates a broken check from a logged-out session', async () => {
  const broken = await checkCliAuth({
    source: 'github',
    config: { baseUrl: 'https://github.com' },
    env: {},
    spawnImpl: fakeSpawn({
      error: Object.assign(new Error('spawn gh EACCES'), { code: 'EACCES' })
    })
  });

  assert.equal(broken.installed, true);
  assert.equal(broken.authenticated, false);
  assert.equal(broken.checkFailed, true);
  assert.match(broken.message, /Could not check gh auth status: spawn gh EACCES/);
  assert.doesNotMatch(broken.message, /not authenticated/);

  const timedOut = await checkCliAuth({
    source: 'gitlab',
    config: { baseUrl: 'https://gitlab.com' },
    env: {},
    spawnImpl: fakeSpawn({ error: Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }) })
  });

  assert.equal(timedOut.checkFailed, true);
  assert.match(timedOut.message, /Could not check glab auth status/);
});

test('createCliFetch reports CLI failures as provider errors instead of a fake 401', async () => {
  const githubFetch = createCliFetch({
    source: 'github',
    config: { baseUrl: 'https://github.com' },
    env: {},
    runCliImpl: async () => ({ code: 1, stdout: '', stderr: 'network is unreachable', timedOut: true })
  });

  await assert.rejects(
    githubFetch('https://api.github.com/repos/acme/app/issues'),
    (error) => {
      assert.equal(error.name, 'ProviderError');
      assert.match(error.message, /network is unreachable/);
      assert.equal(error.retryable, true);
      return true;
    }
  );

  const quietFailure = createCliFetch({
    source: 'github',
    config: { baseUrl: 'https://github.com' },
    env: {},
    runCliImpl: async () => ({ code: 1, stdout: '', stderr: '', timedOut: false })
  });

  await assert.rejects(
    quietFailure('https://api.github.com/repos/acme/app/issues'),
    (error) => {
      assert.equal(error.name, 'ProviderError');
      assert.equal(error.retryable, false);
      return true;
    }
  );
});

test('createSource surfaces the reason the provider CLI was not used', () => {
  const checked = createSource({
    config: githubConfig(),
    env: { GITHUB_TOKEN: 'secret' },
    fetchImpl: globalThis.fetch,
    cliAuthFn: () => ({
      supported: true,
      command: 'gh',
      host: 'github.com',
      installed: true,
      authenticated: false,
      checkFailed: true,
      message: 'Could not check gh auth status: EACCES'
    })
  });

  assert.match(checked.authWarning, /Could not use the GitHub CLI .gh.: Could not check gh auth status: EACCES/);
  assert.match(checked.authWarning, /Using GITHUB_TOKEN/);

  const loggedOut = createSource({
    config: githubConfig(),
    env: { GITHUB_TOKEN: 'secret' },
    fetchImpl: globalThis.fetch,
    cliAuthFn: () => ({
      supported: true,
      command: 'gh',
      host: 'github.com',
      installed: true,
      authenticated: false,
      message: 'not logged in'
    })
  });

  assert.match(loggedOut.authWarning, /was not used: not logged in/);
  assert.match(loggedOut.authWarning, /Using GITHUB_TOKEN/);

  const authenticated = createSource({
    config: githubConfig(),
    env: {},
    fetchImpl: globalThis.fetch,
    cliAuthFn: () => ({
      supported: true,
      command: 'gh',
      host: 'github.com',
      installed: true,
      authenticated: true,
      message: null
    }),
    cliFetchFactory: () => async () => jsonResponse([])
  });

  assert.equal(authenticated.authWarning, null);
});
