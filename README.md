# Interests

A lean, cloud-hosted tabletop game of cash flow, liquidity, leverage, and market cycles for 3 to 6 players on mobile.

## Architecture

TypeScript monorepo with strict package boundaries:

- **`apps/web`**: React + Vite mobile client (Felt & Banknote UI, Web Audio sound kit, `localStorage` reconnect). Deployed on Vercel.
- **`apps/worker`**: Cloudflare Worker + SQLite-backed `GameRoom` Durable Object (WebSocket Hibernation API, single-alarm timers, privacy-scoped broadcasts).
- **`packages/v2-engine`**: Pure deterministic reducer, Mulberry32 PRNG, auction/loan/settlement math, and recipient-scoped projections.
- **`packages/v2-protocol`**: Zod schemas and wire types (`ClientEvent`, `ServerMessage`, `RoomSnapshot`).
- **`packages/v2-rules`**: Immutable constants, economy states, starter deck, and secret goals.

## Getting Started

### Prerequisites

- **Node.js**: `24.x` LTS (see `.nvmrc`)
- **pnpm**: `12.3.4` (managed via Corepack)

```bash
corepack enable
pnpm install
```

### Local Development

Start both the local Cloudflare Worker (`127.0.0.1:8787`) and Vite web client (`localhost:5173`):

```bash
pnpm dev
```

Or run them separately with `pnpm dev:worker` and `pnpm dev:web`.

### Verification

```bash
pnpm typecheck    # TypeScript compiler check across all packages
pnpm lint         # Biome linter and formatter check
pnpm test         # Vitest unit and integration test suite
pnpm test:e2e     # Playwright 4-player E2E smoke test
```

## Documentation

- [Tabletop Rules](docs/TABLETOP_RULES.md)
- [Hosting and Architecture](docs/HOSTING_AND_ARCHITECTURE.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [Migration Plan](docs/V2_MIGRATION_PLAN.md)
- [Deployment and Playtest Checklist](docs/DEPLOY_V2.md)

The earlier v1 simulation prototype is preserved under the `archive/v1-sim` git tag, with its historical docs in `docs/archive/v1/`.

## License

Copyright (c) 2026 Eduardo Marcano. All rights reserved. See [LICENSE](LICENSE) for details.
