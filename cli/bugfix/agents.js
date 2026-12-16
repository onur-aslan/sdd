import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';

import { inspectMetadata } from '../metadata.js';
import { resolveTargetPath } from '../targets.js';
import { PreflightError } from './errors.js';

export const SUPPORTED_AGENT_IDS = ['claude', 'codex', 'opencode'];
export const UNSUPPORTED_AGENT_IDS = ['cursor'];

const MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

function metadataProvesSdd(metadata) {
  if (!metadata || typeof metadata !== 'object') {
    return false;
  }

  if (Array.isArray(metadata.plugins) && metadata.plugins.includes('sdd')) {
    return true;
  }

  return Array.isArray(metadata.skills) && metadata.skills.includes('bug-fix');
}

// findInstalledAgents answers "is anything installed", which must stay quiet when a record is
// simply absent. Diagnostics collected through `report` expose the failures that would otherwise
// look exactly like "not installed".
export function findInstalledAgents(cwd = process.cwd(), { report = null } = {}) {
  const installed = [];

  for (const agentId of [...SUPPORTED_AGENT_IDS, ...UNSUPPORTED_AGENT_IDS]) {
    let found = false;

    for (const scope of ['project', 'user']) {
      let metadataPath;

      try {
        metadataPath = resolveTargetPath(agentId, scope, cwd).metadataPath;
      } catch (error) {
        report?.push(`${agentId} (${scope}): ${error.message}`);
        continue;
      }

      const inspected = inspectMetadata(metadataPath);

      if (inspected.state === 'ok' && metadataProvesSdd(inspected.metadata)) {
        found = true;
        break;
      }

      if (inspected.state !== 'missing') {
        report?.push(`${agentId} (${scope}): ${inspected.state} ${metadataPath} — ${inspected.error?.message || 'unreadable'}`);
      }
    }

    if (found) {
      installed.push(agentId);
    }
  }

  return installed;
}

export function detectAgent({ cwd = process.cwd(), requested = null } = {}) {
  if (requested) {
    if (UNSUPPORTED_AGENT_IDS.includes(requested)) {
      throw new PreflightError(`The ${requested} adapter is not supported in v1. Use claude, codex, or opencode.`);
    }

    if (!SUPPORTED_AGENT_IDS.includes(requested)) {
      throw new PreflightError(`Unknown agent: ${requested}. Use claude, codex, or opencode.`);
    }

    return { id: requested, detected: false, warning: null };
  }

  const report = [];
  const installed = findInstalledAgents(cwd, { report });
  const supported = installed.filter((entry) => SUPPORTED_AGENT_IDS.includes(entry));

  if (supported.length === 0) {
    const details = report.length > 0 ? ` Skipped records: ${report.join('; ')}.` : '';

    if (installed.includes('cursor')) {
      throw new PreflightError(`Only the Cursor target is installed, and the Cursor adapter is not supported in v1. Install claude, codex, or opencode, or pass --agent.${details}`);
    }

    throw new PreflightError(`No supported agent installation was detected in sdd.json. Install SDD for claude, codex, or opencode, or pass --agent.${details}`);
  }

  const warning = supported.length > 1
    ? `Multiple agents detected (${supported.join(', ')}); using ${supported[0]}. Override with --agent.`
    : null;

  return { id: supported[0], detected: true, warning };
}

function quoteForCmd(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function detectInstalledAgents({ cwd = process.cwd(), home = os.homedir(), isInstalled = null } = {}) {
  const candidates = [
    ['claude', path.join(cwd, '.claude', 'sdd.json'), path.join(home, '.claude', 'sdd.json')],
    ['codex', path.join(cwd, '.agents', 'sdd.json'), path.join(home, '.agents', 'sdd.json')],
    ['opencode', path.join(cwd, '.opencode', 'sdd.json'), path.join(home, '.config', 'opencode', 'sdd.json')],
    ['cursor', path.join(cwd, '.cursor', 'sdd.json'), path.join(home, '.cursor', 'sdd.json')]
  ];
  const check = isInstalled || ((filePath) => fs.existsSync(filePath));
  const installed = [];

  for (const [agentId, ...paths] of candidates) {
    if (paths.some((filePath) => check(filePath))) {
      installed.push(agentId);
    }
  }

  return installed;
}

export function selectAgent({ installed = [], requested = null, warn = () => {} } = {}) {
  if (requested) {
    if (UNSUPPORTED_AGENT_IDS.includes(requested)) {
      throw new PreflightError(`Cursor is not supported in v1. Use claude, codex, or opencode.`);
    }

    if (!SUPPORTED_AGENT_IDS.includes(requested)) {
      throw new PreflightError(`Unknown agent: ${requested}. Use claude, codex, or opencode.`);
    }

    return { agent: requested, auto: false };
  }

  const supported = SUPPORTED_AGENT_IDS.filter((agentId) => installed.includes(agentId));

  if (supported.length === 0) {
    if (installed.includes('cursor')) {
      throw new PreflightError('Only Cursor is installed, and the Cursor adapter is not supported in v1.');
    }

    throw new PreflightError('No supported agent installation was detected in sdd.json.');
  }

  if (supported.length > 1) {
    warn(`Multiple agents detected (${supported.join(', ')}); using ${supported[0]}. Override with --agent.`);
  }

  return { agent: supported[0], auto: true };
}

const POSIX_INLINE_LIMIT = 100_000;
const WINDOWS_NATIVE_INLINE_LIMIT = 30_000;

export function findNativeExecutable(command, { env = process.env, platform = process.platform, exists = fs.existsSync } = {}) {
  if (platform !== 'win32') {
    return null;
  }

  const searchPath = env.PATH || env.Path || '';
  const extensions = String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const directories = searchPath.split(';').filter(Boolean);

  for (const directory of directories) {
    for (const extension of extensions) {
      if (!/^\.(exe|com)$/i.test(extension)) {
        continue;
      }

      const candidate = path.win32.join(directory, `${command}${extension.toLowerCase()}`);

      if (exists(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

export function buildAgentCommand(agentId, prompt, { platform = process.platform, executable = null } = {}) {
  const text = String(prompt ?? '');
  const limit = platform === 'win32'
    ? (executable ? WINDOWS_NATIVE_INLINE_LIMIT : 0)
    : POSIX_INLINE_LIMIT;
  const useStdin = text.length > limit;
  const input = useStdin ? prompt : null;

  if (agentId === 'claude') {
    return {
      command: 'claude',
      args: useStdin
        ? ['-p', '-', '--output-format', 'text', '--dangerously-skip-permissions']
        : ['-p', prompt, '--output-format', 'text', '--dangerously-skip-permissions'],
      stdin: input,
      promptInArgs: !useStdin,
      executable
    };
  }

  if (agentId === 'codex') {
    return {
      command: 'codex',
      args: useStdin ? ['exec', '--full-auto', '-'] : ['exec', '--full-auto', prompt],
      stdin: input,
      promptInArgs: !useStdin,
      executable
    };
  }

  if (agentId === 'opencode') {
    return {
      command: 'opencode',
      args: useStdin ? ['run', '-'] : ['run', prompt],
      stdin: input,
      promptInArgs: !useStdin,
      executable
    };
  }

  throw new PreflightError(`Unknown agent: ${agentId}`);
}

function displayArg(value) {
  const text = String(value);
  return /[\s"'|&<>^]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
}

export function describeAgentInvocation(agentId, prompt, { platform = process.platform, executable = null, promptLabel = '<prompt>' } = {}) {
  const invocation = buildAgentCommand(agentId, prompt, { platform, executable });
  const showPrompt = promptLabel === null;
  const args = invocation.promptInArgs && !showPrompt
    ? invocation.args.map((arg) => (arg === prompt ? promptLabel : arg))
    : invocation.args;
  const line = [invocation.command, ...args].map(displayArg).join(' ');

  if (invocation.stdin === null) {
    return line;
  }

  const note = `${line}  (prompt via stdin)`;

  return showPrompt ? `${note}\n${String(prompt ?? '')}` : note;
}

function spawnPortable(spawnImpl, command, args, options, platform, executable = null) {
  if (platform === 'win32') {
    if (executable) {
      return spawnImpl(executable, args, options);
    }

    const line = [command, ...args].map(quoteForCmd).join(' ');
    const comspec = process.env.ComSpec || 'cmd.exe';

    // /s strips the first and last quote, so wrap the whole command line once more.
    // windowsVerbatimArguments keeps Node from escaping these quotes for a POSIX shell.
    return spawnImpl(comspec, ['/d', '/s', '/c', `"${line}"`], {
      ...options,
      windowsVerbatimArguments: true
    });
  }

  return spawnImpl(command, args, options);
}

function killTree(child, { spawnImpl, platform }) {
  if (!child || child.killed || child.pid === undefined) {
    return;
  }

  try {
    if (platform === 'win32') {
      spawnImpl('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
      return;
    }

    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // The process is already gone.
    }
  }
}

export function runAgentProcess({
  command = null,
  args = null,
  agent = null,
  prompt = null,
  stdin = null,
  executable = null,
  cwd = process.cwd(),
  env = process.env,
  timeoutMs = 2 * 60 * 60_000,
  spawnImpl = nodeSpawn,
  platform = process.platform,
  signal = null,
  onOutput = null
}) {
  let stdinInput = stdin;
  let spawnExecutable = executable;

  if (!command && agent) {
    const invocation = buildAgentCommand(agent, prompt || '', { platform, executable });
    command = invocation.command;
    args = invocation.args;
    stdinInput = invocation.stdin;
    spawnExecutable = invocation.executable;
  }

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const stdoutClipped = { value: false };
    const stderrClipped = { value: false };
    let timedOut = false;
    let cancelled = false;
    let settled = false;
    let timer = null;
    let abortListener = null;
    let child = null;

    const append = (current, text, truncated) => {
      if (truncated.value) {
        return current;
      }

      const remaining = MAX_OUTPUT_BYTES - current.length;

      if (text.length <= remaining) {
        return current + text;
      }

      truncated.value = true;

      return `${current + text.slice(0, Math.max(0, remaining))}\n...[sdd truncated the agent output at ${MAX_OUTPUT_BYTES} bytes]\n`;
    };

    const finish = (result) => {
      if (settled) {
        return;
      }

      settled = true;

      if (timer) {
        clearTimeout(timer);
      }

      if (abortListener && signal) {
        signal.removeEventListener('abort', abortListener);
      }

      // Silence here is the bug this guards: a 10 MB cut used to hide the very result the
      // caller was told was missing, so the outcome always names the truncation.
      resolve({
        stdout,
        stderr,
        truncated: stdoutClipped.value || stderrClipped.value,
        ...result
      });
    };

    if (signal?.aborted) {
      finish({ code: null, cancelled: true, error: null });
      return;
    }

    try {
      child = spawnPortable(spawnImpl, command, args, {
        cwd,
        env,
        windowsHide: true,
        detached: platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe']
      }, platform, spawnExecutable);

      if (child?.stdin) {
        // The agent may exit before reading the prompt (bad flags, quota errors), so
        // stdin writes can fail with EPIPE/EOF. Without a listener that error is
        // unhandled and it would kill the whole batch instead of blocking one issue.
        child.stdin.on?.('error', () => {});
        child.stdin.end(stdinInput ?? undefined);
      }
    } catch (error) {
      finish({ stdout: '', stderr: error.message, code: null, timedOut: false, cancelled, error });
      return;
    }

    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString();
      stdout = append(stdout, text, stdoutClipped);

      if (typeof onOutput === 'function') {
        try {
          onOutput(text, 'stdout');
        } catch {
          // Progress callbacks must never break the agent run.
        }
      }
    });
    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString();
      stderr = append(stderr, text, stderrClipped);

      if (typeof onOutput === 'function') {
        try {
          onOutput(text, 'stderr');
        } catch {
          // Progress callbacks must never break the agent run.
        }
      }
    });

    child.on('error', (error) => {
      finish({ code: null, timedOut, cancelled, error });
    });

    child.on('close', (code) => {
      finish({ code, timedOut, cancelled, error: null });
    });

    if (signal) {
      abortListener = () => {
        if (settled || cancelled) {
          return;
        }

        cancelled = true;
        killTree(child, { spawnImpl, platform });
        setTimeout(() => {
          finish({ stdout, stderr, code: null, timedOut: false, cancelled: true, error: null });
        }, 5000).unref?.();
      };

      signal.addEventListener('abort', abortListener, { once: true });

      if (signal.aborted) {
        abortListener();
      }
    }

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled || cancelled) {
          return;
        }

        timedOut = true;
        killTree(child, { spawnImpl, platform });
        // Give the process tree a moment to exit, then resolve so the batch can continue.
        setTimeout(() => {
          finish({ stdout, stderr, code: null, timedOut: true, cancelled, error: null });
        }, 5000).unref?.();
      }, timeoutMs);
      timer.unref?.();
    }
  });
}

export function agentLabel(agentId, detected) {
  return detected ? `${agentId} (auto)` : agentId;
}
