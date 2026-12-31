# Installation details

Extended installation, update, and uninstall behavior for the `@onuraslan/sdd` installer.
For the quick start and the install options, see the [root README](../README.md#installation).

## Engineering principles suggestion

After a successful install, the CLI prints the following section once and suggests adding it to
your project's `CLAUDE.md` or `AGENTS.md`. It does not create or modify those files.

```markdown
## Engineering Principles

- **Architecture:** Favor simple, modular designs with clear boundaries, explicit contracts, and minimal coupling. Avoid premature abstractions.
- **Code Quality:** Follow consistent conventions, explicit types, and predictable control flow. Handle failures explicitly and avoid silent errors or unjustified fallbacks.
- **Testing:** Test observable behavior, including meaningful failure paths and edge cases. Add regression tests for bugs and run relevant automated checks.
- **UI/UX:** Follow established UX practices, responsive design, consistent visual hierarchy, and WCAG 2.2 AA accessibility standards.
```

## Codex target: generated policy files

Codex ignores the `disable-model-invocation` flag in `SKILL.md` that Claude Code, Cursor, and OpenCode
honor, and reads an `agents/openai.yaml` file inside each skill directory instead. For the Codex
target, the installer therefore writes that file for every skill whose frontmatter sets the flag; the
flag itself stays the single source of truth, and removing it from a skill stops the file from being
generated on the next install.

## Antigravity

Antigravity reads the same `.agents/skills` directory as the Codex target, so the skills it needs can
be installed with `--target codex`. Antigravity does not have its own installer target here, because
that would write the same files twice; register the Playwright MCP server on the Antigravity side
instead, since this installer does not write an Antigravity MCP config.

## Updating

One command updates both the CLI and the skills, with or without a global install:

```bash
sdd install latest
# or, if you have not installed the CLI globally:
npx @onuraslan/sdd@latest install latest
```

Both upgrade `@onuraslan/sdd` globally, then run the updated CLI with the remaining install options.
Use `install` without `latest` to reinstall skills from the CLI version you already have.

Rerunning the installer removes skills that are no longer shipped; nothing else in the target
directory is touched. `npm update -g @onuraslan/sdd` updates only the global CLI and leaves the
installed skills untouched.

## Uninstall

```bash
npx @onuraslan/sdd@latest uninstall
```

Every target and scope is cleaned up by default. Narrow it down with `--target
<claude|cursor|codex|opencode>` and `--user`, preview with `--dry-run`, or keep the Playwright MCP
server registered with `--keep-mcp`. Only files SDD owns are removed. Removing skills that `skills.sh`
installed does not update its lock file. Policy files the installer generated for Codex are removed
together with the skill directories they live in.

### Other installation paths

Other installation paths are removed by the tool that installed them:

| Install path | How to remove it |
| --- | --- |
| Claude Code plugin marketplace | Remove the plugin through `/plugin` |
| Codex plugin marketplace | Remove it through the Codex plugin manager |
| skills.sh | `npx skills@latest remove` |