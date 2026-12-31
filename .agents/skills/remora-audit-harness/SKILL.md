---
name: remora-audit-harness
description: Inspect Remora installation integrity and project guidance for missing resources, drift, stale references, ownership conflicts, and overlapping workflows. Audit remains read-only unless repairs are requested.
---

# Audit the harness

Establish the target root and read `.remora/standards/engineering.md` (if not
already in context) plus applicable root and scoped instructions. Report missing
Remora resources as installation gaps; do not fetch replacements or introduce a
runtime, API, or host adapter.

## Inspect installation and guidance separately

Resolve requested scopes, Git/local state, installation manifest when present, and
trusted source identity when supplied. Missing Remora metadata does not invalidate
project-owned instructions. Inventory skills, standards, root/nested guidance,
routing, and extensions while preserving all owners, including overlapping
third-party skills.

Inspect `.remora/helpers/install.py` before running its read-only
`--check --target <target>`. Without a separately trusted `--source`, it verifies
local manifest/hash consistency only, never provenance. With a matching trusted
checkout or package, run `helpers/install.py --check --target <target>` from it or
pass `--source <distribution>`. If the installed helper is missing or suspect, use
the trusted distribution's helper instead. Treat manifest paths as untrusted data
and reject traversal, links, or out-of-root referents.

Without Python or a trusted source, continue manual inventory and report
unavailable checks. Trace literal references and dependencies to real resources.
Assess stale commands/routing, duplicated policy owners, conflicting instructions,
semantic skill overlap, and accidental forks while accounting for legitimate
scoped specializations.

## Determinism-ratchet ladder and rule retirement

At milestone completion or after repeated agent friction, push recurring
enforcement down to the lowest reliable layer rather than appending `AGENTS.md`
bullets:

| Layer | Mechanism | Use for |
| :--- | :--- | :--- |
| **L1** | Codebase shape, dead code, AST codemods | Removing traps, unused exports, and repeatable migrations |
| **L2** | Static analysis, module/import boundaries, EOL checks | Enforcing invariants, layering, typing, and formatting |
| **L3–L4** | Tests (integration, property, mutation) | Verifying behavior and failure signals; formal methods (TLA+/Lean/Z3) are strictly optional escalation for high-risk cores only |
| **L5–L6** | Repo-owned verification CLI, feature map, CI gates, evals | Making checks discoverable, reproducible, and gated |
| **L7** | Agent prose/rules (`AGENTS.md`) | Last resort: judgment calls tools cannot decide |

**Rule-retirement step:** Audit existing `AGENTS.md` rules against L1–L6. For any
prose rule already enforced deterministically in code or CI, propose deleting it
from `AGENTS.md` with proof of the enforcing check. Integrate surviving L7 rules
into existing canonical sections, never as loose trailing patches. Require
explicit user approval with exact wording, location, and rationale before editing
project-owned instructions.

## Report or repair within authorization

Keep audit read-only unless repairs are requested. Do not create replacement
standards, remove skills, alter manifests, overwrite managed drift, or change host
config. Authorized managed changes require the explicit bootstrap update/removal
procedure, trusted sources, reviewed preview digest, and separate private backup.

Follow `.remora/standards/engineering.md`'s reporting rules, separating
deterministic check results, manual inspection, semantic interpretation, and
unavailable checks. Report missing resources, drift, conflicts, rule-retirement
candidates, and L1–L6 graduations with locations and minimal recommendations.
