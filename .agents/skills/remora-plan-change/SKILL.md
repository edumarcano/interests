---
name: remora-plan-change
description: Investigate and plan a scoped development change into phased, verifiable work packets using repository evidence, requirements, and acceptance criteria. Planning remains read-only unless saving a plan is requested.
---

# Plan a change

Establish the target root and read `.remora/standards/engineering.md` (if not
already in context) plus applicable root and scoped project instructions. Follow
its mentoring, adaptive-grilling, and reporting rules.

## Investigate before deciding

Identify the desired outcome, constraints, approved requirements, current behavior,
and acceptance criteria from actual code, tests, configuration, and canonical docs.
Treat details from an external conversation as hypotheses until verified locally.
Separate proposals from established decisions.

Inspect Git state and relevant local changes. Define the complete requested scope,
accounting for functionality already present. Do not execute discovered tooling as
passive inspection.

## Structure into phased work packets

For small, localized changes, keep the plan compact (affected files, approach,
acceptance criteria, and verification command). For larger changes, decompose into
sequential, independently verifiable work packets:

- **Boundaries first:** Settle core types, data models, public contracts, and
  packet boundaries before procedural logic. State explicit non-goals and key edge
  cases.
- **Concrete checkpoints:** For each packet, name verified target paths and
  affected interfaces where known (mark unknown paths or APIs explicitly rather
  than inventing them), acceptance criteria, and verification commands.

Read `.remora/standards/testing.md` or `.remora/standards/documentation.md` only
when test-protection strategy or doc ownership is genuinely unclear. Reuse
existing checks and canonical owners; new tests or docs are not automatic
deliverables. Flag paid API or live external operations with manual verification
steps.

Deliver a self-contained brief usable without prior chat history, staying in chat
or the host plan tool unless saving a file is requested or needed for handoff.
Finish with the plan or explicit decision blocker, checks actually run, and
uncertainty.
