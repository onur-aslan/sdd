import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

import { installLatestSkills } from '../cli/latest-install.js';
import { run } from '../cli/index.js';

function createSpawnStub(calls, { updateResult, globalRootResult, installResult } = {}) {
  const globalRoot = path.resolve('fake-global-root');
  const results = [
    updateResult || { status: 0 },
    globalRootResult || { status: 0, stdout: `${globalRoot}\n` },
    installResult || { status: 0 }
  ];

  return {
    globalRoot,
    spawnSync(command, args, options) {
      const index = calls.length;
      calls.push({ command, args, options });
      return results[index] || { status: 0 };
    }
  };
}

test('install latest updates the global package and runs the updated CLI with the remaining options', () => {
  const calls = [];
  const { globalRoot, spawnSync } = createSpawnStub(calls);
  const cwd = path.resolve('fake-project');
  const env = { SDD_TEST: '1' };
  const installArgs = ['--non-interactive', '--target', 'cursor', '--all'];

  const output = installLatestSkills({
    args: installArgs,
    cwd,
    env,
    platform: 'linux',
    spawnSyncImpl: spawnSync
  });

  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], {
    command: 'npm',
    args: ['install', '--global', '@onuraslan/sdd@latest'],
    options: { cwd, env, windowsHide: true, stdio: 'inherit' }
  });
  assert.deepEqual(calls[1], {
    command: 'npm',
    args: ['root', '--global'],
    options: { cwd, env, windowsHide: true, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }
  });
  assert.deepEqual(calls[2], {
    command: process.execPath,
    args: [path.join(globalRoot, '@onuraslan', 'sdd', 'bin', 'sdd.js'), 'install', ...installArgs],
    options: { cwd, env, windowsHide: true, stdio: 'inherit' }
  });
  assert.match(output, /Updated @onuraslan\/sdd to latest/);
});

test('install latest invokes npm through cmd.exe on Windows', () => {
  const calls = [];
  const { spawnSync } = createSpawnStub(calls);

  installLatestSkills({ platform: 'win32', spawnSyncImpl: spawnSync });

  assert.equal(calls[0].command, 'cmd.exe');
  assert.deepEqual(calls[0].args, ['/d', '/s', '/c', 'npm', 'install', '--global', '@onuraslan/sdd@latest']);
  assert.equal(calls[1].command, 'cmd.exe');
  assert.deepEqual(calls[1].args, ['/d', '/s', '/c', 'npm', 'root', '--global']);
  assert.equal(calls[2].command, process.execPath);
});

test('install latest stops before skill installation when the npm update fails', () => {
  const calls = [];
  const { spawnSync } = createSpawnStub(calls, { updateResult: { status: 1 } });

  assert.throws(
    () => installLatestSkills({ platform: 'linux', spawnSyncImpl: spawnSync }),
    /Could not update the global @onuraslan\/sdd package \(exit code 1\)\./
  );
  assert.equal(calls.length, 1);
});

test('install latest reports a failed skill installation from the updated CLI', () => {
  const calls = [];
  const { spawnSync } = createSpawnStub(calls, { installResult: { status: 2 } });

  assert.throws(
    () => installLatestSkills({ platform: 'linux', spawnSyncImpl: spawnSync }),
    /The updated SDD CLI could not complete the skill installation \(exit code 2\)\./
  );
  assert.equal(calls.length, 3);
});

test('install latest reports process launch errors', () => {
  const calls = [];
  const { spawnSync } = createSpawnStub(calls, {
    updateResult: { error: new Error('npm is unavailable'), status: null }
  });

  assert.throws(
    () => installLatestSkills({ platform: 'linux', spawnSyncImpl: spawnSync }),
    /Could not update the global @onuraslan\/sdd package: npm is unavailable/
  );
  assert.equal(calls.length, 1);
});

test('the install command delegates only the latest flow and forwards the remaining args', async () => {
  let receivedArgs;
  const output = await run(['install', 'latest', '--non-interactive', '--target', 'opencode'], {
    installLatest: ({ args }) => {
      receivedArgs = args;
      return 'latest install completed';
    }
  });

  assert.deepEqual(receivedArgs, ['--non-interactive', '--target', 'opencode']);
  assert.equal(output, 'latest install completed');
});
