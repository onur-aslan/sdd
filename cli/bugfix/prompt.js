export const MAX_PROMPT_CHARS = 50_000;
const DEFAULT_MAX_TURNS = 10;

const SOURCE_LABELS = {
  github: 'GitHub',
  gitlab: 'GitLab',
  jira: 'Jira'
};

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

function resolveSubject(subject, options = {}) {
  const issue = subject?.issue || subject;
  const maxTurns = subject?.maxTurns ?? options.maxTurns ?? DEFAULT_MAX_TURNS;

  return { issue, maxTurns };
}

function issueReference(issue) {
  const source = SOURCE_LABELS[issue?.source] || 'Issue';
  const title = String(issue?.title || '(no title)').replace(/\s+/g, ' ').trim();

  return `${source} issue #${issue?.id}: ${title}`;
}

// One-line summary of the prompt. The description is always read by the CLI
// (source readers) and embedded in the real prompt, so the preview only shows
// the command plus the issue title to stay short.
export function buildPromptPreview(subject, options = {}) {
  const { issue, maxTurns } = resolveSubject(subject, options);

  return `/bug-fix ${maxTurns} --output json — ${issueReference(issue)}`;
}

export function buildIssuePrompt(subject, options = {}) {
  const { issue, maxTurns } = resolveSubject(subject, options);
  const header = [
    `/bug-fix ${maxTurns} --output json`,
    '',
    `# Issue ${issue.id}: ${issue.title || '(no title)'}`,
    '',
    `- Source: ${issue.source}`,
    `- URL: ${issue.url || '(no url)'}`,
    `- Labels: ${issue.labels?.length ? issue.labels.join(', ') : '(none)'}`,
    ''
  ].join('\n');

  const budget = Math.max(1000, MAX_PROMPT_CHARS - header.length);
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

  const prompt = `${header}\n## Description\n\n${context}\n`;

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
