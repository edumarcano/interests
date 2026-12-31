---
name: remora-audit-documentation
description: Audit documentation for factual drift, purpose, structure, and ownership, or reconcile it when documentation edits are requested. Supports named documents, change ranges, and repository scope.
---

# Maintain documentation

Establish the target root and project instructions. Read
`.remora/standards/engineering.md` and `.remora/standards/documentation.md` if
they are not already in context. Report missing Remora resources as an
installation gap rather than inventing or fetching replacements.

## Establish scope and authorization

Distinguish read-only audit/preview from authorized reconciliation:
- Audits and previews make no edits, including saved reports.
- Explicit reconciliation requests permit necessary documentation edits within
  scope. Source code, dependencies, managed Remora content, Git history, external
  operations, and broad deletion remain out of scope.

Inspect Git status, including relevant untracked files, and resolve any supplied
range or base rather than guessing a branch. With absent `HEAD`, use filesystem
evidence and note that history is unavailable. For a change-scoped task, trace
changed behavior, renames, and removals to affected claims, examples, and
references. For a repository audit, state sampling and exclusions; do not turn a
narrow request into a whole-repo rewrite.

## Assess claims and explanations

Identify each document's purpose, audience, and canonical owner before reviewing
claims. Separate stale claims from accurate dated history and intended behavior
from implemented behavior.

Check relevant commands, working directories, paths, settings/defaults,
interfaces, failure behavior, examples, and terminology. Inspect configuration as
data rather than running discovered commands blindly; execute a check only after
checking its effects and permissions.

Check for duplicated ownership, patch accumulation, missing orientation,
unsupported claims, and anti-slop issues (preambles, decorative em-dashes, filler,
or structured lists better suited to tables). When caveats pile up, recommend a
clean-room section rewrite per `.remora/standards/documentation.md`. Adequate
sections need no changes; no findings is valid.

If code contradicts an approved specification, surface the discrepancy rather than
changing either side to agree. Stop affected edits when intent or ownership needs
a decision; continue unrelated safe work.

## Reconcile when authorized

Choose retention, a targeted claim edit, a clean-room present-tense section
rewrite, consolidation, relocation of history to dated records, or removal of
demonstrated obsolete content.

Preserve unrelated edits in affected files and stop if unexpected newer changes
appear. After editing, re-read the edited sections and affected cross-references,
run applicable local checks within their documented limits, and inspect the diff
and untracked inventory.

## Report the outcome

Follow `.remora/standards/engineering.md`'s reporting rules at proportionate
depth: scope/range/dirty state, findings with locations/consequences and evidence
method, editorial advice kept distinct from factual defects, changes made, checks
actually run, and unexamined areas. Keep results in chat unless saving a report
is requested.
