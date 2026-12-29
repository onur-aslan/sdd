import readline from 'node:readline/promises';
import { emitKeypressEvents } from 'node:readline';
import { targets } from './targets.js';
import { getSkillGroups } from './skills.js';

export class PromptCancelledError extends Error {
  constructor(message = 'Installation cancelled.', exitCode = 1) {
    super(message);
    this.name = 'PromptCancelledError';
    this.exitCode = exitCode;
  }
}

const targetHint = '↑/↓ move · Space toggle · A all/none · Enter confirm';
const scopeHint = '↑/↓ move · Enter confirm';

export function createTargetSelectionState() {
  const entries = Object.values(targets);
  return {
    entries,
    cursor: 0,
    selected: new Set(entries.map((entry) => entry.id)),
    message: ''
  };
}

export function applyTargetKey(state, key = {}) {
  const next = {
    ...state,
    selected: new Set(state.selected),
    message: ''
  };
  const count = state.entries.length;

  if (key.ctrl && key.name === 'c') {
    next.cancelled = true;
    return next;
  }

  if (key.name === 'up' || key.name === 'k') {
    next.cursor = (state.cursor - 1 + count) % count;
  } else if (key.name === 'down' || key.name === 'j') {
    next.cursor = (state.cursor + 1) % count;
  } else if (key.name === 'space' || key.name === 'spacebar' || key.sequence === ' ') {
    const id = state.entries[state.cursor].id;
    if (next.selected.has(id)) {
      next.selected.delete(id);
    } else {
      next.selected.add(id);
    }
  } else if (key.name === 'a') {
    if (state.selected.size === count) {
      next.selected.clear();
    } else {
      for (const entry of state.entries) {
        next.selected.add(entry.id);
      }
    }
  } else if (key.name === 'return' || key.name === 'enter') {
    if (next.selected.size === 0) {
      next.message = 'Select at least one target';
    } else {
      next.done = true;
    }
  }

  return next;
}

export function renderTargetSelection(state) {
  const lines = ['Select target(s):'];

  state.entries.forEach((entry, index) => {
    const marker = index === state.cursor ? '❯' : ' ';
    const box = state.selected.has(entry.id) ? '◉' : '○';
    lines.push(`${marker} ${box} ${entry.name}`);
  });

  lines.push(state.message ? `! ${state.message}` : `  ${targetHint}`);
  return `${lines.join('\n')}\n`;
}

function runKeyPrompt({ input, output, initialState, applyKey, render, resolve }) {
  let state = initialState;
  const lineCount = state.entries.length + 2;

  return new Promise((resolvePromise, reject) => {
    let rendered = false;

    const clearBlock = () => {
      if (rendered) {
        output.write(`\x1b[${lineCount}A\r\x1b[J`);
      }
    };
    const paint = () => {
      clearBlock();
      output.write(render(state));
      rendered = true;
    };
    const cleanup = () => {
      input.off('keypress', onKeypress);
      if (typeof input.setRawMode === 'function' && input.isTTY) {
        input.setRawMode(false);
      }
      clearBlock();
      output.write('\x1b[?25h');
    };
    const finish = (error, value) => {
      cleanup();
      if (error) {
        reject(error);
      } else {
        resolvePromise(value);
      }
    };
    const onKeypress = (sequence, key = {}) => {
      state = applyKey(state, key);

      if (state.cancelled) {
        const error = new Error('Aborted with Ctrl+C');
        error.name = 'AbortError';
        error.code = 'ABORT_ERR';
        finish(error);
        return;
      }

      if (state.done) {
        finish(null, resolve(state));
        return;
      }

      paint();
    };

    output.write('\x1b[?25l');
    paint();
    if (typeof input.setRawMode === 'function' && input.isTTY) {
      input.setRawMode(true);
    }
    input.resume();
    emitKeypressEvents(input);
    input.on('keypress', onKeypress);
  });
}

export async function promptTargets(input = process.stdin, output = process.stdout) {
  return runKeyPrompt({
    input,
    output,
    initialState: createTargetSelectionState(),
    applyKey: applyTargetKey,
    render: renderTargetSelection,
    resolve: (state) => state.entries
      .filter((entry) => state.selected.has(entry.id))
      .map((entry) => entry.id)
  });
}

export async function promptPluginSelection(rl) {
  const groups = Object.values(getSkillGroups());

  if (groups.length === 1) {
    return [groups[0].id];
  }

  console.log('\nSelect plugins:');
  groups.forEach((group, index) => {
    console.log(`${index + 1}. ${group.name}`);
  });

  const answer = await rl.question('Choose plugin numbers separated by commas (or "all"): ');
  const normalized = answer.trim().toLowerCase();

  if (normalized === 'all') {
    return groups.map((group) => group.id);
  }

  const selected = new Set();

  for (const value of normalized.split(',')) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const index = Number.parseInt(trimmed, 10) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= groups.length) {
      throw new Error(`Unknown plugin selection: ${trimmed}`);
    }
    selected.add(groups[index].id);
  }

  if (selected.size === 0) {
    return [groups[0].id];
  }

  return [...selected];
}

export function createScopeSelectionState() {
  return {
    entries: [
      { id: 'user', name: 'Global' },
      { id: 'project', name: 'Current project' }
    ],
    cursor: 0,
    selected: 'user',
    message: ''
  };
}

export function applyScopeKey(state, key = {}) {
  const next = {
    ...state,
    message: ''
  };
  const count = state.entries.length;

  if (key.ctrl && key.name === 'c') {
    next.cancelled = true;
    return next;
  }

  if (key.name === 'up' || key.name === 'k') {
    next.cursor = (state.cursor - 1 + count) % count;
  } else if (key.name === 'down' || key.name === 'j') {
    next.cursor = (state.cursor + 1) % count;
  } else if (key.name === 'return' || key.name === 'enter') {
    next.done = true;
  }

  next.selected = next.entries[next.cursor].id;
  return next;
}

export function renderScopeSelection(state) {
  const lines = ['Where should SDD be installed?'];

  state.entries.forEach((entry, index) => {
    const marker = index === state.cursor ? '❯' : ' ';
    const radio = state.selected === entry.id ? '◉' : '○';
    lines.push(`${marker} ${radio} ${entry.name}`);
  });

  lines.push(`  ${scopeHint}`);
  return `${lines.join('\n')}\n`;
}

export async function promptScope(input = process.stdin, output = process.stdout) {
  return runKeyPrompt({
    input,
    output,
    initialState: createScopeSelectionState(),
    applyKey: applyScopeKey,
    render: renderScopeSelection,
    resolve: (state) => state.selected
  });
}

export async function promptConfirmation(rl, targetIds, plugins, scope) {
  const ids = Array.isArray(targetIds) ? targetIds : [targetIds];
  const names = ids.map((id) => targets[id]?.name || id).join(', ');
  console.log(`\nInstalling SDD for ${names} (${scope})`);
  console.log(`Plugins: ${plugins.join(', ')}`);
  const answer = await rl.question('Proceed? [Y/n]: ');
  return answer.trim().toLowerCase() !== 'n';
}

export async function askInteractiveInstall({ input = process.stdin, output = process.stdout } = {}) {
  const targetIds = await promptTargets(input, output);
  const scope = await promptScope(input, output);
  const rl = readline.createInterface({ input, output });

  try {
    const plugins = await promptPluginSelection(rl);
    const confirmed = await promptConfirmation(rl, targetIds, plugins, scope);

    if (!confirmed) {
      throw new PromptCancelledError('Installation cancelled.', 1);
    }

    return { targetIds, plugins, scope };
  } finally {
    rl.close();
  }
}
