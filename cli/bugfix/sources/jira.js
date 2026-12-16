import { requestJson } from '../http.js';
import { PreflightError, ProviderError } from '../errors.js';
import { LIST_PAGE_SIZE, MAX_LIST_PAGES, buildUrl, splitLabelList, toComment, trimBaseUrl } from './common.js';

export function jiraApiBase(baseUrl, apiVersion) {
  const trimmed = trimBaseUrl(baseUrl);
  const expected = `/rest/api/${apiVersion}`;

  return trimmed.endsWith(expected) ? trimmed : `${trimmed}${expected}`;
}

function textOfNode(node) {
  if (node === null || node === undefined) {
    return '';
  }

  if (typeof node === 'string') {
    return node;
  }

  if (Array.isArray(node)) {
    return node.map((entry) => textOfNode(entry)).join('');
  }

  if (typeof node !== 'object') {
    return String(node);
  }

  if (typeof node.text === 'string') {
    return node.text;
  }

  if (node.type === 'hardBreak') {
    return '\n';
  }

  if (node.type === 'mention') {
    return `@${node.attrs?.text || node.attrs?.displayName || ''}`;
  }

  if (node.type === 'emoji') {
    return node.attrs?.text || '';
  }

  const content = node.content ?? node.children ?? [];
  const text = textOfNode(content);

  if (node.type === 'listItem') {
    return `- ${text.trim()}\n`;
  }

  if (['paragraph', 'heading', 'blockquote', 'codeBlock'].includes(node.type)) {
    return `${text}\n`;
  }

  if (node.type === 'bulletList' || node.type === 'orderedList') {
    return `${text}\n`;
  }

  return text;
}

// Jira Cloud API v3 returns Atlassian Document Format objects; v2 and older self-hosted
// instances return plain strings. Both are flattened to readable text for the agent prompt.
export function adfToText(value) {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'string') {
    return value;
  }

  return textOfNode(value)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function appendJqlClause(jql, clause) {
  const orderBy = /\border\s+by\b/i.exec(jql);

  if (!orderBy) {
    return `(${jql}) AND ${clause}`;
  }

  const head = jql.slice(0, orderBy.index).trim();
  const tail = jql.slice(orderBy.index).trim();

  return `${head} AND ${clause} ${tail}`;
}

function buildJql({ jql, labels, state }) {
  const clauses = [];
  const labelList = splitLabelList(labels);
  const quoted = labelList.map((label) => `"${label.replace(/"/g, '\\"')}"`);

  if (quoted.length === 1) {
    clauses.push(`labels = ${quoted[0]}`);
  } else if (quoted.length > 1) {
    clauses.push(`labels in (${quoted.join(', ')})`);
  }

  if (state) {
    clauses.push(`status = "${String(state).replace(/"/g, '\\"')}"`);
  }

  if (!jql && clauses.length === 0) {
    throw new PreflightError('Jira requires --jql (or --label/--state to build a JQL query).');
  }

  let query = jql || '';

  for (const clause of clauses) {
    query = query ? appendJqlClause(query, clause) : clause;
  }

  return query;
}

export function normalizeJiraIssue(raw, { baseUrl, comments = [] } = {}) {
  const fields = raw.fields || {};
  const embeddedComments = fields.comment?.comments;

  return {
    id: String(raw.key ?? raw.id ?? ''),
    title: fields.summary || '',
    body: adfToText(fields.description),
    labels: Array.isArray(fields.labels) ? fields.labels.filter((label) => typeof label === 'string') : [],
    comments: comments.length > 0
      ? comments
      : (Array.isArray(embeddedComments)
        ? embeddedComments.map((entry) => toComment(entry.author?.displayName, adfToText(entry.body), entry.created))
        : []),
    url: `${trimBaseUrl(baseUrl)}/browse/${raw.key ?? raw.id ?? ''}`,
    source: 'jira'
  };
}

export function createJiraSource({ config, token, fetchImpl = globalThis.fetch, sleep, now }) {
  if (!config.baseUrl) {
    throw new PreflightError('Jira requires a baseUrl in .sdd/bugfix.json or SDD_BUGFIX_JIRA_BASE_URL.');
  }

  if (config.auth === 'basic' && !config.email) {
    throw new PreflightError('Jira basic auth requires JIRA_EMAIL (or jira.email in the config).');
  }

  const apiBase = jiraApiBase(config.baseUrl, config.apiVersion);
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'sdd-fix-bugs'
  };

  if (config.auth === 'bearer') {
    headers.Authorization = `Bearer ${token}`;
  } else {
    headers.Authorization = `Basic ${Buffer.from(`${config.email}:${token}`).toString('base64')}`;
  }

  const request = (url, options = {}) => requestJson(url, {
    fetchImpl,
    sleep,
    now,
    ...options,
    headers: {
      ...headers,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const fields = 'summary,description,labels,comment,status';

  async function fetchLabels() {
    const labels = new Set();
    let startAt = 0;

    while (true) {
      const payload = await request(buildUrl(apiBase, '/label', { startAt, maxResults: 100 }));
      const values = Array.isArray(payload?.values) ? payload.values : [];

      for (const entry of values) {
        const name = typeof entry === 'string' ? entry : entry?.name;

        if (name) {
          labels.add(name);
        }
      }

      startAt += values.length;

      if (
        values.length < 100
        || payload?.isLast === true
        || (Number.isInteger(payload?.total) && startAt >= payload.total)
      ) {
        break;
      }
    }

    return [...labels].sort((left, right) => left.localeCompare(right));
  }

  async function fetchStates() {
    const payload = await request(buildUrl(apiBase, '/status'));
    const states = new Set();

    if (Array.isArray(payload)) {
      for (const entry of payload) {
        const name = typeof entry === 'string' ? entry : entry?.name;

        if (name) {
          states.add(name);
        }
      }
    }

    return [...states].sort((left, right) => left.localeCompare(right));
  }

  async function search(jql, limit) {
    const max = limit ? Math.min(limit, LIST_PAGE_SIZE * MAX_LIST_PAGES) : LIST_PAGE_SIZE * MAX_LIST_PAGES;
    const issues = [];
    let startAt = 0;
    let nextPageToken = null;
    let tokenPaging = false;

    for (let page = 0; page < MAX_LIST_PAGES && issues.length < max; page += 1) {
      const pageSize = LIST_PAGE_SIZE;
      const params = { jql, maxResults: pageSize, fields };
      let payload;

      if (tokenPaging) {
        payload = await request(buildUrl(apiBase, '/search/jql', {
          ...params,
          nextPageToken: nextPageToken || undefined
        }));
      } else {
        try {
          payload = await request(buildUrl(apiBase, '/search', { ...params, startAt }));
        } catch (error) {
          if (error instanceof ProviderError && error.status === 410) {
            // /search was retired; retry the same page on /search/jql, which pages by token.
            tokenPaging = true;
            page -= 1;
            continue;
          }

          throw error;
        }
      }

      const pageIssues = Array.isArray(payload?.issues)
        ? payload.issues
        : (Array.isArray(payload?.values) ? payload.values : []);

      issues.push(...pageIssues);

      if (pageIssues.length === 0) {
        break;
      }

      if (tokenPaging) {
        nextPageToken = payload?.nextPageToken || null;

        if (!nextPageToken) {
          break;
        }

        continue;
      }

      startAt += pageIssues.length;

      const total = Number.isInteger(payload?.total) ? payload.total : null;

      if (pageIssues.length < pageSize || (total !== null && startAt >= total)) {
        break;
      }
    }

    return issues.slice(0, max);
  }

  return {
    id: 'jira',

    async listIssues({ labels = [], state = null, limit = null, jql = null } = {}) {
      const query = buildJql({ jql: jql || config.jql, labels, state });
      const issues = await search(query, limit);

      return issues.map((entry) => normalizeJiraIssue(entry, { baseUrl: config.baseUrl }));
    },

    async listFilterOptions() {
      const [labels, states] = await Promise.all([fetchLabels(), fetchStates()]);
      return { labels, states };
    },

    async getIssue(id) {
      const url = buildUrl(apiBase, `/issue/${encodeURIComponent(id)}`, { fields });
      const raw = await request(url);

      return normalizeJiraIssue(raw, { baseUrl: config.baseUrl });
    },

    async closeIssue(id) {
      const key = encodeURIComponent(id);
      const transitionsUrl = buildUrl(apiBase, `/issue/${key}/transitions`, { expand: 'transitions.fields' });
      const payload = await request(transitionsUrl);
      const transitions = Array.isArray(payload?.transitions) ? payload.transitions : [];
      const transition = transitions.find((entry) => entry?.to?.statusCategory?.key === 'done');

      if (!transition) {
        throw new PreflightError(`Jira issue ${id} has no transition to a done status.`);
      }

      const body = { transition: { id: String(transition.id) } };
      const allowedResolutions = transition.fields?.resolution?.allowedValues;

      if (Array.isArray(allowedResolutions) && allowedResolutions.length > 0) {
        body.fields = { resolution: { name: allowedResolutions[0].name } };
      }

      await request(buildUrl(apiBase, `/issue/${key}/transitions`), {
        method: 'POST',
        body: JSON.stringify(body)
      });
    }
  };
}
