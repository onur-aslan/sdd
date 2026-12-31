import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';

import { targets, resolveTargetPath } from '../cli/targets.js';
import { getSkillGroups, getSkillsForGroup } from '../cli/skills.js';
import { hasDisableModelInvocation, codexPolicyPath } from '../cli/skill-invocation.js';
import { installSelectedSkills } from '../cli/install.js';
import { uninstallSkills } from '../cli/uninstall.js';
import {
  PromptCancelledError,
  applyScopeKey,
  applyTargetKey,
  createScopeSelectionState,
  createTargetSelectionState,
  promptConfirmation,
  promptScope,
  promptTargets
} from '../cli/prompts.js';
import { run } from '../cli/index.js';

function createSkillDirectory(skillsRoot, skillName) {
  fs.mkdirSync(path.join(skillsRoot, skillName), { recursive: true });
  fs.writeFileSync(path.join(skillsRoot, skillName, 'SKILL.md'), `# ${skillName}\n`, 'utf8');
}

test('supported targets are Claude Code, Cursor, Codex, and OpenCode', () => {
  assert.deepEqual(Object.keys(targets).sort(), ['claude', 'codex', 'cursor', 'opencode']);
  assert.equal(targets.claude.skillDirectory, '.claude/skills');
  assert.equal(targets.codex.skillDirectory, '.agents/skills');
  assert.throws(() => resolveTargetPath('windsurf', 'project', process.cwd()), /Unknown installation target/);
});

test('skill groups cover sdd only and include the merged workflow skills', () => {
  const groups = getSkillGroups();
  assert.deepEqual(Object.keys(groups).sort(), ['sdd']);

  const skills = getSkillsForGroup('sdd');
  for (const skillName of ['afk', 'ask-first', 'merge', 'brainstorm', 'commit', 'discard-commits', 'dual-doc', 'history-to-rules', 'runbook']) {
    assert.ok(skills.includes(skillName), `${skillName} must be part of the sdd plugin`);
  }
  for (const skillName of ['feature-tdd', 'spec-to-task', 'git-cleanup-playwright-artifacts', 'deploy', 'incident', 'release']) {
    assert.ok(!skills.includes(skillName), `${skillName} must not be part of the sdd plugin`);
  }
});

test('only a real frontmatter flag marks a skill manual-only', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-frontmatter-'));
  const write = (skillName, content) => {
    fs.mkdirSync(path.join(tempRoot, skillName), { recursive: true });
    fs.writeFileSync(path.join(tempRoot, skillName, 'SKILL.md'), content, 'utf8');
    return path.join(tempRoot, skillName);
  };

  const manual = write('manual', [
    '---',
    'name: manual',
    'disable-model-invocation: True  ',
    '---',
    '',
    'Body.'
  ].join('\r\n'));
  const explicitFalse = write('automatic', '---\ndisable-model-invocation: false\n---\nBody.\n');
  const bodyMention = write('body-mention', '# body-mention\n\nSet disable-model-invocation: true to keep it manual.\n');
  const lateFence = write('late-fence', '# late-fence\n---\ndisable-model-invocation: true\n---\n');
  const noSkillFile = path.join(tempRoot, 'empty');
  fs.mkdirSync(noSkillFile, { recursive: true });

  assert.equal(hasDisableModelInvocation(manual), true);
  assert.equal(hasDisableModelInvocation(explicitFalse), false);
  assert.equal(hasDisableModelInvocation(bodyMention), false);
  assert.equal(hasDisableModelInvocation(lateFence), false);
  assert.equal(hasDisableModelInvocation(noSkillFile), false);
});

test('a Codex install writes an explicit-invocation policy beside every manual-only skill', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-codex-policy-'));
  const skillsRoot = path.join(tempRoot, '.agents', 'skills');

  const result = await installSelectedSkills({
    targetId: 'codex',
    plugins: Object.keys(getSkillGroups()),
    scope: 'project',
    cwd: tempRoot,
    version: '5.0.2'
  });

  const installedSkills = getSkillsForGroup('sdd');
  const manualSkills = installedSkills.filter(
    (skillName) => hasDisableModelInvocation(path.join(skillsRoot, skillName))
  );

  // Every skill this package ships is manual-only, so the policy has to reach all of them,
  // including the one whose frontmatter value carries trailing whitespace.
  assert.deepEqual(manualSkills.sort(), [...installedSkills].sort());
  assert.equal(result.codexPolicyFiles, manualSkills.length);

  for (const skillName of manualSkills) {
    const policy = fs.readFileSync(codexPolicyPath(path.join(skillsRoot, skillName)), 'utf8');
    assert.match(policy, /allow_implicit_invocation:\s*false/);
  }
});

test('uninstalling Codex takes the generated policy files with it', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-codex-policy-clean-'));

  await installSelectedSkills({
    targetId: 'codex',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '5.0.2'
  });

  const bugFixPolicy = codexPolicyPath(path.join(tempRoot, '.agents', 'skills', 'bug-fix'));
  assert.ok(fs.existsSync(bugFixPolicy));

  await uninstallSkills({ targetIds: ['codex'], scope: 'project', cwd: tempRoot });

  assert.ok(!fs.existsSync(bugFixPolicy));
  assert.ok(!fs.existsSync(path.join(tempRoot, '.agents', 'skills')));
});

test('OpenCode uses the global config directory for user-scoped installs', () => {
  const resolved = resolveTargetPath('opencode', 'user', process.cwd());

  assert.equal(resolved.skillDirectory, path.join('.config', 'opencode', 'skills'));
  assert.equal(resolved.mcpConfigPath, path.join(os.homedir(), '.config', 'opencode', 'opencode.json'));
  assert.equal(resolved.installRoot, path.join(os.homedir(), '.config', 'opencode', 'skills'));
});

test('install uses the Claude CLI for MCP setup instead of editing config files directly', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-install-'));
  const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-bin-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-home-'));
  const logPath = path.join(fakeBin, 'claude-log.txt');
  const originalPath = process.env.PATH;
  const originalUserProfile = process.env.USERPROFILE;
  const originalHome = process.env.HOME;

  if (process.platform === 'win32') {
    const cmdPath = path.join(fakeBin, 'claude.cmd');
    fs.writeFileSync(cmdPath, `@echo off\r\n> "%CLAUDE_LOG%" echo %*\r\n`);
    process.env.CLAUDE_LOG = logPath;
  } else {
    const cmdPath = path.join(fakeBin, 'claude');
    fs.writeFileSync(cmdPath, "#!/bin/sh\nprintf '%s\n' \"$@\" > \"$CLAUDE_LOG\"\n");
    fs.chmodSync(cmdPath, 0o755);
    process.env.CLAUDE_LOG = logPath;
  }

  process.env.PATH = `${fakeBin}${path.delimiter}${originalPath}`;
  // A user-scoped install resolves against the home directory, so isolate it.
  process.env.USERPROFILE = fakeHome;
  process.env.HOME = fakeHome;

  try {
    const claudeResult = await installSelectedSkills({
      targetId: 'claude',
      plugins: ['sdd'],
      scope: 'project',
      cwd: tempRoot,
      version: '1.0.2'
    });

    assert.ok(fs.existsSync(path.join(tempRoot, '.claude', 'skills', 'deep-spec', 'SKILL.md')));
    const expectedCount = getSkillsForGroup('sdd').length;
    assert.equal(claudeResult.installedCount, expectedCount);
    assert.ok(!fs.existsSync(path.join(tempRoot, '.mcp.json')));

    const projectArgs = fs.readFileSync(logPath, 'utf8').trim();
    assert.match(projectArgs, /mcp/);
    assert.match(projectArgs, /add/);
    assert.match(projectArgs, /--scope/);
    assert.match(projectArgs, /project/);
    assert.match(projectArgs, /playwright/);

    await installSelectedSkills({
      targetId: 'claude',
      plugins: ['sdd'],
      scope: 'user',
      cwd: tempRoot,
      version: '1.0.2'
    });

    const userArgs = fs.readFileSync(logPath, 'utf8').trim();
    assert.match(userArgs, /--scope/);
    assert.match(userArgs, /user/);
    assert.ok(fs.existsSync(path.join(fakeHome, '.claude', 'skills', 'deep-spec', 'SKILL.md')), 'the user install belongs in the isolated home');
  } finally {
    process.env.PATH = originalPath;
    process.env.USERPROFILE = originalUserProfile;
    process.env.HOME = originalHome;
    delete process.env.CLAUDE_LOG;
  }

  const codexRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-codex-'));
  await installSelectedSkills({
    targetId: 'codex',
    plugins: ['sdd'],
    scope: 'project',
    cwd: codexRoot,
    version: '1.0.2'
  });

  const codexConfig = fs.readFileSync(path.join(codexRoot, '.codex', 'config.toml'), 'utf8');
  assert.match(codexConfig, /\[mcp_servers\.playwright\]/);
  assert.match(codexConfig, /command = "npx"/);
  assert.match(codexConfig, /args = \["-y", "@playwright\/mcp"\]/);

  assert.ok(fs.existsSync(path.join(codexRoot, '.agents', 'skills', 'deep-spec', 'SKILL.md')));
  assert.ok(!fs.existsSync(path.join(codexRoot, '.codex', 'skills')));

  const opencodeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-opencode-'));
  await installSelectedSkills({
    targetId: 'opencode',
    plugins: ['sdd'],
    scope: 'project',
    cwd: opencodeRoot,
    version: '1.0.2'
  });

  const opencodeConfig = JSON.parse(fs.readFileSync(path.join(opencodeRoot, 'opencode.json'), 'utf8'));
  assert.deepEqual(opencodeConfig.mcp.playwright, {
    type: 'local',
    command: ['npx', '-y', '@playwright/mcp'],
    enabled: true
  });
  assert.equal(opencodeConfig.mcp.servers, undefined);
});

test('the sdd plugin installs the moved workflow and vibecoding skills with their extra files', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-merged-skills-'));

  await installSelectedSkills({
    targetId: 'opencode',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '6.0.0'
  });

  const skillsRoot = path.join(tempRoot, '.opencode', 'skills');
  for (const skillName of ['afk', 'ask-first', 'merge', 'brainstorm', 'commit', 'discard-commits', 'dual-doc', 'history-to-rules', 'runbook']) {
    assert.ok(fs.existsSync(path.join(skillsRoot, skillName, 'SKILL.md')), `${skillName} must be installed`);
  }
  assert.ok(fs.existsSync(path.join(skillsRoot, 'runbook', 'template.html')));
  assert.ok(fs.existsSync(path.join(skillsRoot, 'dual-doc', 'template.html')));
});

test('Cursor installs configure the Playwright MCP server', async () => {
  const cursorRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-cursor-'));

  await installSelectedSkills({
    targetId: 'cursor',
    plugins: ['sdd'],
    scope: 'project',
    cwd: cursorRoot,
    version: '1.0.2'
  });

  const cursorConfig = JSON.parse(fs.readFileSync(path.join(cursorRoot, '.cursor', 'mcp.json'), 'utf8'));
  assert.deepEqual(cursorConfig.mcpServers.playwright, { command: 'npx', args: ['-y', '@playwright/mcp'] });
});

test('existing MCP servers are preserved when the Playwright entry is written', async () => {
  const cursorRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-cursor-merge-'));
  fs.mkdirSync(path.join(cursorRoot, '.cursor'), { recursive: true });
  fs.writeFileSync(
    path.join(cursorRoot, '.cursor', 'mcp.json'),
    JSON.stringify({ mcpServers: { existing: { command: 'node', args: ['server.js'] } } }, null, 2),
    'utf8'
  );

  await installSelectedSkills({
    targetId: 'cursor',
    plugins: ['sdd'],
    scope: 'project',
    cwd: cursorRoot,
    version: '1.0.2'
  });

  const cursorConfig = JSON.parse(fs.readFileSync(path.join(cursorRoot, '.cursor', 'mcp.json'), 'utf8'));
  assert.deepEqual(cursorConfig.mcpServers.existing, { command: 'node', args: ['server.js'] });
  assert.ok(cursorConfig.mcpServers.playwright);

  const codexRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-codex-merge-'));
  fs.mkdirSync(path.join(codexRoot, '.codex'), { recursive: true });
  fs.writeFileSync(
    path.join(codexRoot, '.codex', 'config.toml'),
    '[mcp_servers.existing]\r\ncommand = "node"\r\nargs = ["server.js"]\r\n',
    'utf8'
  );

  await installSelectedSkills({
    targetId: 'codex',
    plugins: ['sdd'],
    scope: 'project',
    cwd: codexRoot,
    version: '1.0.2'
  });

  await installSelectedSkills({
    targetId: 'codex',
    plugins: ['sdd'],
    scope: 'project',
    cwd: codexRoot,
    version: '1.0.2'
  });

  const codexConfig = fs.readFileSync(path.join(codexRoot, '.codex', 'config.toml'), 'utf8');
  assert.match(codexConfig, /\[mcp_servers\.existing\]/);
  assert.match(codexConfig, /args = \["server\.js"\]/);
  assert.equal(codexConfig.match(/\[mcp_servers\.playwright\]/g).length, 1);
  assert.ok(!/(^|[^\r])\n/.test(codexConfig), 'config.toml must keep the CRLF line endings it had');

  const opencodeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-opencode-merge-'));
  fs.writeFileSync(
    path.join(opencodeRoot, 'opencode.json'),
    JSON.stringify({
      model: 'anthropic/claude-sonnet-4-5',
      mcp: {
        servers: { existing: { type: 'remote', url: 'https://mcp.example.com/mcp' } }
      }
    }, null, 2),
    'utf8'
  );

  await installSelectedSkills({
    targetId: 'opencode',
    plugins: ['sdd'],
    scope: 'project',
    cwd: opencodeRoot,
    version: '1.0.2'
  });

  const opencodeConfig = JSON.parse(fs.readFileSync(path.join(opencodeRoot, 'opencode.json'), 'utf8'));
  assert.equal(opencodeConfig.model, 'anthropic/claude-sonnet-4-5');
  assert.deepEqual(opencodeConfig.mcp.servers.existing, { type: 'remote', url: 'https://mcp.example.com/mcp' });
  assert.deepEqual(opencodeConfig.mcp.playwright, {
    type: 'local',
    command: ['npx', '-y', '@playwright/mcp'],
    enabled: true
  });
});

test('an unparseable MCP config file is left untouched', async () => {
  const cursorRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-cursor-broken-'));
  const originalWarn = console.warn;
  const warnings = [];
  const brokenConfig = '{\n  // keep my comment\n  "mcpServers": {\n  }\n';

  fs.mkdirSync(path.join(cursorRoot, '.cursor'), { recursive: true });
  fs.writeFileSync(path.join(cursorRoot, '.cursor', 'mcp.json'), brokenConfig, 'utf8');
  console.warn = (message) => warnings.push(message);

  try {
    await installSelectedSkills({
      targetId: 'cursor',
      plugins: ['sdd'],
      scope: 'project',
      cwd: cursorRoot,
      version: '4.0.0'
    });
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(fs.readFileSync(path.join(cursorRoot, '.cursor', 'mcp.json'), 'utf8'), brokenConfig);
  assert.ok(fs.existsSync(path.join(cursorRoot, '.cursor', 'skills', 'deep-spec', 'SKILL.md')));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /is not valid JSON/);
});

test('reinstalling skills overwrites existing copies by default', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-reinstall-'));

  await installSelectedSkills({
    targetId: 'claude',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '1.0.2'
  });

  await installSelectedSkills({
    targetId: 'claude',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '1.0.2'
  });

  const deepSpecPath = path.join(tempRoot, '.claude', 'skills', 'deep-spec', 'SKILL.md');
  assert.ok(fs.existsSync(deepSpecPath));
});

test('an upgrade removes the skills a pre-4.0.0 install left behind', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-upgrade-'));
  const skillsRoot = path.join(tempRoot, '.cursor', 'skills');
  // A pre-4.0.0 install: skills dropped in 4.0.0, skills retired in 5.0.0, a skill retired
  // earlier, one that survives, and one that is not ours.
  const legacySkills = ['deep-spec', 'enhancement', 'feature-developer', 'feature-e2e-verifier', 'glossary-builder', 'handoff-resume', 'implementer', 'init-feature', 'my-own-skill'];

  for (const skillName of legacySkills) {
    fs.mkdirSync(path.join(skillsRoot, skillName), { recursive: true });
    fs.writeFileSync(path.join(skillsRoot, skillName, 'SKILL.md'), `# ${skillName}\n`, 'utf8');
  }

  fs.writeFileSync(
    path.join(tempRoot, '.cursor', 'sdd.json'),
    JSON.stringify({ version: '3.1.1', plugins: ['sdd', 'vibecoding'], installedAt: '2026-01-01T00:00:00.000Z' }, null, 2),
    'utf8'
  );

  const result = await installSelectedSkills({
    targetId: 'cursor',
    plugins: Object.keys(getSkillGroups()),
    scope: 'project',
    cwd: tempRoot,
    version: '4.0.0'
  });

  assert.deepEqual(result.removedSkills, ['enhancement', 'feature-developer', 'feature-e2e-verifier', 'glossary-builder', 'handoff-resume', 'implementer', 'init-feature']);

  for (const removedSkill of ['enhancement', 'feature-developer', 'feature-e2e-verifier', 'glossary-builder', 'handoff-resume', 'implementer', 'init-feature']) {
    assert.ok(!fs.existsSync(path.join(skillsRoot, removedSkill)), `${removedSkill} must be pruned`);
  }

  assert.ok(fs.existsSync(path.join(skillsRoot, 'load-project-features', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(skillsRoot, 'my-own-skill', 'SKILL.md')), 'skills that are not SDD skills must survive');

  const metadata = JSON.parse(fs.readFileSync(path.join(tempRoot, '.cursor', 'sdd.json'), 'utf8'));
  const expectedSkills = getSkillsForGroup('sdd').sort();
  assert.equal(metadata.version, '4.0.0');
  assert.deepEqual(metadata.skills, expectedSkills);
});

test('an upgrade from a legacy vibecoding install keeps its skills and list counts them', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-legacy-vibecoding-'));
  const cursorRoot = path.join(tempRoot, '.cursor');
  const skillsRoot = path.join(cursorRoot, 'skills');
  const originalCwd = process.cwd();
  const legacySkills = ['afk', 'ask-first', 'merge'];

  for (const skillName of legacySkills) {
    createSkillDirectory(skillsRoot, skillName);
  }

  fs.writeFileSync(path.join(cursorRoot, 'sdd.json'), JSON.stringify({
    version: '5.1.1',
    plugins: ['vibecoding'],
    skills: legacySkills,
    installedAt: '2026-01-01T00:00:00.000Z'
  }, null, 2), 'utf8');

  try {
    process.chdir(tempRoot);
    const listed = await run(['list']);
    assert.match(listed, /vibecoding \(3\/3 skills\)/);

    const output = await run(['install', '--non-interactive', '--target', 'cursor']);
    assert.match(output, new RegExp(`Installed ${getSkillsForGroup('sdd').length} skills`));
    assert.doesNotMatch(output, /Removed/);
  } finally {
    process.chdir(originalCwd);
  }

  const metadata = JSON.parse(fs.readFileSync(path.join(cursorRoot, 'sdd.json'), 'utf8'));
  assert.deepEqual(metadata.plugins, ['sdd']);
  assert.deepEqual(metadata.skills, getSkillsForGroup('sdd').sort());

  for (const skillName of [...legacySkills, 'deep-spec', 'runbook']) {
    assert.ok(fs.existsSync(path.join(skillsRoot, skillName, 'SKILL.md')), `${skillName} must survive the upgrade`);
  }
});

test('an upgrade removes skills retired from the package', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-retired-skills-'));
  const cursorRoot = path.join(tempRoot, '.cursor');
  const skillsRoot = path.join(cursorRoot, 'skills');
  const originalCwd = process.cwd();
  const retired = ['feature-tdd', 'spec-to-task', 'git-cleanup-playwright-artifacts', 'deploy', 'incident', 'release'];

  for (const skillName of [...retired, 'commit']) {
    createSkillDirectory(skillsRoot, skillName);
  }

  fs.writeFileSync(path.join(cursorRoot, 'sdd.json'), JSON.stringify({
    version: '6.0.0',
    plugins: ['sdd'],
    skills: [...retired, 'commit'],
    installedAt: '2026-01-01T00:00:00.000Z'
  }, null, 2), 'utf8');

  try {
    process.chdir(tempRoot);
    const output = await run(['install', '--non-interactive', '--target', 'cursor']);
    assert.match(output, new RegExp(`Installed ${getSkillsForGroup('sdd').length} skills`));
    assert.match(output, /Removed 6 skill\(s\)/);
  } finally {
    process.chdir(originalCwd);
  }

  for (const skillName of retired) {
    assert.ok(!fs.existsSync(path.join(skillsRoot, skillName)), `${skillName} must be removed on upgrade`);
  }
  assert.ok(fs.existsSync(path.join(skillsRoot, 'commit', 'SKILL.md')));
});

test('cleanup never follows a path out of the install root', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-cleanup-safety-'));
  const cursorRoot = path.join(tempRoot, '.cursor');

  fs.mkdirSync(path.join(cursorRoot, 'outside'), { recursive: true });
  fs.writeFileSync(path.join(cursorRoot, 'outside', 'keep.txt'), 'keep\n', 'utf8');
  fs.writeFileSync(
    path.join(cursorRoot, 'sdd.json'),
    JSON.stringify({
      version: '4.0.0',
      plugins: ['sdd'],
      skills: ['../outside', '.', '..', 'absent-skill'],
      installedAt: '2026-01-01T00:00:00.000Z'
    }, null, 2),
    'utf8'
  );

  const result = await installSelectedSkills({
    targetId: 'cursor',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '4.0.0'
  });

  assert.deepEqual(result.removedSkills, []);
  assert.ok(fs.existsSync(path.join(cursorRoot, 'outside', 'keep.txt')));
  assert.ok(fs.existsSync(path.join(cursorRoot, 'skills', 'deep-spec', 'SKILL.md')));
});

test('a pre-4.0.0 Codex skill directory is cleaned up when its record proves it is ours', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-codex-legacy-'));
  const legacySkillsRoot = path.join(tempRoot, '.codex', 'skills');

  createSkillDirectory(legacySkillsRoot, 'deep-spec');
  createSkillDirectory(legacySkillsRoot, 'handoff-resume');
  createSkillDirectory(legacySkillsRoot, 'not-ours');

  // Without the old metadata file the directory is not proven to be ours, so leave it alone.
  const first = await installSelectedSkills({
    targetId: 'codex',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '4.1.0'
  });

  assert.deepEqual(first.legacyCodexSkills, []);
  assert.ok(fs.existsSync(path.join(legacySkillsRoot, 'deep-spec', 'SKILL.md')));

  fs.writeFileSync(
    path.join(tempRoot, '.codex', 'sdd.json'),
    JSON.stringify({ version: '3.1.1', plugins: ['sdd'], installedAt: '2026-01-01T00:00:00.000Z' }, null, 2),
    'utf8'
  );

  const second = await installSelectedSkills({
    targetId: 'codex',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '4.1.0'
  });

  assert.deepEqual(second.legacyCodexSkills, ['deep-spec', 'handoff-resume']);
  assert.deepEqual(fs.readdirSync(legacySkillsRoot).sort(), ['not-ours'], 'skills SDD does not own must survive');
  assert.ok(!fs.existsSync(path.join(tempRoot, '.codex', 'sdd.json')), 'the stale record is removed');
  assert.ok(fs.existsSync(path.join(tempRoot, '.agents', 'skills', 'deep-spec', 'SKILL.md')));
});

test('uninstall removes the recorded skills, the metadata file, and the Playwright MCP server', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-'));
  const skillsRoot = path.join(tempRoot, '.cursor', 'skills');

  await installSelectedSkills({
    targetId: 'cursor',
    plugins: Object.keys(getSkillGroups()),
    scope: 'project',
    cwd: tempRoot,
    version: '4.0.0'
  });

  createSkillDirectory(skillsRoot, 'my-own-skill');

  const result = await uninstallSkills({ targetIds: ['cursor'], scope: 'project', cwd: tempRoot });

  assert.equal(result.foundInstallation, true);
  assert.deepEqual(result.removedSkills, getSkillsForGroup('sdd').sort());
  assert.equal(result.targets[0].removedMetadata, true);
  assert.equal(result.targets[0].mcp, 'removed');
  assert.ok(!fs.existsSync(path.join(tempRoot, '.cursor', 'sdd.json')));
  assert.ok(!fs.existsSync(path.join(tempRoot, '.cursor', 'mcp.json')), 'a config file that only held our server is dropped');
  assert.ok(!fs.existsSync(path.join(skillsRoot, 'deep-spec')));
  assert.ok(fs.existsSync(path.join(skillsRoot, 'my-own-skill', 'SKILL.md')));
});

test('uninstall keeps MCP servers and skills it does not own', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-keep-'));
  const cursorRoot = path.join(tempRoot, '.cursor');
  const skillsRoot = path.join(cursorRoot, 'skills');

  fs.mkdirSync(cursorRoot, { recursive: true });
  fs.writeFileSync(path.join(cursorRoot, 'mcp.json'), JSON.stringify({
    mcpServers: {
      existing: { command: 'node', args: ['server.js'] },
      playwright: { command: 'npx', args: ['-y', '@playwright/mcp'] }
    }
  }, null, 2), 'utf8');
  fs.writeFileSync(path.join(cursorRoot, 'sdd.json'), JSON.stringify({
    version: '4.0.0',
    plugins: ['sdd'],
    skills: ['deep-spec', 'sdd-review'],
    installedAt: '2026-01-01T00:00:00.000Z'
  }, null, 2), 'utf8');
  createSkillDirectory(skillsRoot, 'deep-spec');
  createSkillDirectory(skillsRoot, 'sdd-review');
  // An SDD skill the record does not mention, e.g. a copy skills.sh left behind.
  createSkillDirectory(skillsRoot, 'ask-first');
  createSkillDirectory(skillsRoot, 'other-tool-skill');

  const result = await uninstallSkills({ targetIds: ['cursor'], scope: 'project', cwd: tempRoot });

  assert.deepEqual(result.removedSkills, ['ask-first', 'deep-spec', 'sdd-review']);
  const config = JSON.parse(fs.readFileSync(path.join(cursorRoot, 'mcp.json'), 'utf8'));
  assert.deepEqual(config.mcpServers, { existing: { command: 'node', args: ['server.js'] } });
  assert.ok(fs.existsSync(path.join(skillsRoot, 'other-tool-skill', 'SKILL.md')));
  assert.ok(!fs.existsSync(path.join(skillsRoot, 'deep-spec')));
});

test('uninstall removes a pre-4.0.0 installation whose metadata only lists plugin ids', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-legacy-'));
  const cursorRoot = path.join(tempRoot, '.cursor');
  const skillsRoot = path.join(cursorRoot, 'skills');

  for (const skillName of ['deep-spec', 'feature-developer', 'handoff', 'my-own-skill']) {
    createSkillDirectory(skillsRoot, skillName);
  }

  fs.writeFileSync(path.join(cursorRoot, 'sdd.json'), JSON.stringify({
    version: '3.1.1',
    plugins: ['core', 'frontend'],
    installedAt: '2026-01-01T00:00:00.000Z'
  }, null, 2), 'utf8');

  const result = await uninstallSkills({ targetIds: ['cursor'], scope: 'project', cwd: tempRoot });

  assert.deepEqual(result.removedSkills, ['deep-spec', 'feature-developer', 'handoff']);
  assert.deepEqual(fs.readdirSync(skillsRoot), ['my-own-skill']);
  assert.ok(!fs.existsSync(path.join(cursorRoot, 'sdd.json')));
});

test('uninstall clears a pre-4.0.0 Codex directory without touching unrecorded skills', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-codex-'));
  const legacySkillsRoot = path.join(tempRoot, '.codex', 'skills');

  createSkillDirectory(legacySkillsRoot, 'implementer');
  createSkillDirectory(legacySkillsRoot, 'handoff-resume');
  createSkillDirectory(legacySkillsRoot, 'not-ours');
  createSkillDirectory(path.join(tempRoot, '.agents', 'skills'), 'deep-spec');
  fs.writeFileSync(path.join(tempRoot, '.codex', 'sdd.json'), JSON.stringify({
    version: '3.1.1',
    plugins: ['core'],
    installedAt: '2026-01-01T00:00:00.000Z'
  }, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(tempRoot, '.codex', 'config.toml'),
    '[mcp_servers.playwright]\r\ncommand = "npx"\r\nargs = ["-y", "@playwright/mcp"]\r\n\r\n[mcp_servers.existing]\r\ncommand = "node"\r\nargs = ["server.js"]\r\n',
    'utf8'
  );

  const result = await uninstallSkills({ targetIds: ['codex'], scope: 'project', cwd: tempRoot });

  assert.deepEqual(result.removedSkills, []);
  assert.deepEqual(result.targets[0].legacyCodexSkills, ['handoff-resume', 'implementer']);
  assert.deepEqual(fs.readdirSync(legacySkillsRoot), ['not-ours']);
  assert.ok(!fs.existsSync(path.join(tempRoot, '.codex', 'sdd.json')));
  assert.ok(fs.existsSync(path.join(tempRoot, '.agents', 'skills', 'deep-spec', 'SKILL.md')), 'an unrecorded directory is never touched');

  const codexConfig = fs.readFileSync(path.join(tempRoot, '.codex', 'config.toml'), 'utf8');
  assert.ok(!codexConfig.includes('[mcp_servers.playwright]'));
  assert.match(codexConfig, /\[mcp_servers\.existing\]/);
  assert.ok(!/(^|[^\r])\n/.test(codexConfig), 'config.toml must keep the CRLF line endings it had');
});

test('uninstall --dry-run reports the cleanup without changing anything', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-dry-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-dry-home-'));
  const originalCwd = process.cwd();
  const originalUserProfile = process.env.USERPROFILE;
  const originalHome = process.env.HOME;
  const expectedSkills = getSkillsForGroup('sdd').length;

  await installSelectedSkills({
    targetId: 'cursor',
    plugins: Object.keys(getSkillGroups()),
    scope: 'project',
    cwd: tempRoot,
    version: '4.0.0'
  });

  const result = await uninstallSkills({ targetIds: ['cursor'], scope: 'project', cwd: tempRoot, dryRun: true });

  assert.equal(result.removedSkills.length, expectedSkills);
  assert.equal(result.targets[0].mcp, 'would-remove');
  assert.ok(fs.existsSync(path.join(tempRoot, '.cursor', 'sdd.json')), 'the metadata file survives a dry run');
  assert.ok(fs.existsSync(path.join(tempRoot, '.cursor', 'skills', 'deep-spec', 'SKILL.md')));

  try {
    process.chdir(tempRoot);
    process.env.USERPROFILE = fakeHome;
    process.env.HOME = fakeHome;
    const output = await run(['uninstall', '--target', 'cursor', '--dry-run']);
    assert.match(output, /Dry run: nothing was removed\./);
  } finally {
    process.chdir(originalCwd);
    process.env.USERPROFILE = originalUserProfile;
    process.env.HOME = originalHome;
  }

  assert.ok(fs.existsSync(path.join(tempRoot, '.cursor', 'skills', 'deep-spec', 'SKILL.md')));
});

test('uninstall --keep-mcp leaves the Playwright server registered', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-keepmcp-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-keepmcp-home-'));
  const originalCwd = process.cwd();
  const originalUserProfile = process.env.USERPROFILE;
  const originalHome = process.env.HOME;

  await installSelectedSkills({
    targetId: 'cursor',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '4.0.0'
  });

  const result = await uninstallSkills({ targetIds: ['cursor'], scope: 'project', cwd: tempRoot, removeMcp: false });

  assert.equal(result.targets[0].mcp, 'kept');
  assert.ok(!fs.existsSync(path.join(tempRoot, '.cursor', 'skills', 'deep-spec')));

  const config = JSON.parse(fs.readFileSync(path.join(tempRoot, '.cursor', 'mcp.json'), 'utf8'));
  assert.ok(config.mcpServers.playwright);

  await installSelectedSkills({
    targetId: 'cursor',
    plugins: ['sdd'],
    scope: 'project',
    cwd: tempRoot,
    version: '4.0.0'
  });

  try {
    process.chdir(tempRoot);
    process.env.USERPROFILE = fakeHome;
    process.env.HOME = fakeHome;
    const output = await run(['uninstall', '--target', 'cursor', '--keep-mcp']);
    assert.match(output, /The Playwright MCP server was kept/);
  } finally {
    process.chdir(originalCwd);
    process.env.USERPROFILE = originalUserProfile;
    process.env.HOME = originalHome;
  }
});

test('uninstall handles the Claude MCP cleanup, missing CLI included', async () => {
  const originalPath = process.env.PATH;
  const originalWarn = console.warn;
  const warnings = [];

  const writeClaudeStub = (binDirectory, windowsBody, posixBody) => {
    if (process.platform === 'win32') {
      fs.writeFileSync(path.join(binDirectory, 'claude.cmd'), windowsBody);
    } else {
      const cmdPath = path.join(binDirectory, 'claude');
      fs.writeFileSync(cmdPath, posixBody);
      fs.chmodSync(cmdPath, 0o755);
    }

    process.env.PATH = `${binDirectory}${path.delimiter}${originalPath}`;
  };

  const writeClaudeInstall = (root, mcpConfig) => {
    createSkillDirectory(path.join(root, '.claude', 'skills'), 'deep-spec');
    fs.writeFileSync(path.join(root, '.claude', 'sdd.json'), JSON.stringify({
      version: '4.0.0',
      plugins: ['sdd'],
      skills: ['deep-spec'],
      installedAt: '2026-01-01T00:00:00.000Z'
    }, null, 2), 'utf8');

    if (mcpConfig !== undefined) {
      fs.writeFileSync(path.join(root, '.mcp.json'), mcpConfig, 'utf8');
    }
  };

  console.warn = (message) => warnings.push(message);

  try {
    // The CLI is installed and reports there is no server to remove.
    const absentRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-claude-absent-'));
    const absentBin = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-absent-'));

    writeClaudeStub(
      absentBin,
      '@echo off\r\necho No MCP server named playwright was found 1>&2\r\nexit /b 1\r\n',
      "#!/bin/sh\nprintf '%s\n' 'No MCP server named playwright was found' >&2\nexit 1\n"
    );
    writeClaudeInstall(absentRoot);

    const absentResult = await uninstallSkills({ targetIds: ['claude'], scope: 'project', cwd: absentRoot });

    assert.equal(absentResult.targets[0].mcp, 'absent');
    assert.deepEqual(absentResult.removedSkills, ['deep-spec']);

    // A missing CLI falls back to editing .mcp.json directly.
    const fallbackRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-claude-fallback-'));
    const fallbackBin = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-missing-cleanup-'));

    writeClaudeStub(
      fallbackBin,
      "@echo off\r\necho 'claude' is not recognized as an internal or external command 1>&2\r\nexit /b 1\r\n",
      '#!/bin/sh\necho "claude: command not found" >&2\nexit 1\n'
    );
    writeClaudeInstall(fallbackRoot, JSON.stringify({
      mcpServers: {
        existing: { command: 'node', args: ['server.js'] },
        playwright: { command: 'npx', args: ['-y', '@playwright/mcp'] }
      }
    }, null, 2));

    const fallbackResult = await uninstallSkills({ targetIds: ['claude'], scope: 'project', cwd: fallbackRoot });

    assert.equal(fallbackResult.targets[0].mcp, 'removed');
    assert.ok(warnings.some((message) => /Claude CLI was not found/.test(message)));

    const fallbackConfig = JSON.parse(fs.readFileSync(path.join(fallbackRoot, '.mcp.json'), 'utf8'));
    assert.deepEqual(fallbackConfig.mcpServers, { existing: { command: 'node', args: ['server.js'] } });

    // An MCP config that cannot be parsed is reported and left untouched.
    const brokenRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-claude-broken-'));
    const brokenConfig = '{\n  // keep my comment\n  "mcpServers": {\n  }\n';

    writeClaudeInstall(brokenRoot, brokenConfig);

    const brokenResult = await uninstallSkills({ targetIds: ['claude'], scope: 'project', cwd: brokenRoot });

    assert.equal(brokenResult.targets[0].mcp, 'skipped');
    assert.deepEqual(brokenResult.removedSkills, ['deep-spec']);
    assert.equal(fs.readFileSync(path.join(brokenRoot, '.mcp.json'), 'utf8'), brokenConfig);
    assert.ok(warnings.some((message) => /is not valid JSON/.test(message)));
  } finally {
    process.env.PATH = originalPath;
    console.warn = originalWarn;
  }
});

test('uninstall reports the absence of an installation', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-none-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-uninstall-none-home-'));
  const originalCwd = process.cwd();
  const originalUserProfile = process.env.USERPROFILE;
  const originalHome = process.env.HOME;

  createSkillDirectory(path.join(tempRoot, '.cursor', 'skills'), 'deep-spec');

  const result = await uninstallSkills({ targetIds: ['cursor'], scope: 'project', cwd: tempRoot });

  assert.equal(result.foundInstallation, false);
  assert.ok(fs.existsSync(path.join(tempRoot, '.cursor', 'skills', 'deep-spec', 'SKILL.md')), 'a directory without a record is never touched');

  try {
    process.chdir(tempRoot);
    process.env.USERPROFILE = fakeHome;
    process.env.HOME = fakeHome;
    const output = await run(['uninstall', '--target', 'cursor']);
    assert.match(output, /No SDD installation was found/);
  } finally {
    process.chdir(originalCwd);
    process.env.USERPROFILE = originalUserProfile;
    process.env.HOME = originalHome;
  }
});

test('duplicate Claude MCP server entries are treated as a successful no-op', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-duplicate-mcp-'));
  const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-duplicate-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-duplicate-home-'));
  const originalPath = process.env.PATH;
  const originalUserProfile = process.env.USERPROFILE;
  const originalHome = process.env.HOME;

  if (process.platform === 'win32') {
    const cmdPath = path.join(fakeBin, 'claude.cmd');
    fs.writeFileSync(cmdPath, '@echo off\r\nif "%1"=="mcp" if "%2"=="add" echo MCP server playwright already exists in user config 1>&2\r\nexit /b 1\r\n');
  } else {
    const cmdPath = path.join(fakeBin, 'claude');
    fs.writeFileSync(cmdPath, "#!/bin/sh\nprintf '%s\n' 'MCP server playwright already exists in user config' >&2\nexit 1\n");
    fs.chmodSync(cmdPath, 0o755);
  }

  process.env.PATH = `${fakeBin}${path.delimiter}${originalPath}`;
  // A user-scoped install resolves against the home directory, so isolate it.
  process.env.USERPROFILE = fakeHome;
  process.env.HOME = fakeHome;

  try {
    await assert.doesNotReject(() => installSelectedSkills({
      targetId: 'claude',
      plugins: ['sdd'],
      scope: 'user',
      cwd: tempRoot,
      version: '1.0.2'
    }));

    assert.ok(fs.existsSync(path.join(fakeHome, '.claude', 'skills', 'deep-spec', 'SKILL.md')), 'the user install belongs in the isolated home');
  } finally {
    process.env.PATH = originalPath;
    process.env.USERPROFILE = originalUserProfile;
    process.env.HOME = originalHome;
  }
});

test('help output includes install, uninstall, and version commands', async () => {
  const output = await run(['--help']);
  assert.match(output, /Usage:/);
  assert.match(output, /install/);
  assert.match(output, /uninstall/);
  assert.doesNotMatch(output, /workflow/);
  assert.match(output, /--target <claude\|cursor\|codex\|opencode>/);
  assert.match(output, /--non-interactive/);
  assert.match(output, /--keep-mcp/);
  assert.match(output, /--dry-run/);
  assert.doesNotMatch(output, /--scope/);
  assert.match(output, /--version/);
});

test('install and uninstall reject a --target flag without a value', async () => {
  await assert.rejects(
    () => run(['install', '--non-interactive', '--target']),
    /Missing value for --target/
  );

  await assert.rejects(
    () => run(['uninstall', '--target']),
    /Missing value for --target/
  );
});

test('list reports the installation state of every supported target', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-list-'));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-list-home-'));
  const originalCwd = process.cwd();
  const originalUserProfile = process.env.USERPROFILE;
  const originalHome = process.env.HOME;
  const sddSkillCount = getSkillsForGroup('sdd').length;

  try {
    process.chdir(tempRoot);
    process.env.USERPROFILE = fakeHome;
    process.env.HOME = fakeHome;

    const emptyOutput = await run(['list']);
    assert.match(emptyOutput, /Claude Code: not installed/);
    assert.match(emptyOutput, /Cursor: not installed/);
    assert.match(emptyOutput, /Codex: not installed/);
    assert.match(emptyOutput, /OpenCode: not installed/);

    await installSelectedSkills({
      targetId: 'cursor',
      plugins: ['sdd'],
      scope: 'project',
      cwd: tempRoot,
      version: '4.0.0'
    });

    const output = await run(['list']);
    assert.match(output, new RegExp(`Cursor: project: sdd \\(${sddSkillCount}/${sddSkillCount} skills\\)`));
    assert.match(output, /Claude Code: not installed/);
    assert.match(output, /OpenCode: not installed/);
  } finally {
    process.chdir(originalCwd);
    process.env.USERPROFILE = originalUserProfile;
    process.env.HOME = originalHome;
  }
});

test('a missing Claude CLI falls back to writing .mcp.json instead of failing', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-fallback-'));
  const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-claude-missing-'));
  const originalPath = process.env.PATH;
  const originalWarn = console.warn;
  const warnings = [];

  if (process.platform === 'win32') {
    fs.writeFileSync(
      path.join(fakeBin, 'claude.cmd'),
      "@echo off\r\necho 'claude' is not recognized as an internal or external command 1>&2\r\nexit /b 1\r\n"
    );
  } else {
    const cmdPath = path.join(fakeBin, 'claude');
    fs.writeFileSync(cmdPath, '#!/bin/sh\necho "claude: command not found" >&2\nexit 1\n');
    fs.chmodSync(cmdPath, 0o755);
  }

  process.env.PATH = `${fakeBin}${path.delimiter}${originalPath}`;
  console.warn = (message) => warnings.push(message);

  try {
    await installSelectedSkills({
      targetId: 'claude',
      plugins: ['sdd'],
      scope: 'project',
      cwd: tempRoot,
      version: '4.0.0'
    });
  } finally {
    process.env.PATH = originalPath;
    console.warn = originalWarn;
  }

  const fallbackConfig = JSON.parse(fs.readFileSync(path.join(tempRoot, '.mcp.json'), 'utf8'));
  assert.deepEqual(fallbackConfig.mcpServers.playwright, { command: 'npx', args: ['-y', '@playwright/mcp'] });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Claude CLI was not found/);
});

test('target selection starts with every target selected, toggles, selects all or none, and requires a selection', () => {
  let state = createTargetSelectionState();
  const key = (name, extra = {}) => ({ name, ...extra });

  assert.deepEqual([...state.selected], ['claude', 'cursor', 'codex', 'opencode']);
  state = applyTargetKey(state, key('space'));
  assert.equal(state.selected.has('claude'), false);
  state = applyTargetKey(state, key('a'));
  assert.equal(state.selected.size, 4);
  state = applyTargetKey(state, key('a'));
  assert.equal(state.selected.size, 0);

  state = applyTargetKey(state, key('return'));
  assert.equal(state.done, undefined);
  assert.match(state.message, /Select at least one target/);

  state = applyTargetKey(state, key('a'));
  assert.equal(state.selected.size, 4);
  state = applyTargetKey(state, key('down'));
  state = applyTargetKey(state, key('space'));
  assert.equal(state.selected.size, 3);
  assert.equal(state.cursor, 1);
  state = applyTargetKey(state, key('up'));
  assert.equal(state.cursor, 0);

  state = applyTargetKey(state, key('c', { ctrl: true }));
  assert.equal(state.cancelled, true);
});

test('promptTargets selects multiple targets with arrow keys, space, and enter', async () => {
  const input = new PassThrough();
  let output = '';
  const out = { write(chunk) { output += chunk; return true; } };
  const pending = promptTargets(input, out);

  input.write(' '); // Claude Code off
  input.write('\x1b[B'); // Cursor
  input.write('\x1b[B'); // Codex
  input.write(' '); // Codex off
  input.write('\r');

  assert.deepEqual(await pending, ['cursor', 'opencode']);
  assert.match(output, /Select target\(s\):/);
  assert.match(output, /\u25C9 Cursor/);
  assert.match(output, /\u25C9 OpenCode/);
  assert.match(output, /\u25CB Claude Code/);
  assert.match(output, /\u25CB Codex/);
});

test('promptTargets blocks an empty confirmation and A selects all', async () => {
  const input = new PassThrough();
  let output = '';
  const out = { write(chunk) { output += chunk; return true; } };
  const pending = promptTargets(input, out);

  input.write('a'); // none
  input.write('\r');
  input.write('a'); // all
  input.write('\r');

  assert.deepEqual(await pending, ['claude', 'cursor', 'codex', 'opencode']);
  assert.match(output, /Select at least one target/);
});

test('promptTargets cancels cleanly on Ctrl+C', async () => {
  const input = new PassThrough();
  const out = { write() { return true; } };
  const pending = promptTargets(input, out);

  input.write('\u0003');

  await assert.rejects(pending, (error) => error.name === 'AbortError' && error.code === 'ABORT_ERR');
});

test('the scope prompt defaults to Global and moves like a radio button', async () => {
  let state = createScopeSelectionState();
  assert.equal(state.selected, 'user');
  state = applyScopeKey(state, { name: 'down' });
  assert.equal(state.selected, 'project');
  state = applyScopeKey(state, { name: 'up' });
  assert.equal(state.selected, 'user');
  state = applyScopeKey(state, { name: 'return' });
  assert.equal(state.done, true);

  const input = new PassThrough();
  let output = '';
  const out = { write(chunk) { output += chunk; return true; } };
  const pending = promptScope(input, out);
  input.write('\r');

  assert.equal(await pending, 'user');
  assert.match(output, /Where should SDD be installed\?/);
  assert.match(output, /\u25C9 Global/);
  assert.match(output, /\u25CB Current project/);

  const input2 = new PassThrough();
  let output2 = '';
  const out2 = { write(chunk) { output2 += chunk; return true; } };
  const pending2 = promptScope(input2, out2);
  input2.write('\x1b[B');
  input2.write('\r');

  assert.equal(await pending2, 'project');
  assert.match(output2, /\u25CB Global/);
  assert.match(output2, /\u25C9 Current project/);
});

test('confirmation lists targets', async () => {
  const logs = [];
  const originalLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));

  try {
    const rl = { question: async () => 'y' };
    assert.equal(await promptConfirmation(rl, ['cursor', 'opencode'], ['sdd'], 'project'), true);
  } finally {
    console.log = originalLog;
  }

  assert.ok(logs.some((line) => line.includes('Cursor, OpenCode')));
});

test('interactive install with multiple targets installs every selected target', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-multi-target-'));
  const originalCwd = process.cwd();
  let asked = false;
  let output;

  try {
    process.chdir(tempRoot);
    output = await run(['install'], {
      askInteractive: async () => {
        asked = true;
        return { targetIds: ['cursor', 'opencode'], plugins: ['sdd'], scope: 'project' };
      }
    });
  } finally {
    process.chdir(originalCwd);
  }

  assert.equal(asked, true);
  const [summaries, tip] = output.split('\n\nTip:');
  const lines = summaries.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes(path.join('.cursor', 'skills')));
  assert.ok(lines[1].includes(path.join('.opencode', 'skills')));
  assert.match(tip, /## Engineering Principles/);
  assert.ok(fs.existsSync(path.join(tempRoot, '.cursor', 'skills', 'ask-first', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(tempRoot, '.opencode', 'skills', 'runbook', 'template.html')));
});

test('install prints the engineering principles tip once and leaves agent files untouched', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-engineering-tip-'));
  const originalCwd = process.cwd();
  let output;

  try {
    process.chdir(tempRoot);
    output = await run(['install', '--non-interactive', '--target', 'cursor']);
  } finally {
    process.chdir(originalCwd);
  }

  assert.equal((output.match(/## Engineering Principles/g) || []).length, 1);
  assert.match(output, /Tip: Add these engineering principles to your CLAUDE\.md or AGENTS\.md/);
  assert.match(output, /\*\*Architecture:\*\*/);
  assert.match(output, /\*\*Code Quality:\*\*/);
  assert.match(output, /\*\*Testing:\*\*/);
  assert.match(output, /\*\*UI\/UX:\*\*/);
  assert.equal(fs.existsSync(path.join(tempRoot, 'CLAUDE.md')), false);
  assert.equal(fs.existsSync(path.join(tempRoot, 'AGENTS.md')), false);
});

test('interactive install reports Ctrl+C and declined confirmation without a stack trace', async () => {
  const aborted = await run(['install'], {
    askInteractive: async () => {
      const error = new Error('Aborted with Ctrl+C');
      error.name = 'AbortError';
      error.code = 'ABORT_ERR';
      throw error;
    }
  });
  assert.deepEqual(aborted, { stderr: 'Cancelled.\n', exitCode: 130 });

  const declined = await run(['install'], {
    askInteractive: async () => {
      throw new PromptCancelledError('Installation cancelled.', 1);
    }
  });
  assert.deepEqual(declined, { stderr: 'Installation cancelled.\n', exitCode: 1 });
});
