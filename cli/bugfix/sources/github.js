import { requestJson } from '../http.js';
import { PreflightError } from '../errors.js';
import { LIST_PAGE_SIZE, MAX_LIST_PAGES, buildUrl, splitLabelList, toComment, trimBaseUrl } from './common.js';

export function githubApiBase(baseUrl = 'https://github.com') {
  const trimmed = trimBaseUrl(baseUrl);
  const url = new URL(trimmed);
  const host = url.hostname.toLowerCase();

  if (host === 'github.com' || host === 'www.github.com' || host === 'api.github.com') {
    return 'https://api.github.com';
  }

  if (url.pathname.replace(/\/+$/, '').endsWith('/api/v3')) {
    return trimmed;
  }

  return `${trimmed}/api/v3`;
}

export function normalizeGithubIssue(raw, { comments = [], baseUrl = 'https://github.com' } = {}) {
  const id = String(raw.number ?? raw.id ?? '');

  return {
    id,
    title: raw.title || '',
    body: raw.body || '',
    labels: (raw.labels || []).map((label) => (typeof label === 'string' ? label : label.name)).filter(Boolean),
    comments,
    url: raw.html_url || `${trimBaseUrl(baseUrl)}/issues/${id}`,
    source: 'github'
  };
}

export function createGithubSource({ config, token, fetchImpl = globalThis.fetch, sleep, now }) {
  if (!config.repo) {
    throw new PreflightError('GitHub requires --repo <owner/repo> or a saved github.repo value.');
  }

  const apiBase = githubApiBase(config.baseUrl);
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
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
      const url = buildUrl(apiBase, `/repos/${config.repo}/labels`, { per_page: 100, page });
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

  async function fetchComments(number) {
    const comments = [];
    let page = 1;

    while (true) {
      const url = buildUrl(apiBase, `/repos/${config.repo}/issues/${number}/comments`, { per_page: 100, page });
      const payload = await request(url);

      if (!Array.isArray(payload) || payload.length === 0) {
        break;
      }

      comments.push(...payload.map((entry) => toComment(entry.user?.login, entry.body, entry.created_at)));

      if (payload.length < 100) {
        break;
      }

      page += 1;
    }

    return comments;
  }

  return {
    id: 'github',

    async listIssues({ labels = [], state = null, limit = null } = {}) {
      const max = limit ? Math.min(limit, LIST_PAGE_SIZE * MAX_LIST_PAGES) : LIST_PAGE_SIZE * MAX_LIST_PAGES;
      const issues = [];

      for (let page = 1; page <= MAX_LIST_PAGES && issues.length < max; page += 1) {
        const url = buildUrl(apiBase, `/repos/${config.repo}/issues`, {
          state: state || 'open',
          labels: splitLabelList(labels).join(','),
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

          if (!entry.pull_request) {
            issues.push(normalizeGithubIssue(entry, { baseUrl: config.baseUrl }));
          }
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
        states: ['open', 'closed', 'all']
      };
    },

    async getIssue(id) {
      const url = buildUrl(apiBase, `/repos/${config.repo}/issues/${encodeURIComponent(id)}`);
      const raw = await request(url);
      const comments = await fetchComments(id);

      return normalizeGithubIssue(raw, { comments, baseUrl: config.baseUrl });
    },

    async closeIssue(id) {
      const url = buildUrl(apiBase, `/repos/${config.repo}/issues/${encodeURIComponent(id)}`);
      await request(url, {
        method: 'PATCH',
        body: JSON.stringify({ state: 'closed', state_reason: 'completed' })
      });
    }
  };
}
