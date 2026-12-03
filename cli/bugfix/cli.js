import { spawn as nodeSpawn, spawnSync as nodeSpawnSync } from 'node:child_process';

const MAX_OUTPUT_BYTES = 20 * 1024 * 1024;

function cliEnvironment(env) {
  return {
    ...process.env,
    ...env,
    PAGER: 'cat',
    GH_PAGER: 'cat',
    GLAB_PAGER: 'cat',
    GIT_PAGER: 'cat',
    GIT_TERMINAL_PROMPT: '0',
    GH_PROMPT_DISABLED: '1',
    NO_COLOR: '1'
  };
}

function appendChunk(current, chunk) {
  if (current.length >= MAX_OUTPUT_BYTES) {
    return current;
  }

  return current + chunk.toString().slice(0, MAX_OUTPUT_BYTES - current.length);
}

export function cleanCliMessage(value) {
  return String(value || '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r/g, '')
    .trim();
}

export function cliErrorMessage(result = {}) {
  const source = cleanCliMessage(result.stderr || result.stdout || result.error?.message || '');
  const firstLine = source.split('\n').map((line) => line.trim()).find(Boolean);

  return firstLine ? firstLine.slice(0, 400) : 'The CLI command failed.';
}

export function parseCliHttpStatus(value) {
  const match = /HTTP\s+(\d{3})/i.exec(cleanCliMessage(value));

  return match ? Number.parseInt(match[1], 10) : null;
}

export function runCliCommand(command, args = [], {
  cwd = process.cwd(),
  env = process.env,
  timeoutMs = 30_000,
  spawnImpl = nodeSpawn
} = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let timer = null;
    let child = null;

    const finish = (result) => {
      if (settled) {
        return;
      }

      settled = true;

      if (timer) {
        clearTimeout(timer);
      }

      resolve(result);
    };

    try {
      child = spawnImpl(command, args, {
        cwd,
        env: cliEnvironment(env),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (error) {
      finish({ code: null, stdout: '', stderr: '', timedOut: false, error });
      return;
    }

    child.stdout?.on('data', (chunk) => {
      stdout = appendChunk(stdout, chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr = appendChunk(stderr, chunk);
    });

    child.on('error', (error) => {
      finish({ code: null, stdout, stderr, timedOut, error });
    });

    child.on('close', (code) => {
      finish({ code, stdout, stderr, timedOut, error: null });
    });

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) {
          return;
        }

        timedOut = true;

        try {
          child.kill('SIGKILL');
        } catch {
          // The process is already gone.
        }

        setTimeout(() => {
          finish({ code: null, stdout, stderr, timedOut: true, error: null });
        }, 1000).unref?.();
      }, timeoutMs);
      timer.unref?.();
    }
  });
}

export function runCliCommandSync(command, args = [], {
  cwd = process.cwd(),
  env = process.env,
  timeoutMs = 30_000,
  spawnImpl = nodeSpawnSync
} = {}) {
  const result = spawnImpl(command, args, {
    cwd,
    env: cliEnvironment(env),
    windowsHide: true,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: MAX_OUTPUT_BYTES,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const timedOut = result.error?.code === 'ETIMEDOUT';

  return {
    code: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    timedOut,
    error: result.error && !timedOut ? result.error : null
  };
}
