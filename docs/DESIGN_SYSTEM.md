# Interests v2 — Felt & Banknote Design System

> **Visual Reference:** Keep this spec as the authoritative guide for spacing, restraint, color tokens, monochrome line iconography, and typography.

## 1. Aesthetic Direction

**Felt & Banknote** is inspired by a vintage private club card table and engraved paper certificates—not a dark-mode SaaS fintech dashboard. Every screen should feel tactile, warm, calm, and legible at arm's length while talking to friends across a table.

## 2. Color Tokens

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--felt-bg` | `#0B1A15` | Primary viewport canvas (deep emerald-obsidian felt) |
| `--felt-surface` | `#122720` | Subtle tray/pill surfaces resting on the felt |
| `--ivory-card` | `#FAF7F0` | Focal asset, event, sealed-auction, reveal, and round-slip card surface |
| `--ivory-alt` | `#F3EBDC` | Secondary card bands, slide-up drawer header, subtle inset panels |
| `--ink-primary` | `#161E1A` | Primary text on ivory cards (high contrast) |
| `--ink-muted` | `#54615A` | Secondary labels, button subtitles, and captions on ivory cards |
| `--brass-accent` | `#D2AE62` | Borders, active player pips, feed highlight pulse, primary highlights |
| `--brass-deep` | `#B89042` | Pressed states, double-rule inner hairlines |
| `--status-boom` | `#2E7D5B` | Boom badge & positive cash flow (`+$`) |
| `--status-recession` | `#A93F35` | Recession badge, loan debt, & negative cash flow (`−$`) |

## 3. Typography & Iconography

- **Display & Asset Titles:** `Fraunces` (optical serif, weights 500–700) — engraved banknote character for asset names, event headlines, Net Worth totals, and phase titles.
- **UI Labels & Body:** `Inter` (weights 400–600) — clean, neutral legibility for buttons, action subtitles, and sheets.
- **Currency & Timers:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` — every dollar amount, countdown, and cash flow figure aligns cleanly without jitter.
- **Iconography (Strictly Zero Emojis):** Never use Unicode emojis anywhere in the UI. Use crisp **14px–16px monochrome inline SVG line icons** (`stroke-width: 1.5`, `stroke-linecap: round`, colored in `--brass-accent` on felt or `--ink-muted` on ivory) for feed categories (Asset/Key, Gavel/Auction, Banknote/Loan, Lightning/Event, Magnifier/Inspect), Sound Mute, and the `?` Rules icon.

## 4. Layout Contract (The 1-Card Screen Rule)

### Lobby Screen (Includes Concise "How to Play")

Below the 4-letter room code, player seat chips (3–6), and invite/QR controls, display a compact **ivory "How to Play" card** (4 short scannable lines: *Pick 1 of 2 Secret Goals*, *Peek & Inspect ($5k) Assets*, *Buy or Sealed Auction (+20% Broker Cut)*, *Survive the Recession (−$4k/Business)*) so friends learn the game while waiting for everyone to join.

### Active Game Table (`100dvh`, zero vertical page overflow on `390×650` and `320×568`)

Strictly divided into **four quiet vertical bands**:

1. **Top Whisper Strip (1 line, ~36px):**
   - Left: `R4/12` + Economy pill (`Boom`, `Steady`, or `Recession` + tiny next-round forecast dot).
   - Center/Right: Circular player progress pips (3–6 dots, brass ring on the active player), **`?` Rules icon** (opens the slide-up How to Play & Economy cheat sheet anytime), and **1-tap Sound Mute** SVG toggle.
2. **2-Line Animated Table Feed (~44px):**
   - Directly below the whisper strip, styled with a crisp **2px antique-brass left rule** on `--felt-surface`.
   - **Line 1 (newest event):** Bright ivory text + 14px brass monochrome SVG category icon; plays a subtle **1.5s brass border/background pulse** whenever a new event arrives so it breaks banner blindness.
   - **Line 2 (previous event):** Dimmed muted text directly below so players see cause-and-effect (e.g., *"Alex inspected an asset ($5k)"* → *"Alex sent Boutique Inn to Sealed Auction"*).
   - Tapping anywhere on the feed opens the slide-up **Table Log** drawer grouped by round (`— Round 4 —`) with emerald/crimson dollar deltas.
3. **Center Stage (1 Focal Card):**
   - Renders **one** warm ivory card with a double-rule brass/ink border:
     - `Goal Select` (Pick 1 of 2 cards at setup)
     - `Private Asset Card` (Title, Type + Neighborhood pill, Price, Boom/Steady/Recession payouts, Neighborhood pair hint, and optional `$5k Inspect` stamp revealing Gem / Standard / Flawed)
     - `Rival Turn Card` (quiet status card while a rival inspects their private asset, e.g., *"Alex is reviewing a Downtown Business…"*)
     - `Sealed-Bid Auction` (20s countdown, min bid, quick bid stepper + Lock Bid / Pass, lock-status pips for each rival)
     - `Event Card` / `Hostile Buyout` (Headline, category pill, crisp 1-sentence plain-English effect)
     - `Outcome Reveal Card` (4s or 1-tap Continue summary after Sealed Auctions and Events showing bids, winner, and Broker's Cut)
     - `Round Slip` (itemized payday receipt waiting for all players to tap Ready)
4. **Bottom Quiet Tray (~92px):**
   - Top row: Your liquid Cash (tabular mono) + 4 compact sheet triggers (`Hand`, `Goal`, `Table`, `Economy`).
   - Bottom row: **At most 2 primary action buttons** matching the current phase, each with a concise **3–5 word plain-English subtitle** (e.g., `Buy $45k` / `Earn +$7k/rd`, `Auction (20s)` / `Earn 20% broker cut`).

## 5. Tactile Audio Kit (Web Audio API)

Synthesize lightweight, zero-asset procedural sounds via Web Audio API (instant playback after first tap, global mute toggle):

| Cue | Trigger | Sound Character |
| :--- | :--- | :--- |
| **Card Slide** | New asset or event flipped | Soft filtered white-noise brush (~90ms) |
| **Brass Bell** | 20s Sealed Auction or Hostile Buyout starts / reveals | Warm harmonic chime (440Hz + 880Hz sine/triangle decay) |
| **Coin Clink** | Asset purchased, Broker's Cut earned, loan funded, or cash windfall | Crisp double metallic ping (1.4kHz → 1.9kHz) |
| **Paper Rustle** | Shared Round Slip opens or Asset inspected | Gentle low-pass paper snap (~120ms) |

## 6. Hard UI Guardrails

- **Strictly zero emojis** anywhere in the UI—all icons must be monochrome inline SVGs matching the Felt & Banknote stroke style.
- **No 5-tab bottom nav bars** and no multi-panel split dashboards on mobile.
- **No horizontal scrolling tables** on the primary screen.
- **No dark neon / cyan glow / generic purple gradients**—stick strictly to the Felt & Banknote tokens above.
