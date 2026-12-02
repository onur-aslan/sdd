import { PreflightError } from '../errors.js';
import { getCredential } from './common.js';
import { createGithubSource } from './github.js';
import { createGitlabSource } from './gitlab.js';
import { createJiraSource } from './jira.js';

export function createSource({ config, env = process.env, fetchImpl = globalThis.fetch, sleep, now }) {
  const options = { fetchImpl, sleep, now };

  if (config.source === 'github') {
    const token = getCredential(env, config.github.tokenEnv, ['GITHUB_TOKEN']);
    return createGithubSource({ config: config.github, token, ...options });
  }

  if (config.source === 'gitlab') {
    const token = getCredential(env, config.gitlab.tokenEnv, ['GITLAB_TOKEN']);
    return createGitlabSource({ config: config.gitlab, token, ...options });
  }

  if (config.source === 'jira') {
    const token = getCredential(env, config.jira.tokenEnv, ['JIRA_TOKEN']);
    return createJiraSource({ config: config.jira, token, ...options });
  }

  throw new PreflightError(`Unsupported source: ${config.source}`);
}
