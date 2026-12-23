# Example bug-fix issue

This file is a local example for testing `sdd fix-bugs --dry-run` with a mock
GitHub provider. It is not a real GitHub issue.

- Source: `github`
- Repository: `onur-aslan/sdd`
- Issue: `#9001`
- Labels: `bug`, `fix-bugs`
- URL: `https://github.com/onur-aslan/sdd/issues/9001`

## Title

`fix-bugs --dry-run` should show the issue URL

## Body

When `sdd fix-bugs --dry-run` prints the selected issues, it only shows the
numeric id and title. The URL is already available in the normalized issue
model, but it is not printed, so it is hard to confirm that the selection came
from the intended provider.

Steps to reproduce:

1. Configure a GitHub source.
2. Run `sdd fix-bugs --dry-run --issues 9001`.
3. Inspect the `Issues:` section.

Actual:

```text
  #9001  fix-bugs --dry-run should show the issue URL
```

Expected:

```text
  #9001  fix-bugs --dry-run should show the issue URL  https://github.com/onur-aslan/sdd/issues/9001
```

Acceptance criteria:

- Keep the existing dry-run output stable.
- Add the issue URL to each dry-run issue line.
- Do not change the per-issue JSON result schema.

## Comments

**alice** (2026-01-01T10:00:00Z)

Reproduced with a local mock provider. The normalized issue object contains the
URL, so this is a rendering issue, not a provider issue.

**maintainer** (2026-01-01T10:05:00Z)

Keep the change limited to the dry-run rendering. The result files and
`summary.json` must stay unchanged.
