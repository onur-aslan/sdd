import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn as nodeSpawn } from 'node:child_process';

import { readMetadata } from '../metadata.js';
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

export function findInstalledAgents(cwd = process.cwd()) {
  const installed = [];

  for (const agentId of [...SUPPORTED_AGENT_IDS, ...UNSUPPORTED_AGENT_IDS]) {
    let found = false;

    for (const scope of ['project', 'user']) {
      let metadataPath;

      try {
        metadataPath = resolveTargetPath(agentId, scope, cwd).metadataPath;
      } catch {
        continue;
      }

      if (fs.existsSync(metadataPath) && metadataProvesSdd(readMetadata(metadataPath))) {
        found = true;
        break;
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

  const installed = findInstalledAgents(cwd);
  const supported = installed.filter((entry) => SUPPORTED_AGENT_IDS.includes(entry));

  if (supported.length === 0) {
    if (installed.includes('cursor')) {
      throw new PreflightError('Only the Cursor target is installed, and the Cursor adapter is not supported in v1. Install claude, codex, or opencode, or pass --agent.');
    }

    throw new PreflightError('No supported agent installation was detected in sdd.json. Install SDD for claude, codex, or opencode, or pass --agent.');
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

export function buildAgentCommand(agentId, prompt, { platform = process.platform } = {}) {
  const useStdin = platform === 'win32' || String(prompt).length > 8000;
  const input = useStdin ? prompt : null;

  if (agentId === 'claude') {
    return {
      command: 'claude',
      args: useStdin
        ? ['-p', '-', '--output-format', 'text', '--dangerously-skip-permissions']
        : ['-p', prompt, '--output-format', 'text', '--dangerously-skip-permissions'],
      stdin: input,
      promptInArgs: !useStdin
    };
  }

  if (agentId === 'codex') {
    return {
      command: 'codex',
      args: useStdin ? ['exec', '--full-auto', '-'] : ['exec', '--full-auto', prompt],
      stdin: input,
      promptInArgs: !useStdin
    };
  }

  if (agentId === 'opencode') {
    return {
      command: 'opencode',
      args: useStdin ? ['run', '-'] : ['run', prompt],
      stdin: input,
      promptInArgs: !useStdin
    };
  }

  throw new PreflightError(`Unknown agent: ${agentId}`);
}

export function buildAgentInvocation(agentId, promptPath) {
  const instruction = `Read and follow the instructions in ${promptPath} exactly.`;

  if (agentId === 'claude') {
    return {
      command: 'claude',
      args: ['-p', instruction, '--output-format', 'text', '--dangerously-skip-permissions']
    };
  }

  if (agentId === 'codex') {
    return {
      command: 'codex',
      args: ['exec', '--full-auto', instruction]
    };
  }

  if (agentId === 'opencode') {
    return {
      command: 'opencode',
      args: ['run', instruction]
    };
  }

  throw new PreflightError(`Unknown agent: ${agentId}`);
}

function spawnPortable(spawnImpl, command, args, options, platform) {
  if (platform === 'win32') {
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
  cwd = process.cwd(),
  env = process.env,
  timeoutMs = 2 * 60 * 60_000,
  spawnImpl = nodeSpawn,
  platform = process.platform,
  signal = null,
  onOutput = null
}) {
  let input = null;

  if (!command && agent) {
    const invocation = buildAgentCommand(agent, prompt || '', { platform });
    command = invocation.command;
    args = invocation.args;
    input = invocation.stdin;
  }

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let cancelled = false;
    let settled = false;
    let timer = null;
    let abortListener = null;
    let child = null;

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

      resolve(result);
    };

    if (signal?.aborted) {
      finish({ stdout: '', stderr: '', code: null, timedOut: false, cancelled: true, error: null });
      return;
    }

    try {
      child = spawnPortable(spawnImpl, command, args, {
        cwd,
        env,
        windowsHide: true,
        detached: platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe']
      }, platform);

      if (input !== null && child?.stdin) {
        child.stdin.end(input);
      } else {
        child?.stdin?.end();
      }
    } catch (error) {
      finish({ stdout: '', stderr: error.message, code: null, timedOut: false, cancelled, error });
      return;
    }

    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString();

      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += text;
      }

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

      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += text;
      }

      if (typeof onOutput === 'function') {
        try {
          onOutput(text, 'stderr');
        } catch {
          // Progress callbacks must never break the agent run.
        }
      }
    });

    child.on('error', (error) => {
      finish({ stdout, stderr, code: null, timedOut, cancelled, error });
    });

    child.on('close', (code) => {
      finish({ stdout, stderr, code, timedOut, cancelled, error: null });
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
