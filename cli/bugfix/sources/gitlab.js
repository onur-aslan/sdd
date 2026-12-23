import { requestJson } from '../http.js';
import { PreflightError } from '../errors.js';
import { LIST_PAGE_SIZE, MAX_LIST_PAGES, buildUrl, splitLabelList, toComment, trimBaseUrl } from './common.js';

export function gitlabApiBase(baseUrl = 'https://gitlab.com') {
  const trimmed = trimBaseUrl(baseUrl);

  return trimmed.endsWith('/api/v4') ? trimmed : `${trimmed}/api/v4`;
}

function normalizeState(state) {
  if (!state) {
    return null;
  }

  if (state === 'open') {
    return 'opened';
  }

  return state;
}

export function normalizeGitlabIssue(raw, { comments = [], baseUrl = 'https://gitlab.com' } = {}) {
  const id = String(raw.iid ?? raw.id ?? '');

  return {
    id,
    title: raw.title || '',
    body: raw.description || '',
    labels: Array.isArray(raw.labels) ? raw.labels.filter((label) => typeof label === 'string') : [],
    comments,
    url: raw.web_url || `${trimBaseUrl(baseUrl)}/issues/${id}`,
    source: 'gitlab'
  };
}

export function createGitlabSource({ config, token, fetchImpl = globalThis.fetch, sleep, now }) {
  if (!config.project) {
    throw new PreflightError('GitLab requires --project <group/project> or a saved gitlab.project value.');
  }

  const apiBase = gitlabApiBase(config.baseUrl);
  const projectId = encodeURIComponent(config.project);
  const headers = {
    'PRIVATE-TOKEN': token,
    'User-Agent': 'sdd-fix-bugs'
  };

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

  async function fetchLabels() {
    const labels = new Set();
    let page = 1;

    while (true) {
      const url = buildUrl(apiBase, `/projects/${projectId}/labels`, { per_page: 100, page });
      const payload = await request(url);

      if (!Array.isArray(payload) || payload.length === 0) {
        break;
      }

      for (const entry of payload) {
        const name = typeof entry === 'string' ? entry : entry?.name;

        if (name) {
          labels.add(name);
        }
      }

      if (payload.length < 100) {
        break;
      }

      page += 1;
    }

    return [...labels].sort((left, right) => left.localeCompare(right));
  }

  async function fetchComments(iid) {
    const comments = [];
    let page = 1;

    while (true) {
      const url = buildUrl(apiBase, `/projects/${projectId}/issues/${iid}/notes`, { per_page: 100, page, sort: 'asc' });
      const payload = await request(url);

      if (!Array.isArray(payload) || payload.length === 0) {
        break;
      }

      comments.push(...payload
        .filter((entry) => !entry.system)
        .map((entry) => toComment(entry.author?.name || entry.author?.username, entry.body, entry.created_at)));

      if (payload.length < 100) {
        break;
      }

      page += 1;
    }

    return comments;
  }

  return {
    id: 'gitlab',

    async listIssues({ labels = [], state = null, limit = null } = {}) {
      const normalizedState = normalizeState(state) || 'opened';
      const max = limit ? Math.min(limit, LIST_PAGE_SIZE * MAX_LIST_PAGES) : LIST_PAGE_SIZE * MAX_LIST_PAGES;
      const issues = [];

      for (let page = 1; page <= MAX_LIST_PAGES && issues.length < max; page += 1) {
        const url = buildUrl(apiBase, `/projects/${projectId}/issues`, {
          labels: splitLabelList(labels).join(','),
          // GitLab only accepts "opened" or "closed"; omitting state returns all.
          state: normalizedState === 'all' ? undefined : normalizedState,
          per_page: LIST_PAGE_SIZE,
          page
        });
        const payload = await request(url);

        if (!Array.isArray(payload) || payload.length === 0) {
          break;
        }

        for (const entry of payload) {
          if (issues.length >= max) {
            break;
          }

          issues.push(normalizeGitlabIssue(entry, { baseUrl: config.baseUrl }));
        }

        if (issues.length >= max || payload.length < LIST_PAGE_SIZE) {
          break;
        }
      }

      return issues.slice(0, max);
    },

    async listFilterOptions() {
      return {
        labels: await fetchLabels(),
        states: ['opened', 'closed', 'all']
      };
    },

    async getIssue(id) {
      const url = buildUrl(apiBase, `/projects/${projectId}/issues/${encodeURIComponent(id)}`);
      const raw = await request(url);
      const comments = await fetchComments(id);

      return normalizeGitlabIssue(raw, { comments, baseUrl: config.baseUrl });
    },

    async closeIssue(id) {
      const url = buildUrl(apiBase, `/projects/${projectId}/issues/${encodeURIComponent(id)}`);
      await request(url, {
        method: 'PUT',
        body: JSON.stringify({ state_event: 'close' })
      });
    }
  };
}
