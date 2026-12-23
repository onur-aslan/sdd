import fs from 'node:fs';
import path from 'node:path';

import { CONFIG_RELATIVE_PATH } from './config.js';
import { PreflightError } from './errors.js';
import { makeRedactor } from './result.js';
import {
  DEFAULT_DAEMON_STALE_MS,
  SCHEDULED_LABEL,
  SCHEDULE_RELATIVE_PATH,
  clearDaemonStop,
  clearSchedule,
  daemonLogPath,
  daemonRunLogDir,
  daemonStopRequested,
  nextDailyRunAt,
  readDaemonStatus,
  readSchedule,
  relativeForDisplay,
  writeDaemonStatus,
  writeSchedule
} from './schedule.js';

const POLL_MS = 1_000;
const HEARTBEAT_MS = 5_000;
const MISSED_GRACE_MS = 60 * 60 * 1_000;

function defaultSleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-');
}

function appendFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, String(value), 'utf8');
}

function collectSecrets(env, config = {}) {
  const names = [
    config.github?.tokenEnv,
    config.gitlab?.tokenEnv,
    config.jira?.tokenEnv,
    'GITHUB_TOKEN',
    'GH_TOKEN',
    'GITLAB_TOKEN',
    'GLAB_TOKEN',
    'JIRA_TOKEN'
  ].filter(Boolean);

  return [...new Set(names.map((name) => env[name]).filter((value) => typeof value === 'string' && value.length > 0))];
}

function uniqueLogPath(cwd, date) {
  const directory = daemonRunLogDir(cwd);
  fs.mkdirSync(directory, { recursive: true });
  const base = path.join(directory, `${stamp(date)}.log`);
  let candidate = base;
  let counter = 2;

  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${stamp(date)}-${counter}.log`);
    counter += 1;
  }

  return candidate;
}

function daemonConfig(config, cwd) {
  return {
    ...config,
    cwd,
    labels: [SCHEDULED_LABEL],
    issues: null,
    push: true,
    dryRun: false,
    noInteractive: true,
    noSave: true,
    resume: null,
    branch: null,
    configPath: path.resolve(cwd, CONFIG_RELATIVE_PATH),
    configInvalid: false
  };
}

export async function runDaemon({
  cwd = process.cwd(),
  env = process.env,
  now = () => new Date(),
  sleep = defaultSleep,
  fetchImpl = globalThis.fetch,
  gitFactory = undefined,
  sourceFactory = undefined,
  detectAgentFn = undefined,
  runAgentFn = undefined,
  platform = process.platform,
  spawnImpl = undefined,
  runFixBugsFn = null,
  signal = null,
  output = null,
  staleMs = DEFAULT_DAEMON_STALE_MS
} = {}) {
  const current = readDaemonStatus(cwd, now(), staleMs);

  if (current?.running) {
    throw new PreflightError('A fix-bugs daemon is already running in this repository.');
  }

  const executeRun = runFixBugsFn || (await import('./runner.js')).runFixBugs;
  const daemonLog = daemonLogPath(cwd);
  const startedAt = now().toISOString();
  let activeController = null;
  let stopRequested = false;
  let finalMessage = 'Daemon stopped.';

  const log = (line) => {
    const value = `${line}\n`;
    appendFile(daemonLog, value);
    output?.write?.(value);
  };

  let status = {
    version: 1,
    pid: process.pid,
    startedAt,
    heartbeatAt: startedAt,
    updatedAt: startedAt,
    running: true,
    jobRunning: false,
    schedulePath: relativeForDisplay(cwd, path.resolve(cwd, SCHEDULE_RELATIVE_PATH)),
    nextRunAt: null,
    message: 'waiting',
    lastRun: null
  };

  const updateStatus = (patch = {}) => {
    const timestamp = now().toISOString();
    status = {
      ...status,
      ...patch,
      heartbeatAt: timestamp,
      updatedAt: timestamp
    };
    writeDaemonStatus(status, cwd);
  };

  const heartbeat = setInterval(() => {
    try {
      updateStatus();
    } catch (error) {
      // The repository may have been removed while the daemon was running; the status file is
      // best-effort, but the reason must still reach the log instead of becoming staleness.
      try {
        log(`[sdd] heartbeat update failed: ${error.message}`);
      } catch {
        // Nothing else can be done if the log is unwritable too.
      }
    }
  }, Math.max(1_000, HEARTBEAT_MS));

  const stopWatcher = setInterval(() => {
    if (daemonStopRequested(cwd)) {
      stopRequested = true;
      activeController?.abort();
    }
  }, 1_000);

  heartbeat.unref?.();
  stopWatcher.unref?.();

  const onAbort = () => {
    stopRequested = true;
    activeController?.abort();
  };

  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  clearDaemonStop(cwd);
  updateStatus();
  log(`[sdd] daemon started (pid ${process.pid})`);

  try {
    while (!stopRequested) {
      if (daemonStopRequested(cwd)) {
        stopRequested = true;
        break;
      }

      const state = readSchedule(cwd);

      if (!state.exists) {
        updateStatus({ message: 'no schedule', nextRunAt: null, jobRunning: false });
        finalMessage = 'No schedule found; daemon stopped.';
        log('[sdd] no schedule found; stopping daemon');
        break;
      }

      if (state.invalid) {
        updateStatus({ message: 'invalid schedule', nextRunAt: null, jobRunning: false });
        await sleep(POLL_MS);
        continue;
      }

      const schedule = state.schedule;
      const runAt = new Date(schedule.runAt);

      if (Number.isNaN(runAt.getTime())) {
        updateStatus({ message: 'invalid schedule time', nextRunAt: null, jobRunning: false });
        await sleep(POLL_MS);
        continue;
      }

      const nowDate = now();
      const due = runAt.getTime();

      if (due > nowDate.getTime()) {
        updateStatus({
          message: 'waiting',
          jobRunning: false,
          nextRunAt: schedule.runAt
        });
        await sleep(Math.min(POLL_MS, Math.max(50, due - nowDate.getTime())));
        continue;
      }

      if (schedule.repeat === 'once' && nowDate.getTime() - due > MISSED_GRACE_MS) {
        const missedAt = nowDate.toISOString();
        updateStatus({
          message: 'missed schedule',
          nextRunAt: null,
          jobRunning: false,
          lastRun: {
            runAt: schedule.runAt,
            repeat: schedule.repeat,
            status: 'missed',
            finishedAt: missedAt
          }
        });
        log(`[sdd] missed one-time schedule ${schedule.runAt}`);
        clearSchedule(cwd);
        continue;
      }

      const logPath = uniqueLogPath(cwd, nowDate);
      const relativeLogPath = relativeForDisplay(cwd, logPath);
      const startedRunAt = now().toISOString();
      const config = daemonConfig(schedule.config, cwd);
      const redact = makeRedactor(collectSecrets(env, config));
      const runLog = {
        write(chunk) {
          appendFile(logPath, redact(chunk));
        }
      };

      updateStatus({
        message: 'running',
        jobRunning: true,
        nextRunAt: schedule.runAt,
        runningSince: startedRunAt,
        runningLogPath: relativeLogPath
      });
      log(`[sdd] starting scheduled run ${schedule.runAt} (${relativeLogPath})`);

      activeController = new AbortController();
      let result;

      try {
        result = await executeRun({
          cwd,
          env,
          fetchImpl,
          ...(gitFactory ? { gitFactory } : {}),
          ...(sourceFactory ? { sourceFactory } : {}),
          ...(detectAgentFn ? { detectAgentFn } : {}),
          ...(runAgentFn ? { runAgentFn } : {}),
          platform,
          ...(spawnImpl ? { spawnImpl } : {}),
          now,
          sleep,
          argv: ['--no-interactive'],
          config,
          isTTY: false,
          stdin: process.stdin,
          stdout: runLog,
          stderr: runLog,
          signal: activeController.signal
        });

        if (result?.output) {
          runLog.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
        }

        for (const warning of Array.isArray(result?.warnings) ? result.warnings : []) {
          runLog.write(`[sdd] ${warning}\n`);
        }
      } catch (error) {
        runLog.write(`Unexpected failure: ${error.message || String(error)}\n`);
        result = { exitCode: 2 };
      } finally {
        activeController = null;
      }

      const exitCode = Number.isInteger(result?.exitCode) ? result.exitCode : 1;
      const finishedAt = now().toISOString();
      const lastRun = {
        runAt: schedule.runAt,
        repeat: schedule.repeat,
        startedAt: startedRunAt,
        finishedAt,
        exitCode,
        status: stopRequested ? 'cancelled' : 'completed',
        logPath: relativeLogPath
      };

      if (schedule.repeat === 'daily' && !stopRequested) {
        const next = nextDailyRunAt(new Date(schedule.runAt), now());
        const updated = {
          ...schedule,
          runAt: next.toISOString(),
          updatedAt: now().toISOString()
        };
        writeSchedule(updated, cwd);
        updateStatus({
          message: 'waiting',
          jobRunning: false,
          nextRunAt: updated.runAt,
          runningLogPath: null,
          lastRun
        });
        log(`[sdd] next scheduled run ${updated.runAt}`);
        continue;
      }

      updateStatus({
        message: stopRequested ? 'stopped after run' : 'one-time complete',
        jobRunning: false,
        nextRunAt: null,
        runningLogPath: null,
        lastRun
      });
      clearSchedule(cwd);
      finalMessage = stopRequested ? 'Scheduled run cancelled.' : 'Scheduled run completed.';
      break;
    }
  } finally {
    clearInterval(heartbeat);
    clearInterval(stopWatcher);

    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }

    try {
      updateStatus({
        running: false,
        jobRunning: false,
        nextRunAt: null,
        runningLogPath: null,
        stoppedAt: now().toISOString(),
        message: stopRequested ? 'stopped' : status.message
      });
    } catch {
      // The status file is best-effort cleanup.
    }

    clearDaemonStop(cwd);
    log('[sdd] daemon stopped');
  }

  return {
    exitCode: 0,
    output: finalMessage
  };
}
