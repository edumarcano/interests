---
name: remora-fix-regression
description: Diagnose a reported failure or repair a regression through reproduction-first evidence, an explicit fallback protocol, and proportional before/after verification. Diagnosis-only requests remain read-only.
---

# Diagnose or repair a regression

Establish the target root and read `.remora/standards/engineering.md` (if not
already in context) plus applicable root and scoped project instructions.

## Task sizing gate (resume test)

Is this an authorized repair that is localized, unambiguous, and resumable from
the user prompt plus `git diff` alone (single module or small diff, no schema or
public-contract changes)?

- **Fast path:** Skip extra plan/scratch files, extra standard reads
  (`testing.md`, `documentation.md`), and separate-session review. Keep
  reproduction-first mandatory (show failure before touching production code, or
  stop for the fallback protocol). Apply the minimal fix and regression test, run
  the direct test command confirming before/after behavior, inspect `git diff`,
  and hand off concisely.
- **Full path:** Follow the full workflow below.

## Establish the failure and permitted action

Distinguish diagnosis-only (read-only) from an authorized repair. Identify the
observed failure, expected behavior and its authority, environment, revision/local
changes, and reproduction path. Trace the production path to separate a supported
cause from a hypothesis.

## Enforce reproduction-first

Never apply shotgun fixes without demonstrating the defect. Construct a test or
executable command that isolates the failure (red) before modifying production
code. Exercise historical revisions in disposable copies rather than resetting the
active tree.

If reproduction is genuinely blocked (read `.remora/standards/testing.md` if
needed), follow the **explicit fallback protocol** before editing code:
1. Declare the exact reproduction gap.
2. State the root-cause hypothesis backed by source and contract inspection.
3. Propose the fix and verification plan for user confirmation.

## Repair when requested

Fix the supported cause while preserving unrelated behavior, keeping existing
failure signals, and adding a regression test for the gap. Do not weaken tests or
specs to match the defect. Read `.remora/standards/documentation.md` only when
documentation is affected.

Run the reproduction and relevant checks after repair, recording failure before
and success afterward. Review the actual diff proportionally to change size (use
`.agents/skills/remora-review-change/SKILL.md` for multi-module or contract
changes). Hand off with cause/confidence, evidence, repair rationale, protection,
actual outcomes, and residual uncertainty.
