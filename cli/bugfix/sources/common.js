import { PreflightError } from '../errors.js';

export function getCredential(env, tokenEnv, fallbackNames = []) {
  const names = [tokenEnv, ...fallbackNames].filter(Boolean);

  for (const name of names) {
    const value = env[name];

    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }

  throw new PreflightError(`Missing credential in environment variable ${names[0] || 'token'}.`);
}

export function trimBaseUrl(baseUrl) {
  return String(baseUrl || '').replace(/\/+$/, '');
}

// List endpoints are paged so a repository with more than one API page of issues
// is not silently truncated. The page cap keeps a pathological selection bounded.
export const LIST_PAGE_SIZE = 100;
export const MAX_LIST_PAGES = 50;

export function buildUrl(base, pathname, query = {}) {
  const url = new URL(`${trimBaseUrl(base)}${pathname}`);

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }

    if (Array.isArray(value)) {
      for (const entry of value) {
        url.searchParams.append(key, entry);
      }
      continue;
    }

    url.searchParams.set(key, String(value));
  }

  return url.toString();
}

export function splitLabelList(value) {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => splitLabelList(entry));
  }

  if (typeof value !== 'string') {
    return [];
  }

  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

export function toComment(author, body, createdAt) {
  return {
    author: author || 'unknown',
    body: typeof body === 'string' ? body : '',
    createdAt: createdAt || null
  };
}
