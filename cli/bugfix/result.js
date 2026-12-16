const STATUSES = new Set(['fixed', 'not_reproduced', 'unresolved', 'blocked']);

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

const MAX_PARSE_CHAR_FACTOR = 8;

function matchObjectSpans(source) {
  const spans = [];
  const stack = [];
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      stack.push({ start: index, parent: stack.length > 0 ? stack[stack.length - 1].start : null });
      continue;
    }

    if (char === '}') {
      const open = stack.pop();

      if (open) {
        spans.push({ start: open.start, end: index, parent: open.parent });
      }
    }
  }

  return spans;
}

// One linear pass finds every balanced "{...}" span. Only the outermost closed spans
// are parsed first, so a truncated or brace-heavy log cannot turn extraction into
// O(n^2); nested spans are a budgeted fallback for prose that wraps real JSON.
export function findJsonObjects(text) {
  const source = String(text || '');
  const candidates = matchObjectSpans(source).sort((left, right) => left.start - right.start);

  if (candidates.length === 0) {
    return [];
  }

  const closedStarts = new Set(candidates.map((entry) => entry.start));
  const outermostStarts = new Set(
    candidates
      .filter((entry) => entry.parent === null || !closedStarts.has(entry.parent))
      .map((entry) => entry.start)
  );
  const objects = [];
  let budget = source.length * MAX_PARSE_CHAR_FACTOR + 1_000;

  const attempt = (entry) => {
    const length = entry.end - entry.start + 1;

    if (length > budget) {
      return null;
    }

    budget -= length;

    try {
      const parsed = JSON.parse(source.slice(entry.start, entry.end + 1));

      return isObject(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  for (const entry of candidates) {
    if (!outermostStarts.has(entry.start)) {
      continue;
    }

    const parsed = attempt(entry);

    if (parsed) {
      objects.push(parsed);
    }
  }

  if (objects.length === 0) {
    for (const entry of candidates) {
      if (budget <= 0) {
        break;
      }

      if (outermostStarts.has(entry.start)) {
        continue;
      }

      const parsed = attempt(entry);

      if (parsed) {
        objects.push(parsed);
      }
    }
  }

  return objects;
}

export function extractJsonObject(text) {
  const objects = findJsonObjects(text);

  if (objects.length === 0) {
    return null;
  }

  const bugFixObjects = objects.filter((entry) => entry.skill === 'bug-fix');

  if (bugFixObjects.length > 0) {
    return bugFixObjects[bugFixObjects.length - 1];
  }

  return objects.length === 1 ? objects[0] : objects[objects.length - 1];
}

function isStringOrNull(value) {
  return typeof value === 'string' || value === null;
}

export function validateBugFixResult(value) {
  const errors = [];

  if (!isObject(value)) {
    return ['result is not an object'];
  }

  if (value.skill !== 'bug-fix') {
    errors.push('skill must be "bug-fix"');
  }

  if (!STATUSES.has(value.status)) {
    errors.push('status must be fixed, not_reproduced, unresolved, or blocked');
  }

  if (!Number.isInteger(value.max_turns) || value.max_turns <= 0) {
    errors.push('max_turns must be a positive integer');
  }

  if (!isObject(value.bug) || typeof value.bug.description !== 'string' || !isStringOrNull(value.bug.root_cause)) {
    errors.push('bug must include description and root_cause');
  }

  if (!isObject(value.reproduction)
    || typeof value.reproduction.reproduced !== 'boolean'
    || typeof value.reproduction.attempts !== 'number'
    || !Array.isArray(value.reproduction.evidence)) {
    errors.push('reproduction must include reproduced, attempts, and evidence');
  }

  if (!isObject(value.fix)
    || typeof value.fix.attempted !== 'boolean'
    || typeof value.fix.attempts !== 'number'
    || !isStringOrNull(value.fix.summary)
    || !Array.isArray(value.fix.files_changed)) {
    errors.push('fix must include attempted, attempts, summary, and files_changed');
  }

  if (!isObject(value.verification)
    || typeof value.verification.verified !== 'boolean'
    || !Array.isArray(value.verification.checks)) {
    errors.push('verification must include verified and checks');
  } else {
    for (const check of value.verification.checks) {
      if (!isObject(check)
        || typeof check.tool !== 'string'
        || typeof check.target !== 'string'
        || typeof check.passed !== 'boolean'
        || typeof check.details !== 'string') {
        errors.push('verification.checks entries must include tool, target, passed, and details');
        break;
      }
    }
  }

  if (!isObject(value.commit)
    || typeof value.commit.created !== 'boolean'
    || !isStringOrNull(value.commit.hash)
    || !isStringOrNull(value.commit.branch)
    || !isStringOrNull(value.commit.message)
    || !Array.isArray(value.commit.files)) {
    errors.push('commit must include created, hash, branch, message, and files');
  }

  if (!Array.isArray(value.unresolved_issues)) {
    errors.push('unresolved_issues must be an array');
  }

  if (!Array.isArray(value.limitations)) {
    errors.push('limitations must be an array');
  }

  return errors;
}

export function normalizeBugFixResult(value) {
  if (validateBugFixResult(value).length > 0) {
    return null;
  }

  return {
    skill: 'bug-fix',
    status: value.status,
    max_turns: value.max_turns,
    bug: {
      description: value.bug.description,
      root_cause: value.bug.root_cause
    },
    reproduction: {
      reproduced: value.reproduction.reproduced,
      attempts: value.reproduction.attempts,
      evidence: [...value.reproduction.evidence]
    },
    fix: {
      attempted: value.fix.attempted,
      attempts: value.fix.attempts,
      summary: value.fix.summary,
      files_changed: [...value.fix.files_changed]
    },
    verification: {
      verified: value.verification.verified,
      checks: value.verification.checks.map((entry) => ({
        tool: entry.tool,
        target: entry.target,
        passed: entry.passed,
        details: entry.details
      }))
    },
    commit: {
      created: value.commit.created,
      hash: value.commit.hash,
      branch: value.commit.branch,
      message: value.commit.message,
      files: [...value.commit.files]
    },
    unresolved_issues: [...value.unresolved_issues],
    limitations: [...value.limitations]
  };
}

export function createBlockedResult({ issue = {}, maxTurns = 10, reason }) {
  const description = issue.title
    ? `${issue.id ? `#${issue.id} ` : ''}${issue.title}`.trim()
    : (issue.id ? `#${issue.id}` : 'Unknown issue');

  return {
    skill: 'bug-fix',
    status: 'blocked',
    max_turns: maxTurns,
    bug: {
      description,
      root_cause: null
    },
    reproduction: {
      reproduced: false,
      attempts: 0,
      evidence: []
    },
    fix: {
      attempted: false,
      attempts: 0,
      summary: null,
      files_changed: []
    },
    verification: {
      verified: false,
      checks: []
    },
    commit: {
      created: false,
      hash: null,
      branch: null,
      message: null,
      files: []
    },
    unresolved_issues: [reason],
    limitations: [reason]
  };
}

export function parseAgentOutput(text, { maxTurns = 10, issue = {} } = {}) {
  const parsed = extractJsonObject(text);

  if (!parsed) {
    return createBlockedResult({
      issue,
      maxTurns,
      reason: 'The agent did not return a parseable bug-fix JSON object.'
    });
  }

  const errors = validateBugFixResult(parsed);

  if (errors.length > 0) {
    return createBlockedResult({
      issue,
      maxTurns,
      reason: `The agent returned an invalid bug-fix result: ${errors[0]}.`
    });
  }

  return normalizeBugFixResult(parsed);
}

export function makeRedactor(secrets = []) {
  const values = secrets.filter((value) => typeof value === 'string' && value.length >= 4);

  return (text) => {
    let output = String(text ?? '');

    for (const secret of values) {
      output = output.split(secret).join('[redacted]');
    }

    return output;
  };
}
