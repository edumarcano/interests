# Interests Agent Instructions

Canonical instruction source for AI coding agents (`Interests`). Tool-specific rule files only bridge here and must not duplicate instructions.

## Source of truth (Interests v2)

Interests v2 is a lean, cloud-hosted tabletop game of cash flow, liquidity, leverage, and market cycles.

Authoritative specifications:
- `docs/TABLETOP_RULES.md`: canonical game rules, deck, economy states, auctions, loans, settlement, and scoring.
- `docs/HOSTING_AND_ARCHITECTURE.md`: Cloudflare Workers + Durable Objects backend and Vercel frontend architecture.
- `docs/DESIGN_SYSTEM.md`: Felt & Banknote mobile UI tokens, typography, layout, and Web Audio cues.
- `docs/V2_MIGRATION_PLAN.md`: migration scope and playtest gate.
- `docs/DEPLOY_V2.md`: deployment steps and live-phone playtest checklist.
- `AGENTS.md`: agent operations. Never silently redefine game design or architecture.
- `.remora/standards/engineering.md`: shared engineering baseline and workflow standards.

Legacy v1 reference (do not import or copy mechanics, types, or UI patterns):
- Archived docs live under `docs/archive/v1/` for historical reference only.
- The removed v1 simulation prototype and packages are preserved in git history under annotated tag `archive/v1-sim` (`4c318fd`).

If sources conflict, follow the most specific authoritative source. Agents decide implementation details autonomously, but must never invent unapproved gameplay rules or architectural decisions. Surface open decisions explicitly.

## Repository architecture

Modular TypeScript monorepo with strict one-way dependency directions:
- `apps/web` -> `@interests/v2-protocol`, `@interests/v2-rules`
- `apps/worker` -> `@interests/v2-engine`, `@interests/v2-protocol`, `@interests/v2-rules`
- `@interests/v2-engine` -> `@interests/v2-protocol`, `@interests/v2-rules`
- `@interests/v2-protocol` -> `@interests/v2-rules` (and `zod`)
- `@interests/v2-rules` -> primitives only; no internal package dependencies

Do not introduce reverse dependencies, cross-package relative imports, browser imports of engine internals, or imports from legacy `@interests/{rules,engine,shared,simulation,server}` packages (enforced by `biome.json`).

Package roles:
- `packages/v2-rules`: immutable rule constants, starter deck, secret goals, economy config, and pure goal evaluator.
- `packages/v2-protocol`: Zod schemas and JSON-compatible wire types (`ClientEvent`, `ServerMessage`, `RoomSnapshot`).
- `packages/v2-engine`: pure deterministic reducer, Mulberry32 PRNG, settlement math, and privacy-scoped projections; no I/O, server, or web frameworks.
- `apps/worker`: Cloudflare Worker + SQLite-backed `GameRoom` Durable Object (WebSocket Hibernation API, single-alarm timers, CORS/Origin enforcement, `seatToken` reconnects).
- `apps/web`: React + Vite mobile client (Felt & Banknote UI, Web Audio sound kit, local session persistence); no authoritative game math.

## Determinism and state

- The Durable Object server is authoritative; clients send `ClientEvent` requests and never submit balances, state, or outcomes.
- Engine transitions are deterministic for the same state, event, and seed.
- Gameplay randomness flows strictly through the engine PRNG (`packages/v2-engine/src/rng.ts`). Never use `Math.random()`.
- Rejected events must not mutate state, consume RNG, advance counters, or increment revisions.
- Canonical match state must remain JSON-compatible (plain objects, arrays, strings, safe integers, booleans, `null`). Never store `Date`, `Map`, `Set`, `BigInt`, functions, or class instances.

## Financial correctness

- Store money as exact whole integer dollars (safe integers). Never use floating-point dollars as canonical state.
- Keep loans as one canonical record; derive borrower/lender views instead of mutating duplicate copies.
- Cash, debt, deed ownership, forced liquidation, and Round Slip settlement must be atomic.
- Round settlement occurs exactly once per round.

## Privacy and information boundaries

- Public position, private details: never send full authoritative match state to clients.
- Build recipient-specific allowlisted snapshots (`projectRoomSnapshot`).
- Secret goals and seat tokens must never leak into other players' snapshots, public HTTP responses, logs, or errors.
- Keep paired-state privacy regression tests passing whenever projection code changes.

## Change discipline

- Work on a feature/fix/chore branch. Never commit directly to `main` or merge a PR without explicit user approval.
- Keep each PR focused on one bounded milestone or defect.
- Do not add dependencies, upgrade libraries, or replace tooling without a concrete need.
- Do not install optional global CLIs or modify cloud deployment settings without explicit approval.

## Verification

Required verification checks:
```text
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```
Run `pnpm format` if formatting changes or Biome reports formatting issues. For harness integrity verification, run `python .remora/helpers/install.py --check --target .`.

## Multi-agent handoff & harness

The repository is edited interchangeably by Codex, Cursor, and Antigravity:
- Remora is installed under `.agents/skills/` and `.remora/` as the canonical workflow harness. Follow `.remora/standards/engineering.md` and use the applicable Remora skills. Before drafting, creating, or updating a pull request description, read `.agents/skills/remora-prepare-pr/SKILL.md`. Do not add divergent tool-specific skills or subagents.
- Treat Git, tests, documentation, and PRs as persistent memory; do not rely on prior chat history.
- Keep branches buildable and commits focused on one logical change.
