import { cliDetails } from './cli-auth.js';
import { cliErrorMessage, parseCliHttpStatus, runCliCommand } from './cli.js';
import { ProviderError } from './errors.js';

function endpointFor(source, pathname) {
  let endpoint = pathname;

  if (source === 'github') {
    endpoint = endpoint.replace(/^\/api\/v3(?=\/|$)/, '');
  } else if (source === 'gitlab') {
    endpoint = endpoint.replace(/^\/api\/v4(?=\/|$)/, '');
  }

  return endpoint.replace(/^\/+/, '');
}

function responseLike(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get() {
        return null;
      }
    },
    async text() {
      return body;
    }
  };
}

export function createCliFetch({
  source,
  config = {},
  cwd = process.cwd(),
  env = process.env,
  spawnImpl = undefined,
  timeoutMs = 30_000,
  runCliImpl = runCliCommand
} = {}) {
  const details = cliDetails(source, config);

  if (!details) {
    throw new Error(`CLI transport is not available for source ${source}.`);
  }

  return async function cliFetch(url, init = {}) {
    const parsed = new URL(url);
    const endpoint = endpointFor(source, parsed.pathname);
    const method = String(init.method || 'GET').toUpperCase();
    const args = ['api', '--hostname', details.host, '--method', method, endpoint];

    for (const [key, value] of parsed.searchParams) {
      args.push('-f', `${key}=${value}`);
    }

    const result = await runCliImpl(details.command, args, {
      cwd,
      env,
      spawnImpl,
      timeoutMs
    });
    const httpStatus = parseCliHttpStatus(result.stderr);

    if (result.error && httpStatus === null) {
      throw new ProviderError(cliErrorMessage(result), { retryable: Boolean(result.timedOut) });
    }

    // A CLI failure with no parsable HTTP status used to become a fake 401: an auth error the
    // retry layer treats as terminal. Report it as a provider failure instead, flagged retryable
    // when the command only timed out.
    if (httpStatus === null && result.code !== 0) {
      throw new ProviderError(cliErrorMessage(result) || `The ${details.command} command failed.`, {
        retryable: Boolean(result.timedOut)
      });
    }

    const status = result.code === 0 ? 200 : (httpStatus || 502);
    const body = result.stdout || (status >= 400 ? result.stderr : '');

    return responseLike(status, body);
  };
}
