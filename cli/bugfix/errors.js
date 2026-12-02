export class PreflightError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PreflightError';
    this.exitCode = 2;
  }
}

export class ProviderError extends Error {
  constructor(message, { status = null, retryable = false } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.retryable = retryable;
  }
}

export class AgentError extends Error {
  constructor(message, { timedOut = false, code = null } = {}) {
    super(message);
    this.name = 'AgentError';
    this.timedOut = timedOut;
    this.code = code;
  }
}
