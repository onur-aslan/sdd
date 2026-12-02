import { ProviderError } from './errors.js';

export class HttpError extends ProviderError {
  constructor(message, options = {}) {
    super(message, options);
    this.name = 'HttpError';
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_RATE_LIMIT_RETRIES = 5;
const MAX_TRANSIENT_ATTEMPTS = 2;
const MAX_RETRY_WAIT_MS = 10 * 60_000;

export function defaultSleep(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function headerValue(headers, name) {
  if (!headers) {
    return null;
  }

  if (typeof headers.get === 'function') {
    return headers.get(name);
  }

  const lower = name.toLowerCase();

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      return value;
    }
  }

  return null;
}

export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const seconds = Number(value);

  if (Number.isFinite(seconds)) {
    return Math.max(0, Math.round(seconds * 1000));
  }

  const date = Date.parse(value);

  if (Number.isFinite(date)) {
    return Math.max(0, date - now);
  }

  return null;
}

async function readBody(response) {
  try {
    const text = await response.text();

    if (!text) {
      return null;
    }

    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  } catch {
    return null;
  }
}

function errorMessage(status, body) {
  if (body && typeof body === 'object') {
    const detail = body.message || body.error_description || body.error || body.msg;

    if (typeof detail === 'string' && detail.length > 0) {
      return `HTTP ${status}: ${detail.slice(0, 300)}`;
    }
  }

  if (typeof body === 'string' && body.trim().length > 0) {
    return `HTTP ${status}: ${body.trim().slice(0, 300)}`;
  }

  return `HTTP ${status}`;
}

// Performs a JSON request with the retry rules from the spec:
// - 429/403 wait for Retry-After (or the reset header) and retry
// - 5xx and network failures get at most two attempts
// - everything else fails immediately
export async function requestJson(url, {
  fetchImpl = globalThis.fetch,
  headers = {},
  method = 'GET',
  body = undefined,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  sleep = defaultSleep,
  now = () => Date.now(),
  rateLimitRetries = MAX_RATE_LIMIT_RETRIES,
  transientAttempts = MAX_TRANSIENT_ATTEMPTS,
  maxRetryWaitMs = MAX_RETRY_WAIT_MS
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new HttpError('No fetch implementation is available.');
  }

  let transientCount = 0;
  let rateLimitCount = 0;

  while (true) {
    let response;

    try {
      response = await fetchImpl(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      transientCount += 1;

      if (transientCount >= transientAttempts) {
        throw new HttpError(`Network request failed: ${error.message}`, { retryable: true });
      }

      continue;
    }

    if (response.status === 429 || response.status === 403) {
      const retryAfter = parseRetryAfter(headerValue(response.headers, 'retry-after'), now());
      const remaining = headerValue(response.headers, 'x-ratelimit-remaining');
      const reset = headerValue(response.headers, 'x-ratelimit-reset');
      let waitMs = retryAfter;

      if (waitMs === null && String(remaining) === '0' && reset) {
        const resetMs = Number(reset) * 1000;
        waitMs = Number.isFinite(resetMs) ? Math.max(0, resetMs - now()) : null;
      }

      if (waitMs !== null && rateLimitCount < rateLimitRetries) {
        rateLimitCount += 1;
        await sleep(Math.min(waitMs, maxRetryWaitMs));
        continue;
      }

      const rateBody = await readBody(response);
      throw new HttpError(errorMessage(response.status, rateBody), { status: response.status });
    }

    if (response.status >= 500) {
      transientCount += 1;

      if (transientCount < transientAttempts) {
        continue;
      }

      const bodyValue = await readBody(response);
      throw new HttpError(errorMessage(response.status, bodyValue), { status: response.status, retryable: true });
    }

    if (!response.ok) {
      const bodyValue = await readBody(response);
      throw new HttpError(errorMessage(response.status, bodyValue), { status: response.status });
    }

    return readBody(response);
  }
}
