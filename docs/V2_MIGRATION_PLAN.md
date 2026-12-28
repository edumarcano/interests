# Interests v2 — Cleanup & Phased Migration Plan

> **Purpose:** Give coding agents a clean, non-destructive reset path from the v1 simulation prototype (`archive/v1-sim`) to the lean, cloud-hosted **Interests v2** tabletop game—without dragging 400KB of v1 docs or 1,167 v1 tests into the new build.

## Step 0: Archive v1 & Reset Agent Context (Do This First)

Before writing any v2 game code:

1. **Tag the v1 milestone:** Create an annotated git tag `archive/v1-sim` on the current `main` commit (`4c318fd`) so the entire v1 simulation engine, Playwright suite, and docs remain preserved in git history without polluting the `v0.1.0`+ SemVer release namespace.
2. **Archive v1 docs:** Move the 6 v1 documents (`GAME_DESIGN.md`, `DECISIONS.md`, `ARCHITECTURE.md`, `DEVELOPMENT.md`, `SIMULATION.md`, `LOCAL_PLAY.md`) into `docs/archive/v1/`.
3. **Update root `AGENTS.md`:** Add a top-level **Interests v2 Authority Notice** (preserving existing repo/Remora/Biome tooling rules) stating:
   - Authoritative specs are strictly `docs/TABLETOP_RULES.md`, `docs/HOSTING_AND_ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, and `docs/V2_MIGRATION_PLAN.md`.
   - **Do not** read or import mechanics, types, or UI patterns from `docs/archive/v1/` or legacy v1 packages.

## What to Keep vs. Replace

| Path | Action | Rationale |
| :--- | :--- | :--- |
| `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `biome.json`, `vitest.config.ts`, `playwright.config.ts` | **Keep & trim** | Solid monorepo/lint/test scaffolding already works. |
| `packages/rules`, `packages/engine`, `packages/shared`, `packages/simulation` | **Archive / Remove** | Hardcoded 4-player underwriting/escrow/lookback model; rebuilding lean in `v2-*` packages is faster and cleaner than refactoring 1,167 v1 tests. |
| `apps/server` | **Replace with `apps/worker`** | Local LAN Node server is superseded by Cloudflare Workers + Durable Objects. |
| `apps/web/src/components/*` (36 v1 components) | **Replace cleanly** | 5-tab v1 dashboard conflicts directly with the Felt & Banknote 1-card layout. |

## Vertical Build Slices (PR-by-PR)

Ship in **4 small, testable PRs**. Each slice must pass Biome, TypeScript, and Vitest before moving on.

### Slice 1 — Pure v2 Engine, Deck & Unit Tests
- Create `packages/v2-rules`, `packages/v2-protocol`, and `packages/v2-engine`.
- Implement the 16-deed starter deck, 6 secret bonus goals, 3 economy states, dynamic `N`-player turn loop (`3 <= N <= 6`), 15s auction reducer, 1-tap loan lifecycle (including forced liquidation order: Index Shares → 70% Deed sale → −$10k penalty), Round Slip settlement, and Net Worth scoring.
- Add focused Vitest coverage (target ~40–60 high-signal tests covering 3-player and 6-player full-match simulations, auction edge cases, loan defaults, and tie-breakers).

### Slice 2 — Cloudflare Durable Object Room Server
- Scaffold `apps/worker` with Wrangler + SQLite-backed `GameRoom` Durable Object.
- Implement `POST /api/rooms`, `POST /api/rooms/:code/join`, and WebSocket Hibernation with `seatToken` reconnects and privacy-scoped snapshots.
- Wire the DO `Alarm` API for the 15s auction clock (with 3s anti-snipe), 10s Round Slip auto-advance, and 45s AFK auto-pass.
- Verify multi-client sync and timer resolution locally with `wrangler dev` + integration tests.

### Slice 3 — Felt & Banknote Mobile UI + Web Audio + Lobby
- Rebuild `apps/web` to match `docs/DESIGN_SYSTEM.md`.
- Implement:
  - **Lobby screen:** Create Room / Join with 4-letter code, player chips (3–6 seats), copyable invite link, Start Match button.
  - **1-Card Game Table:** Top whisper strip, center focal card (`Deed`, `Auction`, `Loan`, `Round Slip`, `Final Podium`), bottom quiet tray, and 4 slide-up ivory sheets (`Hand`, `Goal`, `Table`, `Economy`).
  - **Web Audio Sound Kit:** Card slide, brass bell, coin clink, paper rustle + 1-tap mute toggle.
- Verify layout at both `390×650` and `320×568` viewports with zero overflow.

### Slice 4 — Cloud Deploy & 3–6 Player Playtest Gate
- Deploy `apps/worker` to Cloudflare Workers Free and `apps/web` to Vercel Free.
- Run a Playwright E2E smoke test simulating a 4-player match (lobby join, buy deed, 15s auction bid, 1-tap loan funding, Round Slip, reconnect mid-match, final scoring).
- **Playtest Gate:** Play one live 3–5 player match on real phones with friends before adding any new cards, sound cues, or polish.
