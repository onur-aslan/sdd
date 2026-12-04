import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearSchedule,
  daemonStatusPath,
  nextDailyRunAt,
  normalizeSchedule,
  readDaemonStatus,
  readLogTail,
  readSchedule,
  scheduleConfigForDisk,
  schedulePath,
  writeDaemonStatus,
  writeSchedule
} from '../cli/bugfix/schedule.js';
import { runDaemon } from '../cli/bugfix/daemon.js';

function tempDir(prefix = 'sdd-bugfix-schedule-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function settings(overrides = {}) {
  return {
    source: 'github',
    github: {
      repo: 'acme/app',
      baseUrl: 'https://github.com',
      tokenEnv: 'GITHUB_TOKEN',
      token: 'supersecret'
    },
    gitlab: {},
    jira: {},
    labels: ['bug'],
    state: 'open',
    limit: 5,
    ...overrides
  };
}

test('schedule normalization validates times and sanitizes settings', () => {
  const now = new Date('2026-12-03T10:00:00.000Z');
  const once = normalizeSchedule({
    runAt: '2026-12-03T12:00:00.000Z',
    repeat: 'once',
    config: settings()
  }, now);

  assert.equal(once.repeat, 'once');
  assert.equal(once.runAt, '2026-12-03T12:00:00.000Z');
  assert.equal(once.config.github.token, undefined);
  assert.equal(once.config.github.tokenEnv, 'GITHUB_TOKEN');
  assert.deepEqual(once.config.labels, ['sdd-bug']);
  assert.equal(once.config.issues, null);
  assert.equal(once.config.push, true);

  assert.throws(
    () => normalizeSchedule({ runAt: '2026-12-03T09:00:00.000Z', repeat: 'once', config: settings() }, now),
    /future/
  );

  const daily = normalizeSchedule({
    runAt: '2026-12-03T09:00:00.000Z',
    repeat: 'daily',
    config: settings()
  }, now);
  assert.equal(daily.runAt, '2026-12-04T09:00:00.000Z');
});

test('daily schedules keep the local wall-clock time across days', () => {
  const previous = new Date(2026, 2, 7, 2, 30, 0, 0);
  const next = nextDailyRunAt(previous, new Date(2026, 2, 7, 3, 0, 0, 0));

  assert.equal(next.getFullYear(), 2026);
  assert.equal(next.getMonth(), 2);
  assert.equal(next.getDate(), 8);
  assert.equal(next.getHours(), 2);
  assert.equal(next.getMinutes(), 30);
});

test('schedule files are read, sanitized, and cleared', () => {
  const cwd = tempDir();
  const file = schedulePath(cwd);
  assert.equal(writeSchedule({
    version: 1,
    runAt: '2026-12-04T02:00:00.000Z',
    repeat: 'daily',
    config: scheduleConfigForDisk(settings())
  }, cwd), file);
  assert.equal(readSchedule(cwd).exists, true);
  assert.equal(readSchedule(cwd).schedule.repeat, 'daily');
  assert.equal(fs.readFileSync(file, 'utf8').includes('supersecret'), false);

  clearSchedule(cwd);
  assert.equal(readSchedule(cwd).exists, false);
  assert.equal(readSchedule(cwd).invalid, false);
});

test('daemon runs a due one-time schedule and keeps its log', async () => {
  const cwd = tempDir();
  const now = new Date('2026-12-03T10:00:00.000Z');
  const calls = [];
  const runningLogPaths = [];

  writeSchedule({
    version: 1,
    runAt: now.toISOString(),
    repeat: 'once',
    config: scheduleConfigForDisk(settings({ issues: ['7', '8'], token: 'supersecret' }))
  }, cwd);

  const result = await runDaemon({
    cwd,
    env: {},
    now: () => now,
    sleep: async () => {},
    runFixBugsFn: async (options) => {
      calls.push(options);
      options.stdout.write('scheduled run\n');
      runningLogPaths.push(readDaemonStatus(cwd, now).runningLogPath);
      return { exitCode: 0, output: 'scheduled run complete' };
    }
  });

  assert.equal(result.exitCode, 0);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].config.issues, null);
  assert.deepEqual(calls[0].config.labels, ['sdd-bug']);
  assert.equal(calls[0].config.push, true);
  assert.equal(calls[0].config.noInteractive, true);
  assert.equal(calls[0].config.noSave, true);
  assert.equal(readSchedule(cwd).exists, false);

  const status = readDaemonStatus(cwd, now);
  assert.equal(status.running, false);
  assert.equal(status.runningLogPath, null);
  assert.equal(status.lastRun.exitCode, 0);
  assert.equal(status.lastRun.status, 'completed');
  assert.equal(runningLogPaths[0], status.lastRun.logPath);
  assert.match(readLogTail(cwd, status.lastRun.logPath).text, /scheduled run complete/);
  assert.match(fs.readFileSync(path.resolve(cwd, '.sdd', 'bugfix-daemon.log'), 'utf8'), /daemon started/);
});

test('daemon forces the scheduled label and push for hand-edited schedules', async () => {
  const cwd = tempDir();
  const now = new Date('2026-12-03T10:00:00.000Z');
  const calls = [];

  writeSchedule({
    version: 1,
    runAt: now.toISOString(),
    repeat: 'once',
    config: {
      source: 'github',
      labels: ['bug'],
      issues: ['7', '8'],
      push: false,
      github: { repo: 'acme/app', tokenEnv: 'GITHUB_TOKEN' }
    }
  }, cwd);

  const result = await runDaemon({
    cwd,
    env: {},
    now: () => now,
    sleep: async () => {},
    runFixBugsFn: async (options) => {
      calls.push(options);
      return { exitCode: 0, output: '' };
    }
  });

  assert.equal(result.exitCode, 0);
  assert.deepEqual(calls[0].config.labels, ['sdd-bug']);
  assert.equal(calls[0].config.issues, null);
  assert.equal(calls[0].config.push, true);
});

test('daemon refuses to start when another daemon is alive', async () => {
  const cwd = tempDir();
  const now = new Date('2026-12-03T10:00:00.000Z');

  writeDaemonStatus({
    version: 1,
    pid: process.pid,
    running: true,
    heartbeatAt: now.toISOString(),
    updatedAt: now.toISOString()
  }, cwd);
  assert.equal(fs.existsSync(daemonStatusPath(cwd)), true);

  await assert.rejects(
    () => runDaemon({ cwd, now: () => now, sleep: async () => {} }),
    /already running/
  );
});
