import fs from 'node:fs';
import path from 'node:path';

import { writeMcpConfig } from './mcp.js';
import { findLegacyCodexInstall, knownSkillNames, readMetadata, removeSkillDirectories, writeMetadata } from './metadata.js';
import { hasDisableModelInvocation, writeCodexInvocationPolicy } from './skill-invocation.js';
import { getSkillGroups, getSkillsForGroup } from './skills.js';
import { resolveTargetPath } from './targets.js';

function ensureDirectory(targetPath) {
  fs.mkdirSync(targetPath, { recursive: true });
}

// Codex 3.1.1 and earlier installed skills to .codex/skills; 4.0.0 uses .agents/skills. Codex never
// reads the old directory again, so finish the upgrade by removing the names this package shipped
// there. The old metadata file is what proves the installation is ours; without it the directory is
// left untouched.
function cleanupLegacyCodexInstall(target) {
  if (target.id !== 'codex') {
    return [];
  }

  const legacyInstall = findLegacyCodexInstall(target.baseDir);

  if (!legacyInstall) {
    return [];
  }

  const removed = removeSkillDirectories(legacyInstall.skillsRoot, knownSkillNames());

  if (fs.readdirSync(legacyInstall.skillsRoot).length === 0) {
    fs.rmdirSync(legacyInstall.skillsRoot);
  }

  fs.rmSync(legacyInstall.metadataPath, { force: true });

  return removed;
}

export async function installSelectedSkills({
  targetId = 'claude',
  plugins = Object.keys(getSkillGroups()),
  scope = 'project',
  cwd = process.cwd(),
  version = '1.0.2',
  conflictHandler = null
}) {
  const selected = Array.isArray(plugins) ? plugins : [plugins];
  const consistentPlugins = selected.filter(Boolean);
  const target = resolveTargetPath(targetId, scope, cwd);

  ensureDirectory(target.installRoot);
  const legacyCodexSkills = cleanupLegacyCodexInstall(target);
  let installedCount = 0;
  let codexPolicyFiles = 0;
  const selectedSkills = new Set();

  for (const pluginId of consistentPlugins) {
    const pluginConfig = getSkillGroups()[pluginId];
    if (!pluginConfig) {
      throw new Error(`Plugin "${pluginId}" is missing from this package. The installation cannot continue.`);
    }

    const groupDirectory = path.join(pluginConfig.pluginRoot, 'skills');
    if (!fs.existsSync(groupDirectory)) {
      throw new Error(`Plugin "${pluginId}" is missing from this package. The installation cannot continue.`);
    }

    const skills = getSkillsForGroup(pluginId);

    for (const skillName of skills) {
      selectedSkills.add(skillName);
      const source = path.join(groupDirectory, skillName);
      const destination = path.join(target.installRoot, skillName);

      if (fs.existsSync(destination)) {
        const action = conflictHandler
          ? await conflictHandler({ skillName, destination, source, pluginId })
          : 'overwrite';

        if (action === 'skip') {
          continue;
        }
        if (action === 'abort') {
          throw new Error(`Installation aborted while processing Skill: ${skillName}`);
        }
        if (action === 'overwrite' || action === undefined) {
          fs.rmSync(destination, { recursive: true, force: true });
        }
      }

      fs.cpSync(source, destination, { recursive: true, force: true });
      installedCount += 1;

      // Codex keeps explicit-invocation policy beside the skill instead of in its frontmatter,
      // and a replace above removes whatever the previous run generated there.
      if (target.id === 'codex' && hasDisableModelInvocation(destination)) {
        writeCodexInvocationPolicy(destination);
        codexPolicyFiles += 1;
      }
    }
  }

  // Skills the previous install recorded, plus every name the package has ever shipped when the
  // record predates the skill list in the metadata. Everything written above is exempt through
  // selectedSkills, so a legacy upgrade converges on exactly the skills selected now.
  const previousMetadata = readMetadata(target.metadataPath);
  const previousSkills = Array.isArray(previousMetadata?.skills) ? previousMetadata.skills : [];
  const isLegacyInstall = previousMetadata !== null && previousSkills.length === 0;
  const removedSkills = removeSkillDirectories(
    target.installRoot,
    [...previousSkills, ...(isLegacyInstall ? knownSkillNames() : [])]
      .filter((skillName) => !selectedSkills.has(skillName))
  );

  writeMetadata(target.metadataPath, consistentPlugins, version, [...selectedSkills].sort());
  await writeMcpConfig(target, consistentPlugins, scope, cwd);

  return {
    installedCount,
    codexPolicyFiles,
    removedSkills,
    legacyCodexSkills,
    targetId,
    plugins: consistentPlugins,
    scope,
    installRoot: target.installRoot,
    metadataPath: target.metadataPath,
    mcpConfigPath: target.mcpConfigPath
  };
}
