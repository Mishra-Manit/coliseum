---
name: check-branch
description: Run ESLint scoped only to files changed on the current branch vs. main. Much faster than a full-repo lint. Use only when the user asks for lint or asks to check the branch; never runs a typecheck (CI owns that).
---

# Branch-Scoped Lint

Runs ESLint only against files changed on this branch versus `main`. There is no typecheck step: typechecks never run locally in this repo, CI runs `bun run typecheck:fast`.

## Full runnable script

```bash
BASE=${1:-main}
CHANGED=$(git diff "$BASE"...HEAD --name-only --diff-filter=ACMR)
UNCOMMITTED=$(git diff --name-only --diff-filter=ACMR; git ls-files --others --exclude-standard)
CHANGED=$(printf '%s\n%s\n' "$CHANGED" "$UNCOMMITTED" | sort -u | sed '/^$/d')

if [ -z "$CHANGED" ]; then
  echo "No changed files vs $BASE. Nothing to check."
  exit 0
fi

echo "Changed files vs $BASE:"
echo "$CHANGED"

LINT_FILES=$(echo "$CHANGED" | grep -E '^(src|workers|scripts|tests)/.*\.(ts|mjs|cjs|js)$' || true)
echo ""
echo "=== ESLint ==="
if [ -z "$LINT_FILES" ]; then
  echo "No lintable files changed."
else
  echo "$LINT_FILES" | tr '\n' '\0' | xargs -0 bunx eslint
fi
```

`--diff-filter=ACMR` excludes deleted files (they can't be linted). The uncommitted set is included because the user commits, so agent work is usually still in the working tree.

## Usage notes

- Default base is `main`. To diff against another base: `/check-branch origin/main` (for a fresh clone with no local `main`).
- `legacy/` is excluded by the path filter; it is reference-only Python.
- For a whole-repo lint, `bun run lint`; for dead exports, `bun run knip`. Run either only when the user asks.
- Types stay on CI. Reason about type correctness by reading the code.
