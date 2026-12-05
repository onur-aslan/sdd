import { PreflightError } from '../errors.js';
import { checkCliAuthSync } from '../cli-auth.js';
import { createCliFetch } from '../cli-fetch.js';
import { getCredential } from './common.js';
import { createGithubSource } from './github.js';
import { createGitlabSource } from './gitlab.js';
import { createJiraSource } from './jira.js';

function findCredential(env, tokenEnv, fallbackNames = []) {
  const names = [tokenEnv, ...fallbackNames].filter(Boolean);

  for (const name of names) {
    const value = env[name];

    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }

  return null;
}

function cliFailureMessage(source, auth) {
  const command = source === 'github' ? 'gh' : 'glab';
  const label = source === 'github' ? 'GitHub' : 'GitLab';
  const fallback = source === 'github' ? 'GITHUB_TOKEN' : 'GITLAB_TOKEN';
  const host = auth?.host ? ` for ${auth.host}` : '';

  if (!auth?.installed) {
    return `${label} CLI (${command}) is not installed. Install it and run "${command} auth login", or set ${fallback} for CI.`;
  }

  return `${label} CLI (${command}) is not authenticated${host}. Run "${command} auth login", or set ${fallback} for CI.`;
}

function cliFetchFor(source, { config, cwd, env, spawnImpl, cliFetchFactory }) {
  return cliFetchFactory({
    source,
    config: source === 'github' ? config.github : config.gitlab,
    cwd,
    env,
    spawnImpl
  });
}

export function createSource({
  config,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep,
  now,
  cwd = process.cwd(),
  platform = process.platform,
  spawnImpl = undefined,
  cliAuthFn = checkCliAuthSync,
  cliFetchFactory = createCliFetch
} = {}) {
  const options = { fetchImpl, sleep, now };
  const canTryCli = fetchImpl === globalThis.fetch;

  if (config.source === 'github') {
    let token = findCredential(env, config.github.tokenEnv, ['GITHUB_TOKEN', 'GH_TOKEN']);

    if (canTryCli) {
      const auth = cliAuthFn({
        source: 'github',
        config: config.github,
        cwd,
        env,
        platform,
        spawnImpl
      });

      if (auth.authenticated) {
        return createGithubSource({
          config: config.github,
          token: 'cli',
          ...options,
          fetchImpl: cliFetchFor('github', { config, cwd, env, spawnImpl, cliFetchFactory })
        });
      }

      if (!token) {
        throw new PreflightError(cliFailureMessage('github', auth));
      }
    }

    token = token || getCredential(env, config.github.tokenEnv, ['GITHUB_TOKEN', 'GH_TOKEN']);

    return createGithubSource({ config: config.github, token, ...options });
  }

  if (config.source === 'gitlab') {
    let token = findCredential(env, config.gitlab.tokenEnv, ['GITLAB_TOKEN', 'GLAB_TOKEN']);

    if (canTryCli) {
      const auth = cliAuthFn({
        source: 'gitlab',
        config: config.gitlab,
        cwd,
        env,
        platform,
        spawnImpl
      });

      if (auth.authenticated) {
        return createGitlabSource({
          config: config.gitlab,
          token: 'cli',
          ...options,
          fetchImpl: cliFetchFor('gitlab', { config, cwd, env, spawnImpl, cliFetchFactory })
        });
      }

      if (!token) {
        throw new PreflightError(cliFailureMessage('gitlab', auth));
      }
    }

    token = token || getCredential(env, config.gitlab.tokenEnv, ['GITLAB_TOKEN', 'GLAB_TOKEN']);

    return createGitlabSource({ config: config.gitlab, token, ...options });
  }

  if (config.source === 'jira') {
    const token = getCredential(env, config.jira.tokenEnv, ['JIRA_TOKEN']);
    return createJiraSource({ config: config.jira, token, ...options });
  }

  throw new PreflightError(`Unsupported source: ${config.source}`);
}
