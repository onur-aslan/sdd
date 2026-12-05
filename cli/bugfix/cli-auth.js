import { cliErrorMessage, runCliCommand, runCliCommandSync } from './cli.js';

export function cliHost(baseUrl, fallback) {
  try {
    const url = new URL(String(baseUrl || fallback));
    return url.hostname || fallback;
  } catch {
    return fallback;
  }
}

export function cliDetails(source, config = {}) {
  if (source === 'github') {
    const host = cliHost(config.baseUrl, 'github.com');

    return {
      command: 'gh',
      host: ['api.github.com', 'www.github.com'].includes(host) ? 'github.com' : host,
      label: 'GitHub CLI'
    };
  }

  if (source === 'gitlab') {
    return {
      command: 'glab',
      host: cliHost(config.baseUrl, 'gitlab.com'),
      label: 'GitLab CLI'
    };
  }

  return null;
}

function unsupportedResult() {
  return {
    supported: false,
    command: null,
    host: null,
    label: null,
    installed: false,
    authenticated: false,
    message: 'This source does not use a provider CLI.'
  };
}

function authResult(details, result) {
  if (result.error?.code === 'ENOENT') {
    return {
      supported: true,
      command: details.command,
      host: details.host,
      label: details.label,
      installed: false,
      authenticated: false,
      message: `${details.label} (${details.command}) is not installed.`
    };
  }

  if (result.error) {
    return {
      supported: true,
      command: details.command,
      host: details.host,
      label: details.label,
      installed: true,
      authenticated: false,
      message: cliErrorMessage(result)
    };
  }

  if (result.timedOut) {
    return {
      supported: true,
      command: details.command,
      host: details.host,
      label: details.label,
      installed: true,
      authenticated: false,
      message: `${details.command} auth status timed out.`
    };
  }

  const authenticated = result.code === 0;

  return {
    supported: true,
    command: details.command,
    host: details.host,
    label: details.label,
    installed: true,
    authenticated,
    message: authenticated ? null : cliErrorMessage(result)
  };
}

export async function checkCliAuth({
  source,
  config = {},
  cwd = process.cwd(),
  env = process.env,
  spawnImpl = undefined,
  timeoutMs = 10_000
} = {}) {
  const details = cliDetails(source, config);

  if (!details) {
    return unsupportedResult();
  }

  const result = await runCliCommand(
    details.command,
    ['auth', 'status', '--hostname', details.host],
    { cwd, env, spawnImpl, timeoutMs }
  );

  return authResult(details, result);
}

export function checkCliAuthSync({
  source,
  config = {},
  cwd = process.cwd(),
  env = process.env,
  spawnImpl = undefined,
  timeoutMs = 10_000
} = {}) {
  const details = cliDetails(source, config);

  if (!details) {
    return unsupportedResult();
  }

  const result = runCliCommandSync(
    details.command,
    ['auth', 'status', '--hostname', details.host],
    { cwd, env, spawnImpl, timeoutMs }
  );

  return authResult(details, result);
}
