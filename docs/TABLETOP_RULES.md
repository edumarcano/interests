# Interests v2 — Tabletop Rules & Design Spec

> **Design North Star:** Explain the entire game to friends in **60 seconds**, play a full match in **30–45 minutes** on your own phones around a table, and finish with everyone feeling real tension around cash flow, due diligence, bluffing, liquidity, and market cycles—without a single Wall Street acronym.

## 1. Quick Overview

| Parameter | Spec |
| :--- | :--- |
| **Players** | **3–6 players** (sweet spot: 4–5). *Engine uses dynamic `N`-player arrays with `MAX_PLAYERS = 6`.* |
| **Match Length** | **12 rounds** (3–4 players) or **10 rounds** (5–6 players) — ~30–45 minutes |
| **Devices** | 1 phone per player (no TV or laptop host needed). Everyone sits in a normal circle facing each other. |
| **Starting Position** | **$40k** cash, **$10k** round salary, **$10k** round living cost (**$0** net baseline — no free money fountain), **Pick 1 of 2 Secret Goals** |
| **Information Boundary** | **Public Position, Private Cash:** Rivals see your Assets (Rentals & Businesses), Neighborhoods, and Loans, **never your exact Cash** (shown only as `Low` / `Mid` / `High` tier). |
| **Win Condition** | Highest **Net Worth** after the final round (`Cash + Assets + Index Shares − Unpaid Loans + Secret Goal Bonus`) |

## 2. The 60-Second Pitch (How You Teach Friends)

1. Before Round 1, privately **pick 1 of 2 Secret Goals** worth **+$40k** at game end.
2. On your turn, you privately flip **one Table Card**—either an **Asset** (Rental or Business) or a public **Event Card** that hits the table.
3. Every Asset has a hidden condition (**Gem**, **Standard**, or **Flawed**). Pay **$5k to Inspect** it privately, then either **Buy it** or **Send it to a 20-second Sealed-Bid Auction** (and pocket a **20% Broker's Cut** if a rival buys it!).
4. Watch the **Economy**: Rentals stay positive in a **Recession**, while **Businesses lose −$4k/round**—so over-leveraged players will desperately need **Index liquidity** or **1-tap Player Loans**.
5. After the last round, **highest Net Worth wins**.

## 3. Core Game Elements

### The 3 Economy States (Real Recession Pain)

The economy shifts every **2–3 rounds** (with a 1-round forecast badge visible on the table so players can prepare).

| State | Rentals | Businesses | Index Fund Price | Table Vibe |
| :--- | :--- | :--- | :--- | :--- |
| **Boom** | +$2k payout | +$4k payout | **$13k / share** (+$1k div) | Cash flows freely; businesses surge and shares feel expensive. |
| **Steady** | Base payout | Base payout | **$10k / share** (+$1k div) | Balanced baseline; normal deal-making. |
| **Recession** | −$2k payout | **−$4k flat loss** | **$7k / share** ($0 div) | **Businesses bleed cash!** Liquidity, Rentals, and player loans save lives. |

### The 3 Asset Types

| Asset | Typical Cost | Cash Flow (Steady) | Liquidity | What It Teaches |
| :--- | :--- | :--- | :--- | :--- |
| **Rental** | $35k–$55k | +$4k–$6k / round | Voluntary sale: 100% Boom / 80% Steady / 70% Recession (70% forced) | Predictable cash flow and Recession shelter. |
| **Business** | $45k–$75k | +$7k–$10k / round | Voluntary sale: 100% Boom / 80% Steady / 70% Recession (70% forced) | High Boom upside, painful **−$4k/rd Recession losses**. |
| **Index Fund** | $7k–$13k / share | $0–$1k / share | **Instant** (buy or sell any time on your turn) | Diversification, buying dips, and keeping liquid reserves. |

### Hidden Asset Conditions & $5k Due Diligence

Every Rental and Business card has a hidden condition rolled deterministically when drawn:

| Condition | Probability | Round Payout Modifier |
| :--- | :--- | :--- |
| **Hidden Gem** | 25% | **+$3k / round** |
| **Standard** | 50% | **$0** |
| **Flawed** | 25% | **−$3k / round** |

- When an Asset flips on your turn, **only you** see the card at first (rivals see *"Alex is reviewing a Downtown Business…"*).
- Tap **Inspect ($5k)** to reveal the asset's true condition **privately to you** before choosing to Buy or Send to Sealed Auction.
- Once purchased, the new owner sees the asset's condition in their `Hand` sheet (it remains hidden from rivals, creating bluffing around whether an auctioned asset was Flawed or a cash-squeeze dump).

### The 3 Neighborhoods (Set-Bonus Tension)

Every Rental and Business belongs to **Downtown**, **Harbor**, or **Midtown**.

- **Neighborhood Bonus:** Owning **2 or more Assets in the same Neighborhood** adds **+$2k/round per asset** you own in that Neighborhood (e.g., 2 Harbor assets → +$4k/round total; 3 Harbor assets → +$6k/round total).
- **Table Cue:** When a flipped Asset completes or expands your Neighborhood pair, the card displays a plain-English hint (e.g., *"Completes your Harbor pair (+$2k/asset/rd)"*).

## 4. Match & Turn Flow

### Setup: Pick 1 of 2 Secret Goals (`GOAL_SELECT`)

Before Round 1 begins, every player privately sees **2 randomly dealt Secret Goals** and taps one to lock in. No countdown timer—starts Round 1 once all players pick.

### Phase A: Player Turns (No Turn Timer)

Regular turns have **no countdown timer** so players can think, inspect, and talk across the table (the Host has a quiet **Skip Turn** escape hatch in the `Table` sheet if someone disconnects).

On your turn, you flip **one card** from the mixed Table Deck:

- **If it's an Asset Card (Rental or Business — Private to You First):**
  - Optional: Trade **Index Fund** shares, sell an owned Asset back to the bank (**100% Boom / 80% Steady / 70% Recession** of face value), request a **1-Tap Loan**, or tap **Inspect ($5k)** to check for Gem/Flawed.
  - Then choose **1 of 2 mandatory exits (no free discard):**
    1. **Buy at Face Price** — Pay cash and claim the asset immediately.
    2. **Send to Sealed Auction (20s)** — Reveal the asset to the table and start a **20-second Sealed-Bid Auction** for all other players (minimum bid **50% of face price**, or **Pass**). Resolves immediately once all rivals lock in. If a rival wins, **you collect a 20% Broker's Cut** (rounded to nearest $1k) from the bank! If all rivals pass, the asset discards and your turn ends.
- **If it's an Event Card (Public Immediately):**
  - Everyone sees the headline and plain-English effect on their phone.
  - Active player taps **Resolve** (or makes the single quick choice on interactive Events), a brief **Outcome Reveal** shows who gained/lost cash, and the turn advances.

### Phase B: Shared Round Slip (No Auto-Skip Timer)

Once every player has taken a turn, all phones flip to the **Round Slip** simultaneously:

- **+ $10k** Salary
- **+ Asset Payouts** (Rentals, Businesses, Gem/Flawed modifiers, Neighborhood Bonuses, Index dividends adjusted for Economy)
- **− $10k** Living Expenses
- **± Loan Repayments** (auto-settled by the server)

Round Slips wait for all players to tap **Ready** (with a Host **Force Next Round** fallback in the `Table` sheet) so everyone can actually read their Recession losses and loan settlements.

## 5. 1-Tap Player Loans (Table Interaction)

Loans are designed for **verbal table negotiation + 1-tap server enforcement**:

- **Requesting:** Any player who needs cash taps **Request Loan** and picks a preset size (**$15k**, **$25k**, or **$40k**).
- **Fixed Simple Terms:** Flat **+20% fee** due in **3 rounds** (e.g., borrow **$25k**, repay **$30k** in 3 rounds).
- **Funding:** Rivals see a compact banner ping (`Alex asks for $25k → Payback $30k in 3 rounds`). First rival to tap **Fund** locks the deal instantly.
- **Enforcement & Default:** On the 3rd round's Round Slip, the server auto-transfers repayment. If the borrower lacks cash, the server liquidates their **Index Shares** first, then forces a **70% asset sale** to pay the lender. If still short, the lender receives whatever was recovered and the borrower takes a **−$10k** net-worth penalty.

## 6. Competitive Secret Goals (Pick 1 of 2 at Setup)

Meeting your chosen Secret Goal at game end awards a flat **+$40k Net Worth bonus**:

| Goal | Condition at Game End |
| :--- | :--- |
| **District Mogul** | Own **strictly more Assets** in any single Neighborhood than every other player |
| **Cash King** | Finish with **strictly more liquid Cash** than every other player and **$0** unpaid debt |
| **Auction Shark** | Win at least **3 Sealed-Bid Auctions** during the match |
| **Loan Shark** | Successfully fund and collect repayment on at least **2 player loans** |
| **Contrarian** | Hold at least **6 Index Fund shares** AND at least **1 Rental** |
| **Empire Builder** | Own at least **4 Assets (Rentals & Businesses)** with at least **1 in every Neighborhood** (`Downtown`, `Harbor`, `Midtown`) |

## 7. Mixed Table Deck (48 Cards: 32 Assets + 16 Events)

Shuffle **2 copies of the 16 Assets (32 cards)** together with **2 copies of the 8 Events (16 cards)** at match start (~67% Assets / ~33% Events). If the draw pile empties, reshuffle discarded assets and resolved events.

### Rentals (8 Cards — Steady Cash Flow, Recession Shelter)

| ID | Name | Neighborhood | Cost | Steady | Boom (+$2k) | Recession (−$2k) | Min Sealed Bid (50%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `rent-studio` | Downtown Studio | Downtown | $35k | +$4k | +$6k | +$2k | $18k |
| `rent-duplex` | Elm Street Duplex | Midtown | $40k | +$4k | +$6k | +$2k | $20k |
| `rent-cottage` | Parkside Cottage | Harbor | $40k | +$4k | +$6k | +$2k | $20k |
| `rent-townhome` | Brick Row Townhome | Downtown | $45k | +$5k | +$7k | +$3k | $23k |
| `rent-garage` | Storage Bay Block | Harbor | $45k | +$5k | +$7k | +$3k | $23k |
| `rent-triplex` | Corner Triplex | Midtown | $50k | +$5k | +$7k | +$3k | $25k |
| `rent-loft` | Warehouse Loft | Downtown | $50k | +$6k | +$8k | +$4k | $25k |
| `rent-quad` | Garden Quadplex | Harbor | $55k | +$6k | +$8k | +$4k | $28k |

### Businesses (8 Cards — High Boom Upside, −$4k Recession Loss)

| ID | Name | Neighborhood | Cost | Steady | Boom (+$4k) | Recession (Flat) | Min Sealed Bid (50%) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `biz-coffee` | Corner Roastery | Downtown | $45k | +$7k | +$11k | −$4k | $23k |
| `biz-laundro` | Express Laundromat | Midtown | $50k | +$7k | +$11k | −$4k | $25k |
| `biz-bakery` | Sourdough Bakery | Midtown | $50k | +$8k | +$12k | −$4k | $25k |
| `biz-gym` | Neighborhood Gym | Midtown | $55k | +$8k | +$12k | −$4k | $28k |
| `biz-bistro` | Courtyard Bistro | Downtown | $60k | +$9k | +$13k | −$4k | $30k |
| `biz-auto` | Tire & Brake Shop | Harbor | $65k | +$9k | +$13k | −$4k | $33k |
| `biz-hotel` | Boutique Inn | Downtown | $70k | +$10k | +$14k | −$4k | $35k |
| `biz-logistics` | Regional Courier Co. | Harbor | $75k | +$10k | +$14k | −$4k | $38k |

### Event & Twist Cards (8 Cards — 4 Table-Wide, 4 Active-Player / Targeted)

| ID | Headline | Type | Plain-English Effect |
| :--- | :--- | :--- | :--- |
| `evt-tax-audit` | Property Tax Bill | Table Pressure | Every player pays **$3k per Asset** owned (Rentals + Businesses; excludes Index shares; cash, then Index auto-sell). |
| `evt-credit-squeeze` | Credit Tightening | Table Pressure | Every player with an **unpaid borrowed loan** pays an immediate **$5k** fee; debt-free players collect **+$4k**. |
| `evt-street-fair` | Street Festival | Table Windfall | Every player collects **+$5k per Business** owned right now. |
| `evt-district-grant` | Neighborhood Grant | Table Politics | Active player picks **Downtown**, **Harbor**, or **Midtown**; every player collects **+$4k per asset** they own in that Neighborhood. |
| `evt-surprise-bill` | Surprise Bill | Active Dilemma | Active player chooses: pay **$8k** immediately (cash, then Index auto-sell), or **freeze their highest-paying Asset** on this round's Round Slip (must pay **$8k** if owning no Rentals or Businesses). |
| `evt-renovation` | Renovation Offer | Active Choice | Active player may pick one owned Asset (Rental or Business) and pay **$10k** to upgrade its condition one tier (**Flawed → Standard**, or **Standard → Hidden Gem**), or Skip to collect **+$4k**. |
| `evt-flash-dip` | Flash Market Dip | Active Choice | Active player may buy **1–3 Index Fund shares at $6k each** right now, or Skip. |
| `evt-buyout-offer` | Hostile Buyout | Rival Twist | Active player picks a rival's Asset and offers **face cost + $10k** (if affordable). Rival has **20s** to **Accept & Sell** or **Defend (Pay $10k to keep it)**. If no valid target exists or active player skips, active player collects **+$8k Finder's Fee**. |

## 8. Edge Cases & Tie-Breakers

- **Sealed Auction eligibility & ties:** The active player who sends an asset to auction **cannot** bid. Rivals can bid any whole $1k amount from `minBid` (50% face, rounded up) up to `cash + (indexShares * currentIndexPrice)`, or Pass. If two rivals tie for highest sealed bid, the rival **earliest in turn order after the active player** wins.
- **No bids in Sealed Auction:** If all rivals Pass (or the 20s timer expires with zero bids), the asset discards and no Broker's Cut is paid.
- **Hostile Buyout timeout:** If the targeted rival does not respond within 20s (Durable Object `Alarm`), they auto-defend if they have $10k cash; otherwise the buyout executes automatically.
- **Negative Cash on Recession / Events:** If a Recession loss or Event bill pushes a player below $0, the server auto-sells **Index Shares** first, then forces a **70% asset sale** (lowest face-cost asset first) if still negative.
- **Loan cap:** A player may hold at most **2 active borrowed loans** at once, and cannot request a loan whose repayment round exceeds the final round of the match.
- **Net Worth tie-breaker:** Highest **liquid cash** wins; if still tied, most **assets owned**; if still tied, shared victory.

## 9. Anti-Bloat Guardrails (Out of Scope for `v0.1.0`)

1. **No Wall Street underwriting metrics** — No DSCR, LTV ratios, credit scores, basis-point curves, or 4-quarter lookbacks.
2. **No multi-step consent state machines** — Loans, sealed auctions, and buyouts resolve in 1 tap with fixed rules.
3. **No 5-tab mobile dashboards & zero emojis** — Keep the Felt & Banknote 1-card layout with crisp monochrome SVG icons.
4. **No hardcoded seat counts** — Dynamic `players[]` with `MIN_PLAYERS = 3` and `MAX_PLAYERS = 6`.
5. **No local-only LAN hosting** — Public URL on Vercel + Cloudflare Durable Objects with 4-letter room codes and `seatToken` reconnects.
6. **Deferred to `v0.2.0` (post-playtest):** Player-to-player asset trading (1-tap Cash-for-Asset offers) and starting paths/perks (*"Pick 1 of 2 Perks"*).
