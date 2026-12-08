import path from 'node:path';
import { spawnSync } from 'node:child_process';

const packageSpecifier = '@onuraslan/sdd@latest';

function getNpmInvocation(args, platform) {
  return platform === 'win32'
    ? { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npm', ...args] }
    : { command: 'npm', args };
}

function runChecked(spawnSyncImpl, command, args, options, errorMessage) {
  const result = spawnSyncImpl(command, args, options);

  if (result.error) {
    throw new Error(`${errorMessage}: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const reason = result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
    throw new Error(`${errorMessage} (${reason}).`);
  }

  return result;
}

export function installLatestSkills({
  args = [],
  cwd = process.cwd(),
  env = process.env,
  platform = process.platform,
  spawnSyncImpl = spawnSync
} = {}) {
  const baseOptions = { cwd, env, windowsHide: true };
  const update = getNpmInvocation(['install', '--global', packageSpecifier], platform);

  runChecked(
    spawnSyncImpl,
    update.command,
    update.args,
    { ...baseOptions, stdio: 'inherit' },
    'Could not update the global @onuraslan/sdd package'
  );

  const globalRootCommand = getNpmInvocation(['root', '--global'], platform);
  const globalRootResult = runChecked(
    spawnSyncImpl,
    globalRootCommand.command,
    globalRootCommand.args,
    { ...baseOptions, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] },
    'Could not locate the global @onuraslan/sdd package'
  );
  const globalRoot = globalRootResult.stdout.trim();

  if (!globalRoot) {
    throw new Error('Could not locate the global @onuraslan/sdd package: npm returned an empty global root.');
  }

  const updatedCliPath = path.join(globalRoot, '@onuraslan', 'sdd', 'bin', 'sdd.js');

  runChecked(
    spawnSyncImpl,
    process.execPath,
    [updatedCliPath, 'install', ...args],
    { ...baseOptions, stdio: 'inherit' },
    'The updated SDD CLI could not complete the skill installation'
  );

  return 'Updated @onuraslan/sdd to latest and completed the skill installation.';
}
