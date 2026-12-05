import fs from 'node:fs';
import path from 'node:path';

import { sanitizeConfigForDisk } from './config.js';
import { PreflightError } from './errors.js';

export const SCHEDULED_LABEL = 'sdd-bug';
export const SCHEDULE_RELATIVE_PATH = path.join('.sdd', 'bugfix-schedule.json');
export const DAEMON_STATUS_RELATIVE_PATH = path.join('.sdd', 'bugfix-daemon.json');
export const DAEMON_STOP_RELATIVE_PATH = path.join('.sdd', 'bugfix-daemon.stop');
export const DAEMON_LOG_RELATIVE_PATH = path.join('.sdd', 'bugfix-daemon.log');
export const DAEMON_RUNS_RELATIVE_DIR = path.join('.sdd', 'bugfix-daemon-runs');
export const DEFAULT_DAEMON_STALE_MS = 20_000;
export const MAX_SCHEDULE_LOG_CHARS = 40_000;

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function atomicWriteJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

export function schedulePath(cwd = process.cwd()) {
  return path.resolve(cwd, SCHEDULE_RELATIVE_PATH);
}

export function daemonStatusPath(cwd = process.cwd()) {
  return path.resolve(cwd, DAEMON_STATUS_RELATIVE_PATH);
}

export function daemonStopPath(cwd = process.cwd()) {
  return path.resolve(cwd, DAEMON_STOP_RELATIVE_PATH);
}

export function daemonLogPath(cwd = process.cwd()) {
  return path.resolve(cwd, DAEMON_LOG_RELATIVE_PATH);
}

export function daemonRunLogDir(cwd = process.cwd()) {
  return path.resolve(cwd, DAEMON_RUNS_RELATIVE_DIR);
}

export function relativeForDisplay(cwd, file) {
  return path.relative(cwd, file).split(path.sep).join('/');
}

export function readSchedule(cwd = process.cwd()) {
  const file = schedulePath(cwd);

  if (!fs.existsSync(file)) {
    return {
      path: file,
      exists: false,
      invalid: false,
      schedule: null
    };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));

    if (!isObject(parsed)
      || typeof parsed.runAt !== 'string'
      || !['once', 'daily'].includes(parsed.repeat)
      || !isObject(parsed.config)) {
      return {
        path: file,
        exists: true,
        invalid: true,
        schedule: null
      };
    }

    return {
      path: file,
      exists: true,
      invalid: false,
      schedule: parsed
    };
  } catch {
    return {
      path: file,
      exists: true,
      invalid: true,
      schedule: null
    };
  }
}

export function normalizeSchedule(raw, now = new Date(), { allowPast = false } = {}) {
  if (!isObject(raw)) {
    throw new PreflightError('The schedule payload must be an object.');
  }

  const repeat = raw.repeat === 'daily' ? 'daily' : (raw.repeat === 'once' ? 'once' : null);

  if (!repeat) {
    throw new PreflightError('Schedule repeat must be "once" or "daily".');
  }

  const parsedDate = new Date(raw.runAt);

  if (Number.isNaN(parsedDate.getTime())) {
    throw new PreflightError('Schedule date and time must be valid.');
  }

  if (!isObject(raw.config)) {
    throw new PreflightError('Schedule settings are required.');
  }

  let runAt = parsedDate;

  if (repeat === 'daily') {
    if (runAt.getTime() <= now.getTime()) {
      runAt = nextDailyRunAt(runAt, now);
    }
  } else if (!allowPast && runAt.getTime() <= now.getTime()) {
    throw new PreflightError('Schedule date and time must be in the future.');
  }

  return {
    version: 1,
    runAt: runAt.toISOString(),
    repeat,
    config: scheduleConfigForDisk(raw.config),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now.toISOString(),
    updatedAt: now.toISOString()
  };
}

export function nextDailyRunAt(runAt, now = new Date()) {
  const next = new Date(runAt);

  if (Number.isNaN(next.getTime())) {
    throw new PreflightError('Schedule date and time must be valid.');
  }

  do {
    next.setDate(next.getDate() + 1);
  } while (next.getTime() <= now.getTime());

  return next;
}

export function scheduleConfigForDisk(config = {}) {
  const sanitized = sanitizeConfigForDisk({
    source: config.source,
    agent: config.agent,
    base: config.base,
    maxTurns: config.maxTurns,
    timeout: config.timeout,
    output: config.output,
    labels: [SCHEDULED_LABEL],
    state: config.state,
    jql: config.jql,
    issues: null,
    limit: config.limit,
    github: config.github,
    gitlab: config.gitlab,
    jira: config.jira,
    push: true,
    failFast: config.failFast,
    stash: config.stash
  });

  // Scheduled runs always load the current sdd-bug queue and push their fixes.
  sanitized.labels = [SCHEDULED_LABEL];
  sanitized.issues = null;
  sanitized.push = true;

  return sanitized;
}

export function writeSchedule(value, cwd = process.cwd()) {
  const file = schedulePath(cwd);
  atomicWriteJson(file, value);
  return file;
}

export function clearSchedule(cwd = process.cwd()) {
  const file = schedulePath(cwd);

  try {
    fs.rmSync(file, { force: true });
  } catch {
    // A missing schedule is already cleared.
  }

  return file;
}

export function readDaemonStatus(cwd = process.cwd(), now = new Date(), staleMs = DEFAULT_DAEMON_STALE_MS) {
  const file = daemonStatusPath(cwd);

  if (!fs.existsSync(file)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));

    if (!isObject(parsed)) {
      return null;
    }

    const heartbeat = new Date(parsed.heartbeatAt || parsed.updatedAt || 0);
    const fresh = Number.isFinite(heartbeat.getTime())
      && now.getTime() - heartbeat.getTime() <= staleMs;

    return {
      ...parsed,
      running: Boolean(parsed.running && fresh)
    };
  } catch {
    return null;
  }
}

export function writeDaemonStatus(value, cwd = process.cwd()) {
  const file = daemonStatusPath(cwd);
  atomicWriteJson(file, value);
  return file;
}

export function clearDaemonStop(cwd = process.cwd()) {
  try {
    fs.rmSync(daemonStopPath(cwd), { force: true });
  } catch {
    // Nothing to clear.
  }
}

export function requestDaemonStop(cwd = process.cwd()) {
  const file = daemonStopPath(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${new Date().toISOString()}\n`, 'utf8');
  return file;
}

export function daemonStopRequested(cwd = process.cwd()) {
  return fs.existsSync(daemonStopPath(cwd));
}

export function readLogTail(cwd = process.cwd(), relativePath = null, maxChars = MAX_SCHEDULE_LOG_CHARS) {
  if (!relativePath) {
    return null;
  }

  const file = path.resolve(cwd, relativePath);
  const relative = path.relative(cwd, file);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }

  try {
    const content = fs.readFileSync(file, 'utf8');
    const truncated = content.length > maxChars;

    return {
      path: relative.split(path.sep).join('/'),
      text: truncated ? content.slice(-maxChars) : content,
      truncated
    };
  } catch {
    return null;
  }
}

export function daemonStatusSummary(cwd = process.cwd(), now = new Date()) {
  const status = readDaemonStatus(cwd, now);

  if (!status) {
    return { running: false, status: null };
  }

  return {
    running: status.running,
    status
  };
}
