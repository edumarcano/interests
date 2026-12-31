---
name: remora-implement-plan
description: Implement an approved plan or clear scoped development request across phased work packets, including checkpoint verification, empirical artifact proof, and split-axis review.
---

# Implement the agreed outcome

Establish the target root and read `.remora/standards/engineering.md` (if not
already in context) plus applicable root and scoped project instructions.

## Task sizing gate (resume test)

Is the task localized, unambiguous, and resumable from the user prompt plus
`git diff` alone (single module or small diff, no schema, public-contract, or
multi-module boundary changes)?

- **Fast path:** Skip extra plan/scratch files, extra standard reads
  (`testing.md`, `documentation.md`), and separate-session review. Preserve
  unrelated edits, apply the minimal change, run the direct test command
  (confirming exit status and observable output), inspect `git diff`, and hand off
  concisely.
- **Full path:** Follow the checkpointed workflow below.

## Reconcile the request with the repository

An approved plan or clear request is sufficient; treat any supplied ephemeral plan
file as read-only input. Recheck supplied paths, APIs, requirements, and Git/local
state against current implementation. Preserve project decisions and unrelated
changes; surface material contradictions before affected edits.

## Execute across phased checkpoints

Work through one packet at a time (sequentially or via authorized subagents):

- **Verify before advancing:** Run local checks at each packet boundary before
  modifying the next area. Report blocked acceptance criteria instead of guessing.
- **Artifact proof:** Passing tests alone are not enough. Run the real interface
  (CLI command, HTTP payload, diff inspection) and show observable evidence. Never
  weaken a test to bless a defect.
- **External and paid boundaries:** Never trigger live third-party or paid APIs
  silently; mark them unverified with manual verification commands.

Read `.remora/standards/testing.md` only when designing new test strategy or
handling blocked reproduction; read `.remora/standards/documentation.md` only when
changing docs or contracts.

## Split-axis diff review and handoff

Review the actual diff (including staged, unstaged, and relevant untracked files)
using `.agents/skills/remora-review-change/SKILL.md`: evaluate **Axis 1 (Spec
Fulfillment)** and **Axis 2 (Standards & Anti-Slop)** independently, comparing
modified tests against base-revision tests for weakened assertions or deleted
coverage. For delegated or multi-iteration reviews, exclude builder reasoning
history and record a `git write-tree` or diff digest (re-verifying only modified
scope on follow-up edits). Fix demonstrated blocking defects before handoff.

Finish with delivered behavior, check outcomes, artifact evidence, remaining
risks, and unmet criteria. Do not commit, publish, or run external operations
unless requested.
