# Interests v2 — Hosting & Realtime Room Architecture

> **Goal:** Zero-friction multiplayer on a public URL for **$0/month**—create a room, share a 4-letter code (or QR/link), and play on 3–6 phones with authoritative 15-second auction timers and seamless mobile reconnects.

## 1. Stack Decision

| Layer | Technology | Why |
| :--- | :--- | :--- |
| **Frontend** | **Vercel** (Vite + React + TypeScript) | Instant previews, custom domain, zero-config static hosting on the free tier. |
| **Realtime Rooms** | **Cloudflare Workers + Durable Objects** (SQLite-backed, optional `partyserver` wrapper) | Single-threaded room authority per 4-letter code, native **WebSocket Hibernation**, authoritative **`Alarm` API** for 15s auction clocks, embedded SQLite snapshots, and **no 7-day inactivity pause**. |
| **Shared Logic** | Pure TypeScript packages (`packages/v2-rules`, `packages/v2-engine`, `packages/v2-protocol`) | Same deterministic reducer and types shared across Worker, frontend, and Vitest. |

*Free-tier headroom:* Cloudflare Workers Free includes SQLite-backed Durable Objects (100k requests/day, 13,000 GB-s/day, 5M SQLite reads/day, 100k writes/day, 5 GB storage). Incoming WebSocket messages count at a 20:1 ratio and outgoing broadcasts are free—a full 6-player match uses a tiny fraction of 1% of the daily quota.

## 2. Target Monorepo Layout

```text
apps/
  web/              # React + Vite mobile client (deployed to Vercel)
  worker/           # Cloudflare Worker + GameRoom Durable Object (deployed via wrangler)
packages/
  v2-protocol/      # Zod/TS schemas for ClientEvent, ServerMessage, RoomSnapshot
  v2-rules/         # Constants, 16-deed starter deck, 6 secret goals, economy table
  v2-engine/        # Pure deterministic state reducer (zero I/O, 100% Vitest-tested)
```

## 3. Room Lifecycle & 4-Letter Codes

1. **Create Room (`POST /api/rooms`):** Worker generates a unique 4-letter uppercase code (excluding ambiguous `I`, `O`, `0`, `1`), derives `env.GAME_ROOM.idFromName(code)`, initializes room metadata, and returns `{ code, seatToken, playerId }`.
2. **Join Room (`POST /api/rooms/:code/join`):** Validates room is in `LOBBY`, `players.length < 6`, and display name is non-empty. Issues a random UUID `seatToken` stored in `localStorage` on the player's phone.
3. **Connect WebSocket (`GET /api/rooms/:code/ws?token=<seatToken>`):** Worker routes directly to the matching Durable Object. The DO verifies `seatToken`, binds the WebSocket (using Hibernation attachments so seat identity survives hibernation), marks the player `connected: true`, and sends the latest player-scoped `RoomSnapshot`.
4. **Reconnects:** If a player locks their phone, switches apps, or refreshes the browser, the client reconnects automatically with the saved `seatToken` and receives the exact current card, timer deadline (`endsAtMs`), and private Secret Goal—zero state lost.
5. **Cleanup:** Completed or abandoned rooms schedule a 24-hour cleanup alarm to wipe their SQLite state.

## 4. Authoritative Timers (Durable Object `Alarm` API)

Never trust a client phone clock to end an auction or auto-pass a turn:

- **15-Second Auction Clock:** When a player taps **Send to Auction**, the DO sets `auction.endsAtMs = Date.now() + 15_000`, broadcasts the snapshot, and calls `this.ctx.storage.setAlarm(auction.endsAtMs)`.
- **3-Second Anti-Snipe:** Any valid bid received when `auction.endsAtMs - Date.now() < 3_000` extends `auction.endsAtMs = Date.now() + 3_000` and updates the DO alarm.
- **Alarm Firing:** When `alarm()` executes, the DO checks if the active auction has reached `endsAtMs`, awards the deed to the highest bidder (or discards if no bids), persists the new state to SQLite, and broadcasts the updated snapshot.
- **Other Alarms:** The same single-alarm dispatcher handles the **10-second Round Slip auto-advance** and the **45-second AFK/disconnect auto-pass**.

## 5. Privacy-Scoped Snapshots & WebSocket Contract

Every player receives a tailored `RoomSnapshot` so private information never leaks over the wire:

- **Public fields:** `code`, `phase` (`LOBBY | TURN | AUCTION | ROUND_SLIP | FINISHED`), `round`, `maxRounds`, `economy`, `nextEconomyForecast`, `indexPrice`, `activePlayerId`, `focalCard`, `activeAuction`, `openLoanRequest`, and `players[]` (id, name, cash, deeds, indexShares, activeLoans, connected, ready).
- **Private fields (injected per-socket by the DO):** `myPlayerId`, `mySecretGoal` (only revealed to everyone when `phase === 'FINISHED'`).

### Client → Server Events

| Event | Payload | Valid Phase |
| :--- | :--- | :--- |
| `START_MATCH` | `{}` (host only, 3–6 players) | `LOBBY` |
| `BUY_DEED` | `{}` | `TURN` (active player) |
| `SEND_TO_AUCTION` | `{}` | `TURN` (active player) |
| `PASS_TURN` | `{}` | `TURN` (active player) |
| `TRADE_INDEX` | `{ deltaShares: number }` | `TURN` (active player) |
| `SELL_DEED` | `{ deedId: string }` | `TURN` (active player, 80% face) |
| `PLACE_BID` | `{}` (auto +$5k step) | `AUCTION` (non-active players) |
| `REQUEST_LOAN` | `{ principal: 15000 \| 25000 \| 40000 }` | `TURN` or `AUCTION` |
| `FUND_LOAN` | `{ loanRequestId: string }` | `TURN` or `AUCTION` (rivals) |
| `READY_NEXT_ROUND` | `{}` | `ROUND_SLIP` |

## 6. Local Dev & Deployment

- **Local Dev:** Run `pnpm dev` (starts Vite frontend + `wrangler dev` local Durable Objects side-by-side; zero cloud credentials required for local testing or Playwright E2E).
- **Production Deploy:**
  - `apps/worker`: `wrangler deploy` to Cloudflare Workers Free (sets `ALLOWED_ORIGIN` to the Vercel URL).
  - `apps/web`: Auto-deploys on push to `main` via Vercel with `VITE_API_BASE_URL` pointing to the Worker URL.
