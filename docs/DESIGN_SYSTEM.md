# Interests v2 — Felt & Banknote Design System

> **Visual Reference:** Keep this spec as the authoritative guide for spacing, restraint, color tokens, and typography (optionally drop the interactive Felt & Banknote mobile prototype HTML into `docs/reference/interests-mobile-prototype.html` as a local visual benchmark).

## 1. Aesthetic Direction

**Felt & Banknote** is inspired by a vintage private club card table and engraved paper deeds—not a dark-mode SaaS fintech dashboard. Every screen should feel tactile, warm, calm, and legible at arm's length while talking to friends across a table.

## 2. Color Tokens

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--felt-bg` | `#0B1A15` | Primary viewport canvas (deep emerald-obsidian felt) |
| `--felt-surface` | `#122720` | Subtle tray/pill surfaces resting on the felt |
| `--ivory-card` | `#FAF7F0` | Focal deed, auction, loan, and round-slip card surface |
| `--ivory-alt` | `#F3EBDC` | Secondary card bands, slide-up drawer header, subtle inset panels |
| `--ink-primary` | `#161E1A` | Primary text on ivory cards (high contrast) |
| `--ink-muted` | `#54615A` | Secondary labels and captions on ivory cards |
| `--brass-accent` | `#D2AE62` | Borders, active player pips, auction pulse, primary highlights |
| `--brass-deep` | `#B89042` | Pressed states, double-rule inner hairlines |
| `--status-boom` | `#2E7D5B` | Boom badge & positive cash flow |
| `--status-crunch` | `#A93F35` | Crunch badge, loan debt, & forced-sale warnings |

## 3. Typography

- **Display & Deed Titles:** `Fraunces` (optical serif, weights 500–700) — gives deed names, Net Worth totals, and phase titles engraved banknote character.
- **UI Labels & Body:** `Inter` (weights 400–600) — clean, neutral legibility for buttons and sheets.
- **Currency & Timers:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` — every dollar amount, auction countdown, and cash flow figure aligns cleanly without jitter.

## 4. Layout Contract (The 1-Card Screen Rule)

The main phone viewport (`100dvh`, zero vertical page scrolling on 390×650 or 320×568) is strictly divided into **three quiet zones**:

1. **Top Whisper Strip (1 line, ~40px):**
   - Left: `R4/12` + Economy pill (`Boom`, `Steady`, or `Crunch` + tiny next-round forecast dot).
   - Center/Right: Circular player progress pips (3–6 dots, brass ring on the active player) + 1-tap Sound Mute toggle.
2. **Center Stage (1 Focal Card):**
   - Renders **one** warm ivory card with a double-rule brass/ink border (`Deed Card`, `Live 15s Auction`, `1-Tap Loan Note`, or `Round Slip`).
   - Maximum **3–4 data points** on the card face (Title, Type badge, Price, Economy-adjusted Payout). Never crowd the card with secondary tables or history logs.
3. **Bottom Quiet Tray (~88px):**
   - Top row: Your liquid Cash (tabular mono) + 4 compact sheet triggers (`Hand`, `Goal`, `Table`, `Economy`) that open clean ivory slide-up drawers.
   - Bottom row: **At most 2 primary action buttons** matching the current phase (e.g., `Buy $45k` + `Auction 15s`, or `Bid +$5k` + `Pass`).

## 5. Tactile Audio Kit (Web Audio API)

Synthesize lightweight, zero-asset procedural sounds via Web Audio API (no external MP3 downloads, instant playback after first user tap, global mute toggle in the top whisper strip):

| Cue | Trigger | Sound Character |
| :--- | :--- | :--- |
| **Card Slide** | New deed flipped on a player's turn | Soft filtered white-noise brush (~90ms) |
| **Brass Bell** | 15s auction starts or new high bid | Warm harmonic chime (440Hz + 880Hz sine/triangle decay) |
| **Coin Clink** | Deed purchased or player loan funded | Crisp double metallic ping (1.4kHz → 1.9kHz) |
| **Paper Rustle** | Shared Round Slip opens | Gentle low-pass paper snap (~120ms) |

## 6. Hard UI Guardrails

- **No 5-tab bottom nav bars** and no multi-panel split dashboards on mobile.
- **No horizontal scrolling tables** on the primary screen.
- **No dark neon / cyan glow / generic purple gradients**—stick strictly to the Felt & Banknote tokens above.
