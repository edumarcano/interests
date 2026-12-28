# Interests v2 — Tabletop Rules & Design Spec

> **Design North Star:** Explain the entire game to friends in **60 seconds**, play a full match in **30–45 minutes** on your own phones around a table, and finish with everyone intuitively feeling how cash flow, liquidity, leverage, and market cycles work—without a single Wall Street acronym.

## 1. Quick Overview

| Parameter | Spec |
| :--- | :--- |
| **Players** | **3–6 players** (sweet spot: 4–5). *Engine uses dynamic `N`-player arrays with `MAX_PLAYERS = 6`.* |
| **Match Length** | **12 rounds** (3–4 players) or **10 rounds** (5–6 players) — ~30–45 minutes |
| **Devices** | 1 phone per player (no TV or laptop host needed). Everyone sits in a normal circle facing each other. |
| **Starting Position** | **$50k** cash, **$15k** round salary, **$10k** round living cost (**+$5k** net baseline), **1 secret bonus goal** |
| **Win Condition** | Highest **Net Worth** after the final round (`Cash + Deeds + Index Shares − Unpaid Loans + Secret Bonus`) |

## 2. The 60-Second Pitch (How You Teach Friends)

1. Every round has **one turn per player**, followed by a shared **Payday Slip**.
2. On your turn, you flip **one Deal Card**—a Rental or a Business. You can **Buy it**, **Send it to a 15-second Table Auction**, or **Skip it** to trade the **Index Fund** instead.
3. Short on cash? Tap **Request Loan** to ask the table for a quick flat-fee loan—any rival can tap to fund you and earn the interest.
4. Watch the **Economy** shift between **Boom**, **Steady**, and **Crunch**. Rentals hold steady, Businesses swing hard, and Index Shares stay liquid when you need cash fast.
5. After the last round, **highest Net Worth wins** (plus a **+$40k** bonus if you hit your secret goal).

## 3. Core Game Elements

### The 3 Economy States

The economy shifts every **2–3 rounds** (with a 1-round forecast badge visible on the table so players can prepare instead of getting blindsided).

| State | Rentals | Businesses | Index Fund Price | Table Vibe |
| :--- | :--- | :--- | :--- | :--- |
| **Boom** | +$2k payout | +$5k payout | **$13k / share** (+$1k div) | Cash flows freely; deeds and shares feel expensive. |
| **Steady** | Base payout | Base payout | **$10k / share** (+$1k div) | Balanced baseline; normal deal-making. |
| **Crunch** | −$1k payout | −$6k payout | **$7k / share** ($0 div) | Businesses bleed; cash is king and bargains appear. |

### The 3 Asset Types

Every financial decision in *Interests v2* uses just three clear tools:

| Asset | Typical Cost | Cash Flow (Steady) | Liquidity | What It Teaches |
| :--- | :--- | :--- | :--- | :--- |
| **Rental Deed** | $35k–$55k | +$6k–$9k / round | Illiquid (sells at 70% in forced sale) | Predictable cash flow and recession resilience. |
| **Business Deed** | $45k–$75k | +$10k–$14k / round | Illiquid (sells at 70% in forced sale) | High upside in Booms, painful vulnerability in Crunches. |
| **Index Fund** | $7k–$13k / share | $0–$1k / share | **Instant** (buy or sell any time on your turn) | Diversification, buying dips, and keeping liquid reserves. |

*Players can also sell any owned Deed back to the bank on their turn at **80% of face value** if they voluntarily want to pivot—or **70%** if forced to cover an unpaid loan.*

## 4. Round & Turn Flow

Each round follows two crisp phases:

### Phase A: Player Turns (Sequential, ~25–30s each)

On your turn, your phone shows **one focal card** (synchronized on everyone's screen so the whole table watches the same deal):

1. **Buy at Face Price** — Pay cash (or cover the gap with a **1-Tap Loan Ping**) and claim the deed immediately.
2. **Send to Auction (15s)** — Decline the sticker price and open a live **15-second auction** for the whole table (starting at 60% of face price, **+$5k** bid taps; any bid in the last 3 seconds resets the clock to 3s). Everyone's phone pulses with a brass bell cue—turning downtime into live table talk.
3. **Pass & Trade Index** — Let the deal go and optionally buy or sell **Index Fund** shares at the current market price (0% fees).

*(You may also buy or sell Index Fund shares once before buying a deed on your turn if you need instant cash.)*

### Phase B: Shared Round Slip (Simultaneous)

Once every player has taken a turn, all phones flip to the **Round Slip** at the same time:

- **+ $15k** Salary
- **+ Asset Payouts** (Rentals, Businesses, Index dividends adjusted for the current Economy)
- **− $10k** Living Expenses
- **± Loan Repayments** (auto-settled by the server)

Players tap **Ready** (or auto-advance after 10s), the Economy updates if scheduled, and the next round begins.

## 5. 1-Tap Player Loans (Table Interaction)

Loans are designed for **verbal table negotiation + 1-tap server enforcement**—no multi-screen contract builders:

- **Requesting:** Any player who needs cash (on their turn or right before an auction settles) taps **Request Loan** and picks a preset size (**$15k**, **$25k**, or **$40k**).
- **Fixed Simple Terms:** Every loan has a flat **+20% fee** due in **3 rounds** (e.g., borrow **$25k**, repay **$30k** in 3 rounds). No compounding math, no hidden APR.
- **Funding:** Every other player sees a compact banner ping (`Alex asks for $25k → Payback $30k in 3 rounds`). First rival to tap **Fund** locks the deal instantly.
- **Enforcement & Default:** When the 3rd round hits, the server automatically transfers repayment on the Round Slip. If the borrower lacks cash, the server liquidates their **Index Shares** first, then forces a **70% deed sale** to pay the lender. If still short, the lender receives whatever was recovered and the borrower takes a **−$10k** net-worth penalty.

## 6. Secret Bonus Goals

At game start, each player is dealt **1 private goal card** (viewable in their slide-up Goal sheet). Meeting it at game end awards a flat **+$40k Net Worth bonus**:

| Goal | Condition at Game End |
| :--- | :--- |
| **Landlord** | Own at least **3 Rental Deeds** |
| **Builder** | Own at least **2 Business Deeds** |
| **Index Investor** | Hold at least **6 Index Fund shares** |
| **Banker** | Successfully fund and collect on at least **2 player loans** |
| **Cash Cushion** | Finish with at least **$60k** in liquid cash and **$0** unpaid debt |
| **Balanced Portfolio** | Own at least **1 Rental**, **1 Business**, and **3 Index Shares** |

*Design intent:* **+$40k** is big enough to create late-game bluffing and tense final-round auctions, without letting someone win purely by ignoring their balance sheet.

## 7. Starter Deck (16 Deeds)

Shuffle 2 copies of the deck (32 cards total) at match start; if the draw pile ever empties, reshuffle discarded unbought deeds.

### Rental Deeds (8 Cards — Steady Cash Flow, Crunch Resilient)

| ID | Name | Cost | Steady | Boom (+$2k) | Crunch (−$1k) | Auction Start (60%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `rent-studio` | Downtown Studio | $35k | +$6k | +$8k | +$5k | $21k |
| `rent-duplex` | Elm Street Duplex | $40k | +$7k | +$9k | +$6k | $24k |
| `rent-cottage` | Parkside Cottage | $40k | +$7k | +$9k | +$6k | $24k |
| `rent-townhome` | Brick Row Townhome | $45k | +$7k | +$9k | +$6k | $27k |
| `rent-garage` | Storage Bay Block | $45k | +$8k | +$10k | +$7k | $27k |
| `rent-triplex` | Corner Triplex | $50k | +$8k | +$10k | +$7k | $30k |
| `rent-loft` | Warehouse Loft | $50k | +$9k | +$11k | +$8k | $30k |
| `rent-quad` | Garden Quadplex | $55k | +$9k | +$11k | +$8k | $33k |

### Business Deeds (8 Cards — High Boom Upside, Crunch Risk)

| ID | Name | Cost | Steady | Boom (+$5k) | Crunch (−$6k) | Auction Start (60%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `biz-coffee` | Corner Roastery | $45k | +$10k | +$15k | +$4k | $27k |
| `biz-laundro` | Express Laundromat | $50k | +$10k | +$15k | +$4k | $30k |
| `biz-bakery` | Sourdough Bakery | $50k | +$11k | +$16k | +$5k | $30k |
| `biz-gym` | Neighborhood Gym | $55k | +$11k | +$16k | +$5k | $33k |
| `biz-bistro` | Courtyard Bistro | $60k | +$12k | +$17k | +$6k | $36k |
| `biz-auto` | Tire & Brake Shop | $65k | +$12k | +$17k | +$6k | $39k |
| `biz-hotel` | Boutique Inn | $70k | +$13k | +$18k | +$7k | $42k |
| `biz-logistics` | Regional Courier Co. | $75k | +$14k | +$19k | +$8k | $45k |

## 8. Edge Cases & Tie-Breakers

- **Auction eligibility:** The active player who sends a deed to auction **cannot** bid on that deed (prevents sending every card to auction just to buy it at 60%).
- **No bids in an auction:** If the 15s timer expires with zero bids, the deed is discarded and the turn ends cleanly.
- **Auction affordability:** Players can only tap **Bid** if `cash + (indexShares * currentIndexPrice) >= nextBid`. If they win using Index Shares, the server auto-sells the minimum shares needed to cover the winning bid.
- **Loan cap:** A player may hold at most **2 active borrowed loans** at once, and cannot request a loan whose repayment round exceeds the final round of the match.
- **Disconnect / AFK protection:** If the active player is disconnected or idle for **45 seconds**, the server auto-passes their turn (preserving their seat so they can rejoin anytime via their `seatToken`).
- **Net Worth tie-breaker:** Highest **liquid cash** wins; if still tied, most **deeds owned**; if still tied, shared victory.

## 9. UI, Audio & Table Etiquette Spec

- **Visual Identity:** **Felt & Banknote** — deep emerald-obsidian table (`#0B1A15`), warm ivory deed cards (`#FAF7F0` / `#F3EBDC`) with double-rule borders, antique brass accents (`#D2AE62`), editorial serif (`Fraunces`) + clean sans (`Inter`) + tabular mono (`JetBrains Mono`).
- **1-Card Screen Rule:** At any moment, the main phone viewport shows only:
  1. A **1-line whisper strip** at the top (Round, Economy pill, circular player progress pips).
  2. **1 focal card** in the center (Current Deed, Live Auction, Loan Note, or Round Slip).
  3. A **quiet bottom tray** (your Cash + 2 primary action buttons + slide-up drawers for Hand, Goal, Table, and Economy).
- **Tactile Sound Kit (Web Audio API):** Soft felt card-slide on deal flip, warm brass bell on 15s auction start/bid, crisp paper rustle on payday settlement, subtle coin clink on loan funding, with a 1-tap mute toggle.

## 10. Anti-Bloat Guardrails (Out of Scope for v2)

To keep *Interests v2* fast, teachable, and actually fun to playtest, **do not add** any of the following to the core game loop or agent PRs:

1. **No Wall Street underwriting metrics** — No DSCR, LTV ratios, credit scores, basis-point interest curves, or 4-quarter lookback calculations.
2. **No multi-step consent state machines** — Loans and auctions resolve in 1 tap with fixed rules, never 3-click counter-offer modals.
3. **No 5-tab mobile dashboards** — Never expand the primary viewport beyond the 1-card layout + slide-up sheets.
4. **No hardcoded seat counts** — Never write 4-player-only loops or fixed 4-seat layouts; all state iterates dynamically over `players[]` with `MIN_PLAYERS = 3` and `MAX_PLAYERS = 6`.
5. **No local-only LAN hosting** — The game must run on a public URL (Vercel + Cloudflare Durable Objects) with 4-letter room codes and automatic seat reconnects.
6. **No hidden victory math** — Net Worth is always transparent on the Table sheet; only the **+$40k** Secret Bonus Goal is hidden.
