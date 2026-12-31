---
name: remora-prepare-pr
description: Write, open, or update a concise, reviewer-friendly pull request description (including via PR tools or gh pr create) with relevant proof and required model attribution when known.
---

# Write a pull request description

Establish the target root and project instructions. Read
`.remora/standards/engineering.md` if it is not already in context. Use native host
tools without a separate service or API.

## Inspect the actual diff

Identify the branch, base branch (defaulting to the repository default), and
revision range. Inspect `git diff <base>...HEAD` (and any relevant staged or
untracked changes) rather than guessing history.

Confirm the diff matches the requested scope and that checks or review expected
for the change size are complete. Note unrelated uncommitted files and exclude
them unless asked to include them.

## Write a scannable body

Keep prose direct, active, and free of filler, buzzwords, decorative em-dashes,
and line-by-line commit recitations. Aim for a description scannable in under a
minute without padding small PRs or cramping large ones:

- **Why:** The problem or goal in 1 to 2 sentences.
- **What changed:** Key functional or architectural changes as tight bullets.
- **Verification:** Summarize checks run without dumping raw CI or linter logs.
  When applicable, include real artifact proof (CLI stdout, payload, or visual),
  a local command, and any boundaries CI cannot test.
- **Risks and non-goals:** Call out breaking changes, operational risks, or
  intentional exclusions; omit when there are none.
- **Attribution (required when known):** Unless disabled by project guidance,
  append one line listing every role whose host and model are explicitly known
  from runtime metadata, delegation calls, or user input:
  `Models: <role> (<host> / <model>), <role> (<host> / <model>)`.
  Use the coding host or harness (not the OS) for `<host>`. Include effort only
  when explicitly exposed; never guess names or variants, and omit unknown roles
  (or the whole line if none are known). Preserve prior entries when updating an
  existing PR.

## Boundary

Do not merge a pull request without explicit authorization.
