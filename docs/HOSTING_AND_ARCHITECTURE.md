# Interests v2 — Hosting & Realtime Room Architecture

> **Goal:** Zero-friction multiplayer on a public URL for **$0/month**—create a room, share a 4-letter code (or QR/link), and play on 3–6 phones with authoritative 20-second Sealed-Bid Auction / Buyout timers and seamless mobile reconnects.

## 1. Stack Decision

| Layer | Technology | Why |
| :--- | :--- | :--- |
| **Frontend** | **Vercel** (Vite + React + TypeScript) | Instant previews, custom domain, zero-config static hosting on the free tier. |
| **Realtime Rooms** | **Cloudflare Workers + Durable Objects** (SQLite-backed) | Single-threaded room authority per 4-letter code, native **WebSocket Hibernation**, authoritative **`Alarm` API** for 20s Sealed-Bid / Buyout clocks, embedded SQLite snapshots, and **no 7-day inactivity pause**. |
| **Shared Logic** | Pure TypeScript packages (`packages/v2-rules`, `packages/v2-protocol`, `packages/v2-engine`) | Same deterministic reducer and types shared across Worker, frontend, and Vitest. |

## 2. Target Monorepo Layout

```text
apps/
  web/              # React + Vite mobile client (deployed to Vercel)
  worker/           # Cloudflare Worker + GameRoom Durable Object (deployed via wrangler)
packages/
  v2-protocol/      # Zod/TS schemas for ClientEvent, ServerMessage, RoomSnapshot
  v2-rules/         # Constants, 16-asset starter deck, 8 events, 6 competitive goals, economy table
  v2-engine/        # Pure deterministic state reducer (zero I/O, 100% Vitest-tested)
```

## 3. Room Lifecycle & 4-Letter Codes

1. **Create Room (`POST /api/rooms`):** Worker generates a unique 4-letter uppercase code (excluding ambiguous `I`, `O`, `0`, `1`), derives `env.GAME_ROOM.idFromName(code)`, initializes room metadata, and returns `{ code, seatToken, playerId }`.
2. **Join Room (`POST /api/rooms/:code/join`):** Validates room is in `LOBBY`, `players.length < 6`, and display name is non-empty. Issues a random UUID `seatToken` stored in `localStorage`.
3. **Connect WebSocket (`GET /api/rooms/:code/ws?token=<seatToken>`):** Worker routes directly to the matching Durable Object. The DO verifies `seatToken`, binds the WebSocket via Hibernation attachments, marks `connected: true`, and sends the player-scoped `RoomSnapshot`.
4. **Reconnects:** Locking a phone or refreshing reconnects automatically with the saved `seatToken` and restores exact phase, private cash, private goal choices, inspected asset condition, and active reveal state.
5. **Cleanup:** Completed or abandoned rooms schedule a 24-hour cleanup alarm to wipe SQLite state.

## 4. Authoritative Timers (Relaxed Tabletop Pacing)

Only simultaneous/rival responses use countdown timers—**never** auto-skip normal player turns or Round Slips:

- **20-Second Sealed-Bid Auction Clock:** When a player taps **Send to Sealed Auction**, the DO sets `auction.endsAtMs = Date.now() + 20_000` and schedules `setAlarm(auction.endsAtMs)`. The instant all eligible rivals submit a sealed bid or pass, the DO **cancels the alarm and resolves immediately** into a brief Reveal state.
- **20-Second Hostile Buyout Clock:** When a rival is targeted by *Hostile Buyout*, the DO sets a 20s alarm; if the rival taps Accept or Defend early, it resolves immediately.
- **No Turn / Round Slip Timers:** `GOAL_SELECT`, `TURN`, and `ROUND_SLIP` wait patiently for human players. If a phone genuinely drops, the Host can trigger `HOST_FORCE_ADVANCE` from the `Table` sheet.

## 5. Privacy-Scoped Snapshots & WebSocket Contract

*Terminology note:* User-facing UI and rules refer to Rentals and Businesses as **Assets**; internal protocol keys retain `deed*` names for continuity.

Every player receives an allowlisted `RoomSnapshot` projected per-socket by the Durable Object so private data never leaks over the wire:

- **Public fields:** `code`, `phase` (`LOBBY | GOAL_SELECT | TURN | AUCTION | BUYOUT | REVEAL | ROUND_SLIP | FINISHED`), `round`, `maxRounds`, `economy`, `nextEconomyForecast`, `indexPrice`, `activePlayerId`, `publicFocalSummary` (e.g. `"Reviewing a Downtown Business"` while private, full card once Auction/Event/Reveal), `activeAuction` (shows *who* locked in a bid, never the bid amounts until Reveal), `activeBuyout`, `lastReveal`, `openLoanRequest`, `recentLog` (last 25 entries with round number & category), and `players[]` (id, name, **cashTier: `LOW | MID | HIGH`** — never exact rival cash, deeds without hidden conditions, indexShares, activeLoans, connected, ready).
- **Private fields (injected per-socket by the DO):** `myPlayerId`, `myCash`, `myOfferedGoals` (in `GOAL_SELECT`), `mySecretGoal`, `myPrivateDeed` (active player's flipped asset before auction/buy), `myInspectedCondition` (if inspected), and `myDeedConditions` (conditions of assets you own).

### Client → Server Events

| Event | Payload | Valid Phase |
| :--- | :--- | :--- |
| `START_MATCH` | `{}` (host only, 3–6 players) | `LOBBY` |
| `SELECT_GOAL` | `{ goalId: string }` | `GOAL_SELECT` |
| `INSPECT_DEED` | `{}` ($5k fee, private reveal) | `TURN` (active player, Asset) |
| `BUY_DEED` | `{}` | `TURN` (active player, Asset) |
| `SEND_TO_AUCTION` | `{}` | `TURN` (active player, Asset) |
| `RESOLVE_EVENT` | `{ choice?: string \| number }` | `TURN` (active player, Event) |
| `TRADE_INDEX` | `{ deltaShares: number }` | `TURN` (active player) |
| `SELL_DEED` | `{ deedId: string }` | `TURN` (active player; 100% Boom / 80% Steady / 70% Recession) |
| `SUBMIT_SEALED_BID` | `{ amount: number \| null }` (`null` = Pass) | `AUCTION` (non-active players) |
| `RESPOND_BUYOUT` | `{ decision: "ACCEPT" \| "DEFEND" }` | `BUYOUT` (target rival) |
| `DISMISS_REVEAL` | `{}` | `REVEAL` (active player or auto-clear) |
| `REQUEST_LOAN` | `{ principal: 15000 \| 25000 \| 40000 }` | `TURN` or `AUCTION` |
| `FUND_LOAN` | `{ loanRequestId: string }` | `TURN` or `AUCTION` (rivals) |
| `READY_NEXT_ROUND` | `{}` | `ROUND_SLIP` |
| `HOST_FORCE_ADVANCE` | `{}` (host escape hatch for stuck/AFK seat) | `GOAL_SELECT`, `TURN`, `ROUND_SLIP` |

## 6. Local Dev & Deployment

- **Local Dev:** Run `pnpm dev` (starts Vite frontend + `wrangler dev` local Durable Objects side-by-side).
- **Production Deploy:**
  - `apps/worker`: `wrangler deploy` to Cloudflare Workers Free (sets `ALLOWED_ORIGIN` to the Vercel URL).
  - `apps/web`: Auto-deploys on push to `main` via Vercel with `VITE_API_BASE_URL` pointing to the Worker URL.
