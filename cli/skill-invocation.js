import fs from 'node:fs';
import path from 'node:path';

// Codex ignores the `disable-model-invocation` frontmatter flag that Claude Code, Cursor,
// and OpenCode honor, and reads an `agents/openai.yaml` file inside each skill directory
// instead. The flag in SKILL.md stays the single source of truth; this module translates
// it for Codex at install time.
const FRONTMATTER_FENCE = '---';
const CODEX_POLICY_SEGMENTS = ['agents', 'openai.yaml'];
const TRUTHY_VALUES = new Set(['true', 'yes', 'on', '1']);

export function codexPolicyPath(skillDirectory) {
  return path.join(skillDirectory, ...CODEX_POLICY_SEGMENTS);
}

// Reads only the top-level frontmatter keys of one skill. A missing or unparseable SKILL.md
// reads as a skill without the flag rather than an install failure: the other hosts parse
// the frontmatter themselves, and this package needs just enough of it to decide whether
// to generate a Codex policy file.
export function readSkillFrontmatter(skillDirectory) {
  let text;

  try {
    text = fs.readFileSync(path.join(skillDirectory, 'SKILL.md'), 'utf8');
  } catch {
    return {};
  }

  const lines = text.split(/\r?\n/);

  // Claude Code opens a frontmatter block only when the fence is the file's first line;
  // matching that rule keeps a skill that merely mentions the flag in its body from being
  // treated as manual-only.
  if (lines[0].trim() !== FRONTMATTER_FENCE) {
    return {};
  }

  const fields = {};

  for (const line of lines.slice(1)) {
    const trimmed = line.trim();

    if (trimmed === FRONTMATTER_FENCE) {
      break;
    }

    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(trimmed);

    if (match) {
      fields[match[1].toLowerCase()] = match[2];
    }
  }

  return fields;
}

// Frontmatter booleans are loose across the hosts this package targets: Claude Code accepts
// yes/on/1 next to true. Trailing comments and stray spaces must not read as a value.
function frontmatterBoolean(fields, key) {
  const value = String(fields[key] ?? '').trim().toLowerCase().split(/\s+/)[0];

  return TRUTHY_VALUES.has(value);
}

export function hasDisableModelInvocation(skillDirectory) {
  return frontmatterBoolean(readSkillFrontmatter(skillDirectory), 'disable-model-invocation');
}

// Writes the one policy file Codex reads to stop implicit invocation. Callers check the flag
// first, so this only ever runs for a skill whose frontmatter already says manual-only.
export function writeCodexInvocationPolicy(skillDirectory) {
  const policyPath = codexPolicyPath(skillDirectory);
  const content = [
    '# Managed by the sdd installer. The source of truth is disable-model-invocation',
    '# in SKILL.md; Codex ignores that flag and reads this file instead. Removing the',
    '# flag from SKILL.md stops this file from being generated on the next install.',
    'policy:',
    '  allow_implicit_invocation: false',
    ''
  ].join('\n');

  fs.mkdirSync(path.dirname(policyPath), { recursive: true });
  fs.writeFileSync(policyPath, content, 'utf8');

  return policyPath;
}