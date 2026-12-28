# Development status

**Updated:** 2026-12-06
**Active milestone:** 8, playtest readiness (M7 merged; all M8 PRs open and unmerged)  
**Current focus:** The M8 code and automated-evidence packets (PR-M8-1 to PR-M8-8) are complete. The next step is the four-player physical LAN playtest protocol (PT-1 to PT-3) below, then tuning from human findings.

## Milestone 6: physical playtest outcome

Four independent devices (Windows host laptop, phone, tablet, Linux laptop) successfully joined and played the same match. Objective selection, synchronized spotlight rotation, business diligence, player financing, completed business acquisition, loan positions, disconnect-triggered pause, reconnect, and host resume worked in physical testing.

Two limitations emerged:

- **Limited content:** The playtest used a deterministic Q1 private business fixture. Later quarters offered few economic choices.
- **Settlement deadlock:** In a second match, the phone purchased the Q1 business using a player loan from the host (10% annual rate, three-quarter term). During Q3, the phone was the final spotlight player; passing returned `INSUFFICIENT_FUNDS` in red and did not advance the match. The final spotlight triggers settlement for *all* players, so the insolvent player and exact unpaid obligation are **not confirmed**. At that time, settlement rejected the entire quarter rather than handling defaults.

That playtest demonstrated the acquisition and repayment flow and identified the need for recurring choices and recoverable financial distress.

## Milestone 7: financial foundation

| Area | Approved policy | Delivery |
| --- | --- | --- |
| **A4: business distributions** | Separate work pay and ownership returns; company cash/claims; Q1 starting-company operations; Q2 acquisition fixture; 80/20 surplus split | Starting-company performance, growth, labor exit, ownership and consent are implemented in M7. Managed companies also use authored fixed labor and earned-quarter performance. |
| **A5: default and insolvency** | Partial payments, explicit living/operating/work/loan claims, ordinary principal interest, fixed maturity and private recovery outcomes | Claims/cash cure, asset bank loans, market lending and shared closing are implemented in M7. Foreclosure, bankruptcy, write-offs and secured player loans remain deferred. |

ARCH-039 and GAME_DESIGN 16.3.2 record the approved integrated calibration. Opening company loans pay from Q1 to Q28 at 8% fixed APR; debt exists once in the loan registry and company equity derives it. Employment-only recurring income for the three owner profiles is zero. Work compensation and ownership distributions are funded once from company cash. Old saves require their compatible build; no automatic conversion occurs.

The three profiles' ordinary quarterly personal surpluses before cash yield are $6,994.50, $11,548.17 and $3,144.50. Exact starting-fixture tests cover all eight profiles; company tests cover on-time 28-quarter repayment, uncompensated work, arrears cure, privacy and atomic numeric rejection. The original financed acquisition still pays $3,000 and retains $750 from Q2; normalized starting income also makes the shorter original loan affordable. Distress acceptance scenarios deliberately exercise inadequate resources rather than assume that purchase still defaults.

## Financial acceptance checkpoint

The six fixed-seed scenarios documented in `docs/SIMULATION.md` use the real command/spotlight API and continue through Q4 to Q5. They cover the ordinary financed acquisition and explicitly synthetic living-cost, mortgage, cyclic-loan, company-loss and post-maturity recovery boundaries. The $200 recovery fixture collects $215 in Q4 without compounding unpaid interest. Scenario tests reconcile every personal/company cash posting and repeat deterministically.

A 25-game, eight-quarter passive run completed all 200 settlements without engine failures or missed payments. Repeating the batch and the six acceptance scenarios produced identical JSON. This establishes deterministic execution for those fixtures, not strategy balance.

Four independent Chrome contexts completed ordinary and synthetic distress variants through Q5. The acquired company paid $3,000 per quarter from Q2 and retained $2,250 by Q5. Borrower/lender overdue feedback, unpaid living costs, 320px layout, reload and process restart passed; all four private views survived restart unchanged. Server integration checks cover once-only command settlement and HTTP/socket/bootstrap/error privacy. No new physical-device playtest was performed.

The default Windows test run again hit fork-worker exit code 3221226505; a bounded single-worker full-suite rerun passed all 653 tests. An existing recovery-browser setup synchronization failure passed on targeted rerun. No test-tooling change or claim of resolved worker instability accompanies this financial work.

## M7 completion delivery

ARCH-040 records the approved M7 completion boundary. GAME_DESIGN owns the rules. The stack implements the full economic loop and explicit objective finales. Packet 9 records the ordinary match evidence, and each M7 PR retained its review boundary.

| Packet | Deliverable | Current state |
| --- | --- | --- |
| 1 | Canonical completion policy and immutable rule data | Delivered in merged [PR #36](https://github.com/edumarcano/interests/pull/36), `codex/m7-completion-policies`; both Remora review axes passed; runtime activation unchanged |
| 2 | Entitlements, basis/history, career/focus, financing and terminal contracts | Implemented on `codex/m7-state-foundations`; delivered in merged [PR #37](https://github.com/edumarcano/interests/pull/37), stacked on #36; both Remora axes passed |
| 3 | Public-fund buy/sell/rebalance, fees and browser controls | Delivered in merged [PR #38](https://github.com/edumarcano/interests/pull/38), `codex/m7-public-markets`, stacked on #37; both Remora review axes passed |
| 4 | Careers, executive ownership, resignation and equal-cost management conversion | Delivered in merged [PR #39](https://github.com/edumarcano/interests/pull/39), `codex/m7-career-labor`, stacked on #38 |
| 5 | Bank underwriting, fixed/variable property finance, sale/refinance/renovation | Delivered in merged [PR #40](https://github.com/edumarcano/interests/pull/40), stacked on #39; both Remora review axes passed |
| 6 | Business expansion, stake sale/issuance, multi-party capital and public bids | Delivered in merged [PR #41](https://github.com/edumarcano/interests/pull/41), stacked on #40; both Remora review axes passed |
| 7 | Operating economy, recurring private/public content and non-player alternatives | Delivered in merged [PR #42](https://github.com/edumarcano/interests/pull/42), stacked on #41. Both Remora review axes passed locally. Hosted CI #121 passed on `725c642`. |
| 8 | All eight objective evaluators/finales and durable victory/Q32 draw | Delivered in merged [PR #43](https://github.com/edumarcano/interests/pull/43), stacked on #42. Both Remora review axes passed. Local typecheck, lint, build, 1,120 tests and 20 Chromium scenarios passed. Hosted CI #123 passed on `49fd72c`. |
| 9 | Ordinary complete-match journeys, four-client result/restart proof, M7 handoff | Delivered in merged [PR #44](https://github.com/edumarcano/interests/pull/44), stacked on #43. Both Remora review axes passed. Local typecheck, lint, build, 1,128 tests and 21 Chromium scenarios passed. |
| 10 | Pre-merge M7 stabilization (P0 executive exit crash, P1 settlement/quoting/buyer/career/sort fixes, P2 hygiene) | Delivered in merged [PR #45](https://github.com/edumarcano/interests/pull/45), `fix/m7-stabilization`, stacked on #44, merged into `main` at `ceaa57f`. Both Remora review axes approved with observations. Local typecheck, lint, build, 1,177 tests and Remora check passed. The local Playwright Chromium run was unavailable (browser binary absent), so browser specs were deferred to hosted CI. |

Each packet requires relevant behavior tests, typecheck, lint, tests and Remora split-axis review. Browser-facing changes also require build and applicable E2E proof. Record actual PR/head/check state here as delivery changes; leave every PR unmerged unless the user explicitly approves merging.

The planning audit on `38bfead` passed typecheck, build, 653 tests and five browser scenarios. Lint passed with existing warnings; Remora's local manifest/hash consistency check passed without trusted-source provenance verification. Loopback server tests required execution outside the sandbox. These are baseline results, not verification of pending M7 features.

### Packet 1 verification

Typecheck and all 657 tests passed. Lint exited successfully with the existing 517 warnings and three infos. The real financial-acceptance CLI ran twice through `node --import tsx`; its outputs matched and all six scenarios reached Q5. This verifies unchanged active behavior, not pending M7 actions. Independent Remora specification and standards reviews passed with no blockers. PR #36 head `965f5c0` passed hosted CI run 108 and was later merged. Exact objective threshold assertions will accompany evaluator tests in packet 8.

### Packet 2 verification

Quarter-start property and recurring income/living entitlements, acquisition/disposal evidence, labor/focus state, four-quarter observations and private finance/requirement projections are implemented. The state includes terminal contracts and command rejection; production victory/draw execution remains packet 8. ARCH-041 records ownership and compatibility details.

All 676 tests and typecheck passed. Lint passed with 584 warnings and three infos; build passed. Both independent Remora axes approved after fixing public-close overflow rejection and ownership/basis snapshot reconciliation. Real command execution reached Q6 with exactly Q2-Q5 retained for all four players; repeated output matched. The six financial acceptance scenarios still reach Q5 and repeat identically. All five browser scenarios passed, including ordinary and synthetic distress paths, seat recovery and process restart. PR #37 head `32b0282` passed hosted CI run 111 and was later merged.

The three isolated feature worktrees begin at `09b304a`. Integrate and publish in markets → career → bank/property order, rebasing descendants and resolving shared contracts before each verification/review checkpoint. Worktree dependencies reuse local installed packages; invoke their local `node_modules/.bin` tools directly because pnpm's automatic worktree restoration attempts an uncached registry install. No dependencies or lockfile changed.

### Packet 3 verification

`TRADE_PUBLIC_MARKETS` buys, sells or rebalances the three value-balance funds atomically. The engine quotes 25 BPS fees per instrument, capitalizes purchase fees, removes weighted cost basis on sales and retains signed disposal evidence. Cash journals distinguish purchases, sale principal and fees. Opening holdings still determine dividends; closing holdings receive the current quarter's price return. A successful basket finishes the spotlight and the fourth basket settles exactly once.

The browser displays private holdings, basis, yields and server-calculated previews during round start and spotlights. The read-only preview endpoint authenticates the room cookie, derives the recipient, validates origin and respects reserved cash. Confirmation uses the existing revision/idempotency command path and revalidates affordability. Paired projections keep other players' basis and disposal evidence private.

Focused tests cover weighted basis, HALF_UP fees, cash-funded rebalancing, losses, unsafe/malformed inputs, cash reservations, transient posting overflow, journal exhaustion, opening dividends after liquidation and final-settlement rollback. HTTP/socket/SQLite tests persist the last-spotlight trade, journals and settlement once, including receipt retry. A production-build four-browser journey bought Growth Fund for all four players, sold $50 and bought $40 in Q2 with 23 cents in fees and $9.77 net cash received, checked a 320px preview and preserved holdings on reload.

Typecheck, lint, the production build and all six browser scenarios passed. Separate Remora specification and engineering reviews found no blockers after correcting preview rejection for unsafe intermediate cash postings and checking snapshot validation against the room membership. A reproduced timeout bug then led to shared canonical command comparison between browser and server: the browser reuses the original market command ID on retry. All 705 tests and the production four-browser market journey passed with that fix. The quote and execution agree on the trade itself; the final spotlight can still reject the basket if quarter settlement cannot commit. These checks do not establish objective reachability or balance.

PR #38 was later merged. Hosted CI run #115 passed at `f18648a`, including the timeout fix.

### Packet 4 verification

Persistent current-capacity career quotes, acceptance, resignation and owner-work conversion are implemented through authenticated commands and browser controls. Employment replaces the previous labor role; current-quarter earned rights and unpaid worker claims survive. Executive ownership requires $100,000 of secondary consideration plus the separate 2% ($2,000) business purchase fee; cash required and acquisition basis are $102,000 while enterprise value remains $100,000 and company cash remains zero. ARCH-043 owns the contracts and prototype authored terms.

Private finance displays include current and earned income/living costs, funds and basis, properties, company management costs and exact owner-only objective instructions. The instructions include control, protected living costs, source grouping and income exclusions; this packet does not calculate finale eligibility or declare a winner.

PR #39 head `6bd4101` passed hosted CI run #116 and was later merged. On public-markets packet 3 at `f18648a`, all 729 unit/integration tests and seven production-build browser scenarios passed, along with lint, all six TypeScript projects and Remora local manifest/hash consistency. Trusted-source provenance was not checked. The browser career journey uses four ordinary clients and a 320-pixel phone viewport, verifies authoritative HTTP amounts and recipient privacy, advances to Q2 once, reloads, and preserves compensation through a real process restart. Existing financial/recovery browser journeys remain passing. A stricter single-labor-role invariant required correcting an explicitly synthetic arrears fixture that previously assigned two active owner-work contracts; its original company now has equal-cost management.

Engine tests cover stable/no-RNG quotes, objective/profile neutrality, funded executive equity and basis, affordability/stale/offturn rejection, one-action spotlight advancement, fourth-action settlement rollback, three starting-owner conversions, partial management payables and retained worker arrears. An ordinary production-command journey reaches a funded executive ownership position without injected wealth. The missing purchase fee was reproduced before repair by a $100,000-only affordability test; the repaired quote rejects that amount, posts the fee separately and rolls back consideration if fee journaling fails. Component tests cover command payloads, timing, disabled/error states and private requirements. Synthetic liquidity/shortfall fixtures are labeled separately from the ordinary career browser journey. Remora specification and engineering reviews found no blockers after the fee correction and integration of the market retry fix.

### Packet 5 verification

Asset-borrower fixed/variable mortgages, current credit-grade/LTV/DSCR underwriting, property cash/reserves, acquisition, sale, performing/no-cash-out refinancing, once-only renovation and voluntary reserve funding are implemented. Three stable authored NPC property quotes make the slice playable before packet 7's recurring generation. Opening balances, the legacy mortgage and the Q1 business fixture retain their existing behavior. ARCH-044 owns the contract; multiplayer sale/refinance consent, shared-property management rights and business actions remain packet 6.

Standalone on the packet 2 foundations, the 694-test suite passed with loopback access, and the production web build passed. Six Chromium scenarios passed, including an ordinary four-client mortgage review, local cancellation and funded close at 320px. Engine cases cover first payment next quarter, canonical asset debt before distributions, shared ownership, property defaults/cash cure, legacy payoff, earned-quarter sale/renovation, fixed/variable pricing and maturity-preserving resets, numeric/permission rejection and paired-state privacy. Server execution persists the real property close, bank journal and retry receipt once; forged terms are rejected. Reproduced browser spotlight setup races now wait for the next active client before continuing; no transport or gameplay workaround is introduced. New property and loan positions remain private. These are local implementation results; no physical-device playtest is claimed. The combined stack at `7829a8b` passed all 747 unit/integration tests and eight production browser scenarios. All six TypeScript projects, lint, the build and the local Remora harness check passed. Specification and engineering reviews found no blocker. PR #40 was stacked on #39. GitHub CI run #117 passed on head `df98bd6`; the PR was later merged.

### Packet 6 verification

Stake sales pay the seller, charge both approved fees, and preserve dated basis and earned ownership. Equity issuance puts funds into the company. Players can make targeted or open cash-backed loan and equity offers, compare eligible offers, and confirm the selected terms. Editing the final terms invalidates the affected confirmations. Shared expansion uses company reserves and raises next-quarter profit. Former working owners can exit ownership after resigning while their unpaid claims and company replacement labor remain intact.

A seller can list a stake at auction; the eligible seats submit one sealed bid or pass. Buyer fees are reserved with the bid, losing holds release at close, and the first accepted bid wins an exact tie. Joint property sale, refinance and renovation require all owners to confirm a frozen quote; sales pay 60/40 or other actual ownership shares and refinance/renovation charge only the named payer. A changed live quote cannot close on stale approval, but the payer can still withdraw and release the hold.

The combined stack at `d57d3e8` passed 868 unit/integration tests, all 13 production Chromium scenarios, typecheck, lint, build and the local Remora harness check. Four-browser runs at 320px closed a $1,000 stake sale, preserved a $500 selected loan at 6.25%, selected $600 equity for 8%, and resolved competing $1,200 bids after a restart. The shared-property browser run used a labeled synthetic ownership fixture, preserved both owners' rights through restart, and reconciled the exact 60/40 payout. Socket, HTTP and SQLite tests cover recipient privacy and receipt retry. Both Remora review axes passed after fixing withdrawal when a refinance quote has changed. PR #41 was later merged. New fixed business loans have canonical servicing and a trusted funded-close primitive; recurring acquisition and an ordinary shared-property purchase path remain in packet 7.

### Packet 7 implementation and verification

PR #41 head `c5adba4` passed hosted CI run #119 and was later merged. Packet 7 was delivered in [PR #42](https://github.com/edumarcano/interests/pull/42) at `725c642`; hosted CI run #121 passed. ARCH-047 and ARCH-048 describe the operating and discovery contracts. The economy adjusts rates and credit, inflation, occupancy, property value and realized company performance. Rate resets, renovation and expansion preserve the closing quarter’s earned rights. A sole owner may explicitly fund an expansion shortfall from personal cash; the contribution and company expenditure reconcile atomically and preserve ownership dates.

Ordinary setup creates one private card per seat each quarter without the Q1 demonstration company. Focus, capacity and holdings influence later discovery without reading hidden objectives. Diligence reveals stable facts after the fee. Cash and bank acquisition use exact engine quotes and booked cash, fees, reserves, ownership basis and canonical debt. The catalogue includes a $650k residential court, $1.1M commercial center and $1M managed service group; residential and commercial types persist on the owned asset. Shared catalogue purchases take unanimous same-terms buyer commitments, then use the existing mortgage and purchase path with one loan. The lead retains their own personal reserve.

Five fixed-rate market borrowers offer different sizes, terms and repayment risk. Funding spends actual cash and creates one canonical loan; payment starts next quarter. The lender sees scheduled terms and actual payments. Same-borrower repeat funding is blocked while a loan is live. A frozen loan quote retains the base rate used to create it. A seasoned sole-owner company can receive a scarce matched buyer card whose bid remains fixed. The private exit quote shows company cash included, fees, claims/payoff and net proceeds. Closing clears related claims, preserves earned rights and removes the sold company from future operations.

Verified component journeys include an ordinary 60/40 shared bank purchase and joint sale after restart (`96d14c9`), business bank and property cash purchases with paid diligence (`a40dcc8`), market lending through first payment and restart (`0292075`), and an ordinary four-client whole-company exit after cancelled review and restart (`ad89615`). The capacity/funding checkpoint passed 954 integrated tests; the larger-listings and business-exit branches passed 963 and 962 respectively before the final combination. The full combined implementation at `3cfa021` passed 986 unit/server tests, all 19 production Chromium scenarios, six typechecks, lint, web build and local Remora manifest/hash verification. Both review axes passed after correcting the property reserve check, frozen quote-rate validation and fixture identities. Lint retains warnings, and physical playtests remain in M8.

The `ordinary-npc-close-0` command evidence closed bank-backed purchases in Q5 and cash purchases in Q12/Q14 on the same acquisition implementation. The Q5 company paid $99,650 price, $1,993 fee and $44,639.81 buyer cash with a $59,790 balance-sheet loan. The `landmark-content-0` proof acquired the residential court in Q9, commercial center in Q15 and service group in Q16 through ordinary commands. These receipts prove funded paths and remain tied to their tested content revisions. Browser proofs use production commands and real sessions; explicitly synthetic fixtures cover counter, loan and qualification boundaries.

### Packet 7 purchased-company performance

Local, regional, mature-service and Executive ownership companies use authored fixed necessary labor under the same operating rules. Closing revenue, after-labor profit, value and cash still reconcile to the quote. The model begins in acquisition quarter + 1 and preserves the original first earned operating quarter. Fixed annual labor is $60k for local and Executive companies, $180k for regional companies and $360k for mature-service companies. ARCH-048 records these prototype assumptions.

The `managed-proof-0` ordinary command proof repeats byte-for-byte for local purchase in Q3, regional in Q9, mature service group in Q12 and Executive ownership in Q4. Each then settles two earned quarters with actual costs and bounded operating movement. The accepted packet 7 suite includes the property fixture correction, which checks the financed property by ID even when the player also has an opening rental.

### Packet 8 objective and terminal implementation

The evaluator measures current ownership, cash, leverage and four actual completed quarters. It applies the approved objective safeguards to canonical interest receipts and dated disposals. An independently valued entry floor limits objective gain credit after a discounted negotiated ownership purchase. The actual cash cost and losses remain in the financial records, and genuine non-player bargains retain their actual cost for objectives. Only the recipient sees qualitative progress, exact requirements and explicit finale controls. `PURSUE_FINALE` reuses the owning economic close, checks eligibility before and after its immediate effects, and commits a winner without advancing the spotlight. Qualifying Magnates and Financiers have private standing offers alongside ordinary options, which permit a finale regardless of the current card. Explicit rejections leave funds, journals, counters and RNG intact.

The Q32 draw settles the actual final quarter once, records earned Q29–Q32 observations and retains Q32 opening entitlements. Q32 market returns apply. Q33 content, operating preparation, rate changes, basis and randomness are skipped. A four-client HTTP, socket and SQLite test plays through 164 accepted commands and uses an explicitly synthetic temporary-database trigger to demonstrate complete rollback when the terminal status write fails. The retry commits once. Terminal reads and receipt retries remain available after restart, with no active-match pause controls. A four-browser production-build run reaches the same draw and preserves the host's final view with peers offline.

Packet 9 records the ordinary paths for all eight objectives and the four-browser Executive Owner finish after process restart.

## Packet 9 ordinary Standard V1 acceptance

The engine suite replays two golden command logs through the production `applyPlayerCommand` path. Each log starts from `createGame` with the normal names, profiles, objective offers, cash and assets, applies every accepted command in order, and repeats byte-for-byte. A forged, off-turn or already-finished finale is rejected without changing state. The simulation suite adds one policy-driven witness per objective: the `active-policy-v1` policy, using only recipient projections and public rules, reaches each of the eight explicit finales from a seed prefix and game index, with no scripted turn list. This is reachability evidence for the recorded matches.
A separate production-build Playwright test drives four independent browser clients through room creation, ordinary setup, career and fund actions and an explicit Executive Owner win in Q20. An engine test replays the same plan so rule changes cannot silently invalidate it. The launcher fixes the match seed through a server-owned test dependency. The default server uses crypto-generated seeds. The browser performs normal credential, lobby, host-start and gameplay flows, and server persistence checks exactly one accepted finale, two closing journal entries and one result event. All four clients see the winner, economic action and public ownership after reload and process restart. The final Q20 revision retains Q19 as the last settlement. The Q32 no-finale flow retains its own ordinary browser and SQLite restart proof, with one actual Q32 settlement and no Q33 preparation.

Four-client purchase scenarios use that same ordinary seed mechanism to exercise both bank-plus-equity and bank-plus-player-loan financing. Each starts a private recurring company purchase, checks invite visibility and confirms one cash hold before server restart. The participants resume, complete consent and reconcile their cash and funded principal after closing.

To rerun the focused evidence, use `pnpm test packages/engine/src/objectives/ordinaryAcceptance.test.ts packages/engine/src/objectives/browserVictoryPlan.test.ts packages/simulation/src/objectiveReachability.test.ts` and `pnpm exec playwright test apps/web/e2e/objectiveVictory.spec.ts apps/web/e2e/safetyDraw.spec.ts` after building the web app. The integrated revision passed typecheck, lint with warnings, build, 1,128 Vitest cases and 21 Chromium scenarios. The Remora local manifest and hash check passed.

## M8 legacy transaction retirement

The M6 `cash-business-purchase` transaction machine and `q1-business-diagnostic` setup are retired. Ordinary matches, server recovery, and finance acceptance use Standard V1 recurring cards and the active M7 consent transactions.

The four consent deals now share one coordinator. The initiator is confirmed when the proposal is opened or revised and that confirmation is legal, including after the initiator selects or withdraws a chosen business loan or equity offer. Counterparties still confirm, and the initiator still closes. Clients send `CONFIRM_TRANSACTION`, `WITHDRAW_TRANSACTION`, `CLOSE_TRANSACTION`, and `CANCEL_TRANSACTION`. A sealed auction still cancels through `CANCEL_TRANSACTION` without a terms revision. `PURSUE_FINALE` can close a qualifying founder expansion or shared recurring acquisition. Dead progress counters and the test-only objective-evidence override are removed; public-market disposal records and the accepted anti-gaming basis rules remain. Compatibility was engine `0.0.19`, shared `0.0.20`, rules `0.0.13`, and persistence `0.0.16` at that point.

## M8 balance and pacing (PR-M8-5)

The 40-game `m8-baseline` run of `active-policy-v1` proved the M7 constants were unbalanced. This pass applies the four approved corrections recorded in ARCH-051 and recalibrates the prototype objective targets with the same policy.

| Telemetry, 40 games | Baseline `m8-baseline` | Rebalanced `m8-rebalanced` |
| --- | --- | --- |
| Ordinary wins / safety draws | 22 / 18 (45% draws) | 40 / 0 |
| Win quarter (min / median / max) | Q12 / Q17 for Executive Owner | Q16 / Q20 / Q28 overall |
| Wins by objective | Executive Owner 19; Founder, Property Magnate, Independent, Financier, Deal Maker 0 | Capital Allocator 10, Executive Owner 8, Deal Maker 7, Property Magnate 5, Financier 3, Wealth Architect 3, Founder 2, Independent 2 |
| Largest single-objective share | 19 of 19 wins | 25% (10 of 40) |
| Passive review draws, Q1-Q8 / Q9+ | 82.2% / 78.8% | 0% / 0% |
| Major raises per game | 25.6, uncapped salary | 26.6, salary capped at $300,000 with a two-quarter gap |
| Business expansions | 432 uncapped, $3.52M | 318 capped, $1.46M |
| Market loans defaulting | 11 of 11 `seasonal-freight-loan` | 4 `seasonal-freight-loan` defaults; 53 of 210 funded market loans defaulted overall, mostly in recession quarters |
| Command rejections | not reported | 9 `FINALE_INELIGIBLE` attempts, no other rejection codes |

Executive Owner now needs the one-time executive position to reach its tier, so it competes at Q22.5 rather than dominating. Independent remains the slowest route at a Q26.5 median over two wins. Wealth Architect, Founder and Independent are still thin, and human sessions must judge them. Per-seat win rates are 50% for Capital Allocator and 42% for Executive Owner, and the Early-Stage Entrepreneur profile won none of its 20 seats; these are open M8 findings, not resolved balance.

`BUY_PROPERTY` and `SELL_PROPERTY` are accepted inside `PURSUE_FINALE`, as are property-acquisition and joint-property consent closes and secondary stake sales. The server schema and shared protocol accept them. Compatibility is engine `0.0.20`, shared `0.0.21`, rules `0.0.14` and persistence `0.0.17`.

Reproduce the telemetry with `pnpm --filter @interests/simulation simulate -- --scenario active-policy-v1 --games 40 --seed-prefix m8-rebalanced`. The Chromium run of `objectiveVictory.spec.ts` could not execute in the sandbox because browsers are not installed. Its exact seed and button plan is proven through the engine in `browserVictoryPlan.test.ts`.

## M8 educational receipts and projections (PR-M8-6)

PR-M8-6 extends the canonical settlement outcome and the recipient projections so the mobile player view can render a truthful Last Quarter Receipt without client-side finance. The outcome now holds per-player cash summaries that reconcile to the journal, per-instrument market revaluation lines and per-property settlement rows. Each player sees only their own lines. Public economic conditions add the base-rate change, a bucketed economic-activity readout and the last market returns, and still never expose the hidden regime. Objective checks carry display units, assets and loans carry human names, pending business expansions are visible, and objective summaries are split into build and finale text. Compatibility is engine `0.0.20`, shared `0.0.21`, rules `0.0.13`, and persistence `0.0.17`.


## M8 delivery summary

Every M8 PR is open and unmerged. Merge only with explicit user approval, in this order (each PR's base branch merges first): PR-M8-1 (#46), PR-M8-3 (#47), PR-M8-4 (#49), PR-M8-6 (#50), PR-M8-5 (#51), PR-M8-2 (#48), PR-M8-7 (#52), PR-M8-8 (#53).

| PR | Branch | Deliverable | Status |
| --- | --- | --- | --- |
| PR-M8-1 | `feat/m8-simulation-policy-runner` ([#46](https://github.com/edumarcano/interests/pull/46)) | Spotlight-aware 8-objective policy runner and baseline telemetry | Open, unmerged |
| PR-M8-2 | `refactor/m8-web-format-errors` ([#48](https://github.com/edumarcano/interests/pull/48)) | Shared web `format.ts`, exact input parsers, human error copy, display names | Open, unmerged |
| PR-M8-3 | `refactor/m8-retire-legacy-cash-purchase` ([#47](https://github.com/edumarcano/interests/pull/47)) | Retire the M6 cash business purchase and Q1 diagnostic | Open, unmerged |
| PR-M8-4 | `refactor/m8-unified-consent-and-ledgers` ([#49](https://github.com/edumarcano/interests/pull/49)) | One consent coordinator, 3-click initiator auto-confirm, dead ledgers removed | Open, unmerged |
| PR-M8-5 | `feat/m8-balance-and-pacing` ([#51](https://github.com/edumarcano/interests/pull/51)) | Career, expansion, recurring deck and objective rebalance to Q16-Q22 (ARCH-051) | Open, unmerged |
| PR-M8-6 | `feat/m8-educational-receipts-projections` ([#50](https://github.com/edumarcano/interests/pull/50)) | Exact settlement receipts and privacy-safe macro projections | Open, unmerged |
| PR-M8-7 | `feat/m8-mobile-player-view-ux` ([#52](https://github.com/edumarcano/interests/pull/52)) | Tabbed mobile Player View, sticky header, Last Quarter Receipt, objective progress bars | Open, unmerged |
| PR-M8-8 | `test/m8-playtest-readiness-campaign` ([#53](https://github.com/edumarcano/interests/pull/53)) | Four-viewport player-view E2E, `pnpm play` LAN smoke check, this playtest protocol | Open, unmerged; verification below |

### PR-M8-8 verification

- `apps/web/e2e/mobilePlayerView.spec.ts` drives four independent Chromium contexts (1280x800 host, 390x844, 320x568, 768x1024) on seed `m8-mobile-player-view-1`. It covers lobby QR and join link, inline Build/Finale rules, all five tabs with zero horizontal overflow, the desktop Snapshot rail, the Q1 empty receipt, progress bars without `NaN`/`Infinity`, a real Q1 to Q2 settlement (two Broad Market Fund buys, two passes), the populated receipt matching `self.lastSettlement`, observable economic conditions without `currentRegime`/`regimeUsed`, and seat 2 never receiving seat 1's objective.
- LAN launcher smoke: `pnpm play` on a spare port with a temporary database served the production bundle at `/`, answered `/api/health`, listed LAN origins at `/api/runtime-info`, created a room and served its `/?room=CODE` join deep link, and the port was closed after the process tree was killed. `apps/server/test/staticServing.test.ts` and `lanDiscovery.test.ts` already cover the same server helpers, so no new unit test was added. The smoke run is manual, not a committed test.
- Exact check counts are recorded in the PR description when the branch is committed.

## Four-player physical LAN playtest protocol

### Pre-flight

1. On the host machine run `pnpm build:web`, then `pnpm play`. The launcher binds `0.0.0.0:3000` and prints `Local origin` and one or more `LAN origin` lines.
2. Pick the LAN origin on the same network as the phones (a virtual-adapter address such as `192.168.56.1` will not work). Open it on the host, create a room, and have the other three players scan the lobby QR code or open the join link.
3. On Windows, allow Node.js through the firewall for private networks if other devices cannot connect. Confirm `http://<LAN origin>/api/health` loads on a phone first.
4. Use four devices (for example laptop, two phones, tablet) on one network. Keep a clock and a notes sheet. Record the build commit.

### PT-1: clarity and phone UX

- Each player reads the two objective cards without help. Note whether the inline Build and Finale text is enough to choose.
- After Q1 settles, each player explains their Last Quarter Receipt (opening cash, net change, markets, arrears) in their own words.
- On phones, move through all five tabs (Turn, Finances, Portfolio, Objective, Table). Note any horizontal scrolling, hidden controls or lost context.
- Confirm Pass Spotlight in the sticky header is always reachable and appears only on the active player's screen.
- Complete one deal and count the clicks for the 3-click consent flow (propose, counterparty confirms, initiator closes).

### PT-2: pacing and balance

- Target 45 to 60 minutes of active play, with a decisive objective finale between Q16 and Q22. Log the finishing quarter and elapsed time.
- Record which objectives were chosen and whether any felt unwinnable or obvious.
- Watch the open M8 telemetry findings: `early-stage-entrepreneur` won 0 of 20 policy seats, `Independent` was the slowest objective (median Q26.5), and recession quarters drove most market-loan defaults (53 of 210 funded loans). Note if human play shows the same stress.

### PT-3: table talk, multi-party deals and resilience

- Complete at least one player-to-player loan, equity sale or co-purchase, with negotiation spoken at the table.
- Mid-match, put one phone to sleep (or switch Wi-Fi briefly) for about a minute, then reopen it. Confirm it rejoins at the same quarter and revision with its private view intact, and that the match pauses and resumes as designed.

### What each evidence type proves

- **Automated tests** prove deterministic rules, accounting and privacy, the five-tab layout without overflow at 320, 390, 768 and 1280 px, and server startup and restart behavior. They do not show that anyone understands the screens.
- **Only physical playtests** can validate comprehension, enjoyment, real Wi-Fi and firewall behavior, touch ergonomics, table-talk pace, human-scale game length and whether the policy-based balance numbers hold for people.

## M7 completion and M8 handoff

M7 acceptance covers ordinary reachability for all eight objectives, a four-client winner with durable public results, an ordinary Q32 draw, and the financial, privacy, consent and restart regressions recorded above. Synthetic boundaries remain labeled. Keep this deterministic coverage and the current family/LAN evidence as regression protection.

M8 owns strategy comparisons, empirical balance and repetition findings, numerical tuning from those findings, and real human playtests. The first human sessions should assess clarity and pacing of choices, how meaningful the tradeoffs feel, and how long active play takes. The current evidence establishes legal outcomes and repeatable accounting. Human enjoyment, balance and duration still need validation.

`GAME_DESIGN.md` and `DECISIONS.md` own policy. The milestone boundaries remain in `ARCHITECTURE.md`, with accepted decisions superseding its older dependency summaries.
