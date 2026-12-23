import { spawnSync } from 'node:child_process';

import { PreflightError } from './errors.js';

export class GitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GitError';
  }
}

export function formatBranchStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');

  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function uniqueName(base, exists) {
  let candidate = base;
  let counter = 2;

  while (exists(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }

  return candidate;
}

export function parseRemoteUrl(value) {
  const input = typeof value === 'string' ? value.trim() : '';

  if (!input) {
    return null;
  }

  let host = '';
  let pathPart = '';

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    let url;

    try {
      url = new URL(input);
    } catch {
      return null;
    }

    if (!['http:', 'https:', 'ssh:', 'git:', 'git+ssh:'].includes(url.protocol)) {
      return null;
    }

    host = url.hostname;

    try {
      pathPart = decodeURIComponent(url.pathname || '');
    } catch {
      pathPart = url.pathname || '';
    }
  } else {
    const match = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(input);

    if (!match) {
      return null;
    }

    host = match[1];
    pathPart = match[2];
  }

  host = host.trim().toLowerCase();
  pathPart = pathPart
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');

  const segments = pathPart.split('/').filter(Boolean);

  if (!host || segments.length < 2) {
    return null;
  }

  let source = null;

  if (host.includes('github')) {
    source = 'github';
  } else if (host.includes('gitlab')) {
    source = 'gitlab';
  }

  const repositoryPath = segments.join('/');
  const target = source === 'github'
    ? segments.slice(0, 2).join('/')
    : repositoryPath;

  return {
    remote: input,
    host,
    source,
    target,
    path: repositoryPath
  };
}

export function nextBranchName(date = new Date(), existingNames = []) {
  const existing = new Set(existingNames);

  return uniqueName(`sdd/bugfix-${formatBranchStamp(date)}`, (candidate) => existing.has(candidate));
}

export function resolveBranchName({ requested = null, date = new Date(), exists = () => false } = {}) {
  const has = typeof exists === 'function'
    ? exists
    : (name) => Array.isArray(exists) && exists.includes(name);

  return requested || uniqueName(`sdd/bugfix-${formatBranchStamp(date)}`, has);
}

function isRuntimePath(filePath) {
  const normalized = filePath.replace(/\\/g, '/').replace(/^"|"$/g, '');

  return normalized === '.sdd/bugfix.json'
    || normalized.endsWith('/.sdd/bugfix.json')
    || normalized.startsWith('.sdd/bugfix-runs/')
    || normalized.includes('/.sdd/bugfix-runs/')
    || normalized === '.sdd/bugfix-runs'
    || normalized.endsWith('/.sdd/bugfix-runs');
}

export function createGit({ cwd = process.cwd(), run = null, spawnSyncImpl = null } = {}) {
  const execute = run || ((args, options = {}) => {
    const result = spawnSyncImpl
      ? spawnSyncImpl('git', args, { cwd, encoding: 'utf8', windowsHide: true })
      : spawnSync('git', args, {
        cwd,
        encoding: 'utf8',
        windowsHide: true,
        ...options
      });

    return {
      status: result.status,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      error: result.error || null
    };
  });

  const attempt = (args, options) => execute(args, options);

  const required = (args, message) => {
    const result = attempt(args);

    if (result.error || result.status !== 0) {
      throw new PreflightError(`${message}${result.stderr ? `: ${result.stderr.trim().split('\n')[0]}` : ''}`);
    }

    return result;
  };

  // Git reports the reason on stderr; a thrown PreflightError with only the operation name
  // leaves the caller guessing why the branch command failed.
  const gitDetail = (result) => {
    if (result?.error) {
      return `: ${result.error.message}`;
    }

    const firstLine = result?.stderr ? result.stderr.trim().split('\n').find(Boolean) : null;

    return firstLine ? `: ${firstLine}`.slice(0, 400) : '';
  };

  return {
    cwd,
    run: attempt,

    repositoryRoot() {
      const result = attempt(['rev-parse', '--show-toplevel']);

      if (result.error || result.status !== 0) {
        return null;
      }

      return result.stdout.trim();
    },

    remoteUrl(remote = 'origin') {
      const result = attempt(['remote', 'get-url', remote]);

      return !result.error && result.status === 0 && result.stdout.trim()
        ? result.stdout.trim()
        : null;
    },

    inferRepository(remote = 'origin') {
      const remoteUrl = this.remoteUrl(remote);

      return remoteUrl ? parseRemoteUrl(remoteUrl) : null;
    },

    isRepo() {
      const result = attempt(['rev-parse', '--is-inside-work-tree']);

      return !result.error && result.status === 0 && result.stdout.trim() === 'true';
    },

    isDirty() {
      const result = required(['status', '--porcelain', '--untracked-files=all'], 'Unable to read the Git working tree');
      const entries = result.stdout
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter(Boolean)
        .map((line) => line.slice(3).trim())
        .filter((filePath) => !isRuntimePath(filePath));

      return entries.length > 0;
    },

    stash() {
      const result = attempt(['stash', 'push', '--include-untracked', '-m', 'sdd fix-bugs: automatic stash']);

      if (result.error || result.status !== 0) {
        throw new PreflightError('Unable to stash the dirty working tree.');
      }

      return !/No local changes/i.test(result.stdout);
    },

    stashPop() {
      const result = attempt(['stash', 'pop']);

      if (result.error || result.status !== 0) {
        throw new GitError('Unable to restore the stashed working tree. Run "git stash pop" manually.');
      }

      return true;
    },

    fetch(remote, branch = null) {
      const remoteName = branch === null ? 'origin' : remote;
      const branchName = branch === null ? remote : branch;

      required(['fetch', remoteName, branchName], `Unable to fetch ${remoteName}/${branchName}`);
      return true;
    },

    remoteHead() {
      return this.resolveOriginHead();
    },

    remoteBranchExists(branch) {
      return this.verifyRef(`refs/remotes/origin/${branch}`) || this.verifyRef(`origin/${branch}`);
    },

    resolveOriginHead() {
      const symbolic = attempt(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);

      if (!symbolic.error && symbolic.status === 0 && symbolic.stdout.trim()) {
        return symbolic.stdout.trim().replace(/^origin\//, '');
      }

      const remote = attempt(['remote', 'show', 'origin']);

      if (!remote.error && remote.status === 0) {
        const match = /HEAD branch:\s*(\S+)/.exec(remote.stdout);

        if (match) {
          return match[1];
        }
      }

      for (const candidate of ['main', 'master']) {
        const ref = attempt(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${candidate}`]);

        if (!ref.error && ref.status === 0) {
          return candidate;
        }
      }

      const current = attempt(['rev-parse', '--abbrev-ref', 'HEAD']);

      if (!current.error && current.status === 0) {
        const name = current.stdout.trim();

        if (name && name !== 'HEAD') {
          return name;
        }
      }

      return 'main';
    },

    verifyRef(ref) {
      const result = attempt(['rev-parse', '--verify', '--quiet', ref]);

      return !result.error && result.status === 0;
    },

    listLocalBranches() {
      const result = attempt(['for-each-ref', '--format=%(refname:short)', 'refs/heads']);

      if (result.error || result.status !== 0) {
        return [];
      }

      return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    },

    listRemoteBranches() {
      const result = attempt(['for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin']);

      if (result.error || result.status !== 0) {
        return [];
      }

      return [...new Set(
        result.stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && line !== 'origin' && line !== 'origin/HEAD')
      )].sort((left, right) => left.localeCompare(right));
    },

    branchExists(name) {
      return this.verifyRef(`refs/heads/${name}`);
    },

    currentBranch() {
      const result = attempt(['rev-parse', '--abbrev-ref', 'HEAD']);

      return !result.error && result.status === 0 ? result.stdout.trim() : null;
    },

    createBranch(name, startRef) {
      const switched = attempt(['switch', '-c', name, startRef]);

      if (!switched.error && switched.status === 0) {
        return true;
      }

      const checkedOut = attempt(['checkout', '-b', name, startRef]);

      if (!checkedOut.error && checkedOut.status === 0) {
        return true;
      }

      // Both fallbacks failed, so the reason for the second attempt is the useful one: the first
      // usually just means this Git predates `git switch`.
      throw new PreflightError(`Unable to create branch ${name} from ${startRef}${gitDetail(checkedOut)}`);
    },

    switchCreate(name, startRef) {
      return this.createBranch(name, startRef);
    },

    switchBranch(name) {
      const switched = attempt(['switch', name]);

      if (!switched.error && switched.status === 0) {
        return true;
      }

      const checkedOut = attempt(['checkout', name]);

      if (!checkedOut.error && checkedOut.status === 0) {
        return true;
      }

      throw new PreflightError(`Unable to switch to branch ${name}${gitDetail(checkedOut)}`);
    },

    push(branch) {
      const result = attempt(['push', '-u', 'origin', branch]);

      if (result.error || result.status !== 0) {
        throw new GitError(`Unable to push ${branch} to origin${result.stderr ? `: ${result.stderr.trim().split('\n')[0]}` : ''}`);
      }

      return true;
    }
  };
}
