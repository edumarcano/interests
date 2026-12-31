---
name: remora-prepare-release
description: Prepare a verified release, updating the changelog when used, proposing the next version or tag, and drafting concise release notes without filler.
---

# Prepare a release

Establish the target root and project instructions. Read
`.remora/standards/engineering.md` if it is not already in context. Use native host
tools without a separate service or runtime.

## Pre-flight checks

Inspect the release branch (defaulting to `main`):

1. **Working tree:** Note unrelated local or untracked files and confirm they are
   excluded from the release commit/tag.
2. **Path and secret hygiene:** For shared or public repositories, confirm no
   `.env` files, secrets, or absolute workstation paths are committed.
3. **Verification:** Confirm relevant checks pass (or report what could not be
   run).

## Deliverables

Inspect changes since the latest matching release tag (or full history for an
initial release), excluding merge commits and internal churn. Keep prose direct,
active, and free of celebratory fluff, marketing jargon, or decorative em-dashes:

1. **Changelog:** If the repository keeps one (e.g., `CHANGELOG.md`), update it
   in the working tree using the repository's existing convention.
2. **Version / tag:** Propose the next version or tag and rationale using the
   repository's existing versioning scheme (defaulting to SemVer when none is
   established).
3. **Release notes:** Keep them punchier than the changelog: a brief summary,
   highlights scaled to the release, and a quick-start or install command when
   the repository has one.

## Boundary

Do not create or push a release tag or publish a release without explicit
confirmation.
