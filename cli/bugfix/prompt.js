export const MAX_PROMPT_CHARS = 50_000;

export function sanitizeFileName(id) {
  const safe = String(id).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');

  return safe || 'issue';
}

function truncate(value, limit, marker = '\n...[context truncated]') {
  if (typeof value !== 'string' || value.length <= limit) {
    return value || '';
  }

  if (limit <= marker.length) {
    return value.slice(0, Math.max(0, limit));
  }

  return `${value.slice(0, limit - marker.length)}${marker}`;
}

export function buildIssuePrompt(subject, options = {}) {
  const issue = subject?.issue || subject;
  const maxTurns = subject?.issue ? (subject.maxTurns ?? 10) : (options.maxTurns ?? 10);
  const branch = subject?.issue ? (subject.branch ?? null) : (options.branch ?? null);
  const header = [
    '# Bug fix task',
    '',
    'You are running headlessly for a single bug. Work on this bug only and do not ask questions.',
    branch ? `The batch branch is \`${branch}\`; do not push.` : 'Do not push.',
    '',
    `Required: invoke the \`bug-fix\` skill with max_turns = ${maxTurns} and \`--output json\` (for example \`/bug-fix ${maxTurns} --output json\`).`,
    'Read `sdd/skills/bug-fix/references/json-output.md` from the installed skill before composing the result.',
    'Return exactly one JSON object that matches that schema, with no prose and no Markdown fences.',
    'Commit only a verified fix, only when the status is `fixed`, using a `fix: <summary>` message.',
    '',
    `## Issue ${issue.id}`,
    '',
    `- Source: ${issue.source}`,
    `- Title: ${issue.title || '(no title)'}`,
    `- URL: ${issue.url || '(no url)'}`,
    `- Labels: ${issue.labels?.length ? issue.labels.join(', ') : '(none)'}`,
    ''
  ].join('\n');

  const footer = [
    '',
    '## Rules',
    '',
    '- Reproduce the bug before changing code; use tests, logs, or the running application as appropriate.',
    '- Never weaken, skip, or delete tests to make them pass.',
    '- Apply the smallest effective fix and verify it without regression.',
    '- If the bug cannot be reproduced or fixed within the attempt limit, return the matching status with evidence.',
    '- Never include tokens, credentials, or full log dumps in the result.',
    '- Do not create pull requests or merge requests, and do not push.',
    ''
  ].join('\n');

  const headerLength = header.length + footer.length;
  const budget = Math.max(1000, MAX_PROMPT_CHARS - headerLength);
  const body = issue.body && issue.body.trim().length > 0 ? issue.body : '(no description)';
  const comments = Array.isArray(issue.comments) ? issue.comments : [];
  const bodyBudget = Math.min(body.length, Math.max(500, Math.floor(budget * 0.6)));
  let context = truncate(body, bodyBudget);
  let remaining = budget - context.length;
  const commentChunks = [];

  if (comments.length > 0) {
    const heading = '\n\n### Comments\n\n';
    remaining -= heading.length;

    for (const comment of comments) {
      const chunk = `**${comment.author || 'unknown'}**${comment.createdAt ? ` (${comment.createdAt})` : ''}\n\n${comment.body || ''}\n\n`;

      if (chunk.length > remaining) {
        if (remaining > 0) {
          commentChunks.push(truncate(chunk, remaining));
        }
        break;
      }

      commentChunks.push(chunk);
      remaining -= chunk.length;
    }

    context += `\n\n### Comments${commentChunks.length < comments.length ? ` (${commentChunks.length}/${comments.length} shown)` : ''}\n\n${commentChunks.join('')}`;
  }

  const prompt = `${header}## Description\n\n${context}${footer}`;

  return prompt.length > MAX_PROMPT_CHARS
    ? `${prompt.slice(0, MAX_PROMPT_CHARS - 20)}\n...[truncated]\n`
    : prompt;
}

export function promptFileName(issueId) {
  return `${sanitizeFileName(issueId)}.prompt.md`;
}

export function resultFileName(issueId) {
  return `${sanitizeFileName(issueId)}.json`;
}
