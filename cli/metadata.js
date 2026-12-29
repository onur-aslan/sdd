import fs from 'node:fs';
import path from 'node:path';

import { getAllSkillNames } from './skills.js';

// Skills that were removed in 4.0.0. A pre-4.0.0 install record only stored plugin ids, so it
// cannot name them; without this list an upgrade would leave them on disk forever.
export const skillsRemovedInFourOh = [
  'backend-enhancement',
  'bug-fix-backend',
  'bug-fix-frontend',
  'feature-developer',
  'feature-implementer',
  'feature-web-developer',
  'frontend-enhancement',
  'implementer',
  'init-feature',
  'sdd-review',
  'spec-test-writer',
  'verify-with-curl',
  'verify-with-playwright-mcp'
];

// Skills that were removed after 4.0.0. Older install records cannot name them either,
// so keep them here so upgrades and full uninstalls can prune them.
const skillsRetiredAfterFourOh = [
  'apply-design',
  'buy-before-build',
  'deploy',
  'design-decisions',
  'enhancement',
  'feature-e2e-verifier',
  'feature-tdd',
  'git-cleanup-playwright-artifacts',
  'glossary-builder',
  'grounded-mode',
  'incident',
  'release',
  'spec-to-task',
  'ui-prompt',
  'using-glossary'
];

// Skill directories that shipped in older releases and are gone today. A legacy install record
// cannot name them, so upgrades and full uninstalls use this list to prune them.
export const retiredSkillNames = [
  ...skillsRemovedInFourOh,
  ...skillsRetiredAfterFourOh,
  'chicago-tdd',
  'code-slop-review',
  'gap-analysis',
  'handoff',
  'handoff-resume',
  'prd-test-writer',
  'prd-to-task',
  'spec-to-prd',
  'ui-heuristic-click-audit',
  'using-playwright-mcp',
  'workflow-gateway',
  'workflow-generator'
];

// Every skill directory this package has ever shipped. A pre-4.0.0 install record only stored
// plugin ids, so a cleanup that starts from such a record has to work from the names themselves.
export function knownSkillNames() {
  return [...getAllSkillNames(), ...retiredSkillNames];
}

// A missing record and an unreadable one are different failures: the first means "SDD is not
// installed here", the second means the install exists but the record cannot be read. Callers
// that report diagnostics use inspectMetadata to tell them apart; readMetadata keeps returning
// null for both so ownership checks stay conservative.
export function inspectMetadata(metadataPath) {
  if (!fs.existsSync(metadataPath)) {
    return { state: 'missing', metadata: null, error: null };
  }

  let text;

  try {
    text = fs.readFileSync(metadataPath, 'utf8');
  } catch (error) {
    return { state: 'unreadable', metadata: null, error };
  }

  try {
    const metadata = JSON.parse(text);

    return metadata && typeof metadata === 'object'
      ? { state: 'ok', metadata, error: null }
      : { state: 'invalid', metadata: null, error: new Error('The metadata file is not a JSON object.') };
  } catch (error) {
    return { state: 'corrupt', metadata: null, error };
  }
}

export function readMetadata(metadataPath) {
  return inspectMetadata(metadataPath).metadata;
}

export function writeMetadata(metadataPath, plugins, version, skills) {
  const metadata = {
    version,
    plugins,
    skills,
    installedAt: new Date().toISOString()
  };

  fs.writeFileSync(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
}

// Only directory names are ever deleted, and only ones this installer recorded itself, so a
// hand-edited metadata file cannot point the cleanup outside the install root.
export function isSafeSkillName(skillName) {
  return typeof skillName === 'string'
    && skillName.length > 0
    && skillName !== '.'
    && skillName !== '..'
    && skillName === path.basename(skillName);
}

// Returns the sorted skill directories that were removed, or that would be removed on a dry run.
export function removeSkillDirectories(installRoot, skillNames, { dryRun = false } = {}) {
  const removed = [];

  for (const skillName of new Set(skillNames)) {
    if (!isSafeSkillName(skillName)) {
      continue;
    }

    const destination = path.join(installRoot, skillName);

    if (!fs.existsSync(destination)) {
      continue;
    }

    if (!dryRun) {
      fs.rmSync(destination, { recursive: true, force: true });
    }

    removed.push(skillName);
  }

  return removed.sort();
}

// Codex 3.1.1 and earlier installed skills to .codex/skills; 4.0.0 uses .agents/skills. The old
// metadata file is what proves the directory was written by this package rather than by hand.
export function findLegacyCodexInstall(baseDir) {
  const skillsRoot = path.resolve(baseDir, '.codex', 'skills');
  const metadataPath = path.resolve(baseDir, '.codex', 'sdd.json');

  if (!fs.existsSync(skillsRoot) || !fs.existsSync(metadataPath)) {
    return null;
  }

  return { skillsRoot, metadataPath };
}
