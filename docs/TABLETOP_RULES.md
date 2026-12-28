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
2. On your turn, you flip **one Table Card**—either a **Deed** (Rental or Business) or a surprise **Event Card** that shakes up the table.
3. For a **Deed**, you can **Buy it**, **Send it to a 15-second Table Auction**, or **Pass** to trade the **Index Fund** instead. Collect **2+ deeds in the same Neighborhood** to boost their payouts.
4. Short on cash? Tap **Request Loan** to ask the table for a quick flat-fee loan—any rival can tap to fund you and earn the interest.
5. Watch the **Economy** shift between **Boom**, **Steady**, and **Crunch**. After the last round, **highest Net Worth wins** (plus a **+$40k** bonus if you hit your secret goal).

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

### The 3 Neighborhoods (Set-Bonus Tension)

Every Deed belongs to one of three Neighborhoods: **Downtown**, **Harbor**, or **Midtown**.

- **Neighborhood Bonus:** Owning **2 or more Deeds in the same Neighborhood** adds **+$3k/round to each deed you own in that Neighborhood** (e.g., 2 Downtown deeds earn +$6k/round total; 3 Downtown deeds earn +$9k/round total).
- **Table Cue:** When a flipped Deed would complete or expand a player's Neighborhood set, the card highlights a plain-English hint (e.g., *"Completes your Harbor pair (+$3k/deed/rd)"*).

## 4. Round & Turn Flow

Each round follows two crisp phases:

### Phase A: Player Turns (Sequential, ~20–30s each)

On your turn, your phone flips **one focal card** from the mixed Table Deck (synchronized on everyone's screen so the whole table reacts together):

- **If it's a Deed Card:**
  1. **Buy at Face Price** — Pay cash (or cover the gap with a **1-Tap Loan Ping**) and claim the deed immediately.
  2. **Send to Auction (15s)** — Decline the sticker price and open a live **15-second auction** for the whole table (starting at 60% of face price, **+$5k** bid taps; any bid in the last 3 seconds resets the clock to 3s). Everyone's phone pulses with a brass bell cue.
  3. **Pass & Trade Index** — Let the deal go and optionally buy or sell **Index Fund** shares at the current market price (0% fees).
  *(You may also buy or sell Index Fund shares once before buying a deed on your turn if you need instant cash.)*
- **If it's an Event Card:**
  - Everyone sees the headline and plain-English description on their phone (read it aloud at the table).
  - The active player taps **Resolve** (or makes the single quick choice on interactive Event cards) and the turn advances cleanly.

### Phase B: Shared Round Slip (Simultaneous)

Once every player has taken a turn, all phones flip to the **Round Slip** at the same time:

- **+ $15k** Salary
- **+ Asset Payouts** (Rentals, Businesses, Neighborhood Bonuses, and Index dividends adjusted for the current Economy)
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

## 7. Mixed Table Deck (48 Cards: 32 Deeds + 16 Events)

Shuffle **2 copies of the 16 Deeds (32 cards)** together with **2 copies of the 8 Events (16 cards)** at match start (~67% Deeds / ~33% Events). If the draw pile ever empties, reshuffle discarded unbought deeds and resolved events.

### Rental Deeds (8 Cards — Steady Cash Flow, Crunch Resilient)

| ID | Name | Neighborhood | Cost | Steady | Boom (+$2k) | Crunch (−$1k) | Auction Start (60%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `rent-studio` | Downtown Studio | Downtown | $35k | +$6k | +$8k | +$5k | $21k |
| `rent-duplex` | Elm Street Duplex | Midtown | $40k | +$7k | +$9k | +$6k | $24k |
| `rent-cottage` | Parkside Cottage | Harbor | $40k | +$7k | +$9k | +$6k | $24k |
| `rent-townhome` | Brick Row Townhome | Downtown | $45k | +$7k | +$9k | +$6k | $27k |
| `rent-garage` | Storage Bay Block | Harbor | $45k | +$8k | +$10k | +$7k | $27k |
| `rent-triplex` | Corner Triplex | Midtown | $50k | +$8k | +$10k | +$7k | $30k |
| `rent-loft` | Warehouse Loft | Downtown | $50k | +$9k | +$11k | +$8k | $30k |
| `rent-quad` | Garden Quadplex | Harbor | $55k | +$9k | +$11k | +$8k | $33k |

### Business Deeds (8 Cards — High Boom Upside, Crunch Risk)

| ID | Name | Neighborhood | Cost | Steady | Boom (+$5k) | Crunch (−$6k) | Auction Start (60%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `biz-coffee` | Corner Roastery | Downtown | $45k | +$10k | +$15k | +$4k | $27k |
| `biz-laundro` | Express Laundromat | Midtown | $50k | +$10k | +$15k | +$4k | $30k |
| `biz-bakery` | Sourdough Bakery | Midtown | $50k | +$11k | +$16k | +$5k | $30k |
| `biz-gym` | Neighborhood Gym | Midtown | $55k | +$11k | +$16k | +$5k | $33k |
| `biz-bistro` | Courtyard Bistro | Downtown | $60k | +$12k | +$17k | +$6k | $36k |
| `biz-auto` | Tire & Brake Shop | Harbor | $65k | +$12k | +$17k | +$6k | $39k |
| `biz-hotel` | Boutique Inn | Downtown | $70k | +$13k | +$18k | +$7k | $42k |
| `biz-logistics` | Regional Courier Co. | Harbor | $75k | +$14k | +$19k | +$8k | $45k |

### Event & Twist Cards (8 Cards — 2 Copies Each)

| ID | Headline | Type | Plain-English Effect |
| :--- | :--- | :--- | :--- |
| `evt-roof-repair` | Roof & Plumbing Bill | Table Shock | Every player pays **$4k per Rental Deed** owned (uses cash, then auto-sells Index Shares if needed; never forces a deed sale). |
| `evt-street-fair` | Street Festival | Table Windfall | Every player collects **+$6k per Business Deed** owned right now. |
| `evt-tax-refund` | Small-Business Rebate | Catch-Up | The player(s) with the **lowest liquid cash** collect **+$12k** immediately. |
| `evt-market-rally` | Index Dividend Surprise | Liquidity Reward | Every player collects **+$3k per Index Fund share** they hold right now. |
| `evt-debt-free` | Clean Balance Sheet | Discipline Bonus | Every player with **$0 unpaid loans** collects **+$8k** immediately. |
| `evt-flash-dip` | Flash Market Dip | Active Choice | Active player may buy **1–3 Index Fund shares at $6k each** right now, or Skip. |
| `evt-district-grant` | Neighborhood Grant | Table Politics | Active player picks **Downtown**, **Harbor**, or **Midtown**; every player collects **+$5k per deed** they own in that Neighborhood. |
| `evt-buyout-offer` | Hostile Buyout | Rival Twist | Active player picks a rival's Deed and offers **face cost + $10k** (if affordable). The rival has **15s** to **Accept & Sell** or **Defend (Pay $10k to keep it)**. If no valid target exists or active player skips, active player collects **+$10k Finder's Fee**. |

## 8. Edge Cases & Tie-Breakers

- **Auction eligibility:** The active player who sends a deed to auction **cannot** bid on that deed (prevents sending every card to auction just to buy it at 60%).
- **No bids in an auction:** If the 15s timer expires with zero bids, the deed is discarded and the turn ends cleanly.
- **Auction affordability:** Players can only tap **Bid** if `cash + (indexShares * currentIndexPrice) >= nextBid`. If they win using Index Shares, the server auto-sells the minimum shares needed to cover the winning bid.
- **Hostile Buyout timeout:** If the targeted rival does not respond within 15s (via Durable Object `Alarm`), they auto-defend if they can pay $10k in cash; otherwise the buyout executes automatically.
- **Loan cap:** A player may hold at most **2 active borrowed loans** at once, and cannot request a loan whose repayment round exceeds the final round of the match.
- **Disconnect / AFK protection:** If the active player is disconnected or idle for **45 seconds**, the server auto-passes their turn (or auto-resolves a non-choice Event card), preserving their seat so they can rejoin anytime via their `seatToken`.
- **Net Worth tie-breaker:** Highest **liquid cash** wins; if still tied, most **deeds owned**; if still tied, shared victory.

## 9. UI, Live Table Feed & Audio Spec

- **Visual Identity:** **Felt & Banknote** — deep emerald-obsidian table (`#0B1A15`), warm ivory deed cards (`#FAF7F0` / `#F3EBDC`) with double-rule borders, antique brass accents (`#D2AE62`), editorial serif (`Fraunces`) + clean sans (`Inter`) + tabular mono (`JetBrains Mono`).
- **1-Card Screen Rule:** At any moment, the main phone viewport shows only:
  1. A **1-line whisper strip** at the top (Round, Economy pill, circular player progress pips, sound toggle).
  2. A **1-line live Table Feed ticker** right below the whisper strip showing the latest action in plain English (e.g., *"Maya won Boutique Inn at auction for $47k"*), tappable to open a slide-up **Table Log** (last 25 events).
  3. **1 focal card** in the center (`Deed`, `Event`, `Live Auction`, `Hostile Buyout`, or `Round Slip`) with a 1-sentence plain-English description.
  4. A **quiet bottom tray** (your Cash + at most 2 primary action buttons with 3–5 word plain-English subtitles + slide-up drawers for `Hand`, `Goal`, `Table`, `Economy`, and `Log`).
- **Tactile Sound Kit (Web Audio API):** Soft felt card-slide on card flip, warm brass bell on 15s auction/buyout start or bid, crisp paper rustle on payday settlement, subtle coin clink on purchase/loan/windfall, with a 1-tap mute toggle.

## 10. Anti-Bloat Guardrails (Out of Scope for `v0.1.0`)

To keep *Interests v2* fast, teachable, and fun to playtest, **do not add** any of the following to `v0.1.0`:

1. **No Wall Street underwriting metrics** — No DSCR, LTV ratios, credit scores, basis-point interest curves, or 4-quarter lookback calculations.
2. **No multi-step consent state machines** — Loans, auctions, and buyouts resolve in 1 tap with fixed rules, never 3-click counter-offer modals.
3. **No 5-tab mobile dashboards** — Never expand the primary viewport beyond the 1-card layout + 1-line feed + slide-up sheets.
4. **No hardcoded seat counts** — Never write 4-player-only loops or fixed 4-seat layouts; all state iterates dynamically over `players[]` with `MIN_PLAYERS = 3` and `MAX_PLAYERS = 6`.
5. **No local-only LAN hosting** — The game must run on a public URL (Vercel + Cloudflare Durable Objects) with 4-letter room codes and automatic seat reconnects.
6. **No hidden victory math** — Net Worth is always transparent on the Table sheet; only the **+$40k** Secret Bonus Goal is hidden.
7. **Deferred to `v0.2.0` (post-playtest):** Player-to-player deed trading (1-tap Cash-for-Deed offers) and starting paths/perks (*"Pick 1 of 2 Perks at Round 1"*). Validate the core loop on real phones first.
