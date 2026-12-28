#!/usr/bin/env node
import { run } from '../cli/index.js';

try {
  const result = await run(process.argv.slice(2));

  if (typeof result === 'string') {
    process.stdout.write(`${result}\n`);
  } else if (result && typeof result === 'object') {
    if (typeof result.output === 'string' && result.output.length > 0) {
      process.stdout.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
    }
    if (typeof result.stderr === 'string' && result.stderr.length > 0) {
      process.stderr.write(result.stderr.endsWith('\n') ? result.stderr : `${result.stderr}\n`);
    }
    if (Number.isInteger(result.exitCode)) {
      process.exitCode = result.exitCode;
    }
  }
} catch (error) {
  const isCancellation = error?.name === 'PromptCancelledError'
    || error?.name === 'AbortError'
    || error?.code === 'ABORT_ERR';

  if (!isCancellation) {
    throw error;
  }

  const message = error?.name === 'PromptCancelledError' ? error.message : 'Cancelled.';
  process.stderr.write(`${message}\n`);
  process.exitCode = Number.isInteger(error?.exitCode)
    ? error.exitCode
    : (error?.name === 'PromptCancelledError' ? 1 : 130);
}
