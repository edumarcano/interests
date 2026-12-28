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

Strictly divided into **three persistent regions**, with secondary sheets docked cleanly inside the middle viewport so liquid cash and live countdowns never disappear behind a menu:

1. **Top Whisper Strip (persistent):**
   - Left: `R4/12` + tappable Economy pill (`STEADY → REC`, shortened to `STD → REC` on `320px`) that opens the `Economy` sheet. When a sheet is open during a timed `AUCTION` or `BUYOUT`, the pill switches to a live countdown badge (`14s`).
   - Right: Phase-aware circular player progress pips (turn progress during active play, ready status during `GOAL_SELECT` and `ROUND_SLIP`, subtle ring marking your pip), **`?` Rules icon**, and **1-tap Sound Mute** SVG toggle.
2. **Stage Viewport (`position: relative; flex: 1`, hosts feed, card, and tray-docked sheets):**
   - **2-Line Animated Table Feed** (visible during active play; hidden on `GOAL_SELECT`, `ROUND_SLIP`, and `FINISHED`): Styled with a brass left rule on `--felt-surface`, emerald/crimson dollar tinting, a right chevron indicating tappability, and a 1.5s brass pulse when new events arrive. Tapping opens the round-grouped **Table Log** sheet.
   - **Optional Felt Loan Ping:** Compact brass-accented felt bar (never a second competing ivory card) showing borrower's cash tier and `Fund` button with remaining cash cue.
   - **Center Stage (1 Focal Card):** Renders **one** warm ivory card with a double-rule brass/ink border (`Goal Select`, `Private Asset Card`, `Rival Turn Card`, `Sealed-Bid Auction` with face/min/payout + economy mini-row + set hint + 1-row `−5k / −1k / bid / +1k / +5k` stepper, `Event Card` / `Hostile Buyout` with personal previews, `Outcome Reveal Card` including private winner-only condition band, `Round Slip` split into Rentals / Businesses / Index Dividends, and `Final Podium`).
   - **Tray-Docked Sheets:** Slide up strictly inside the Stage Viewport so the top strip and bottom tray stay visible (`Your Hand` with `Est. Payday` strip and `Assets & Index` / `Loans` tabs, `Secret Goal` with tailored progress, `Table` with your visible tier pill + rival asset lists, `Economy` 5-column tabular grid, `Table Log`, and `How to Play`).
3. **Bottom Quiet Tray (persistent):**
   - Top row: Your liquid **Cash** (tabular mono) plus a contextual `After: $Yk` preview when adjusting variable steppers, and **3 tactile icon+label sheet buttons** (`Hand`, `Goal`, `Table`) with subtle status dots (active loan, goal met, offline player).
   - Bottom row: **At most 2 primary action buttons** matching the current phase (44–48px height, including `New Room` on `FINISHED`), each with a plain-English subtitle showing exact cash impact (`→ $8k · +$7k/rd`).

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
- **Readable touch ergonomics:** Maintain an `11px` minimum font size across visible copy, keep primary CTAs at `44–48px` height and secondary/sheet controls at `36px+`, and visually distinguish raised tappable buttons from flat read-only pills.
