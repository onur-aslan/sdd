import { requestJson } from '../http.js';
import { PreflightError } from '../errors.js';
import { buildUrl, splitLabelList, toComment, trimBaseUrl } from './common.js';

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

  const request = (url) => requestJson(url, { fetchImpl, headers, sleep, now });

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
      const url = buildUrl(apiBase, `/projects/${projectId}/issues`, {
        labels: splitLabelList(labels).join(','),
        state: normalizeState(state) || 'opened',
        per_page: limit ? Math.min(limit, 100) : 100
      });
      const payload = await request(url);

      if (!Array.isArray(payload)) {
        return [];
      }

      return payload.map((entry) => normalizeGitlabIssue(entry, { baseUrl: config.baseUrl }));
    },

    async getIssue(id) {
      const url = buildUrl(apiBase, `/projects/${projectId}/issues/${encodeURIComponent(id)}`);
      const raw = await request(url);
      const comments = await fetchComments(id);

      return normalizeGitlabIssue(raw, { comments, baseUrl: config.baseUrl });
    }
  };
}
