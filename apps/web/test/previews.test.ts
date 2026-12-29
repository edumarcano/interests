import { PROTOCOL_VERSION, type RoomSnapshot } from "@interests/v2-protocol";
import { createStarterDeck } from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  getAuctionBidImpact,
  getDistrictGrantPreview,
  getEventPersonalPreview,
  getFreezeChoicePreview,
  getGoalProgress,
  getLoanOverlapDue,
  getProjectedRoundCashFlow,
  getSellDeedImpact,
  getTierShiftHint,
} from "../src/previews";

const deck = createStarterDeck(1);
function getDeed(templateId: string) {
  const deed = deck.find((d) => d.templateId === templateId);
  if (!deed) throw new Error(`Missing deed ${templateId}`);
  return deed;
}

const studio = getDeed("rent-studio"); // Downtown, $35k, Steady +4k, Boom +6k, Rec +2k
const townhome = getDeed("rent-townhome"); // Downtown, $45k, Steady +5k, Boom +7k, Rec +3k
const hotel = getDeed("biz-hotel"); // Downtown, $70k, Steady +10k, Boom +14k, Rec -4k

function makeSnap(overrides: Partial<RoomSnapshot> = {}): RoomSnapshot {
  return {
    protocolVersion: PROTOCOL_VERSION,
    code: "TEST",
    phase: "TURN",
    round: 4,
    maxRounds: 12,
    economy: "STEADY",
    nextEconomyForecast: "RECESSION",
    indexPrice: 10_000,
    indexDividend: 1_000,
    hostPlayerId: "p1",
    activePlayerId: "p1",
    publicFocalSummary: null,
    publicEventCard: null,
    activeAuction: null,
    activeBuyout: null,
    lastReveal: null,
    openLoanRequest: null,
    lastRoundSlip: null,
    recentLog: [],
    deckRemaining: 30,
    discardCount: 10,
    hasTradedIndexThisTurn: false,
    players: [
      {
        id: "p1",
        name: "Alex",
        cashTier: "MID",
        deeds: [studio, hotel],
        frozenDeedIds: [],
        indexShares: 3,
        activeLoans: [],
        loansCollectedCount: 1,
        auctionsWonCount: 2,
        defaultPenalties: 0,
        connected: true,
        ready: false,
        secretGoalId: null,
      },
      {
        id: "p2",
        name: "Maya",
        cashTier: "LOW",
        deeds: [townhome],
        frozenDeedIds: [],
        indexShares: 0,
        activeLoans: [],
        loansCollectedCount: 0,
        auctionsWonCount: 0,
        defaultPenalties: 0,
        connected: true,
        ready: false,
        secretGoalId: null,
      },
    ],
    standings: null,
    winnerIds: null,
    myPlayerId: "p1",
    myCash: 40_000,
    myNetWorth: 175_000,
    myOfferedGoals: null,
    mySecretGoal: {
      id: "district-mogul",
      title: "District Mogul",
      description: "Own strictly more Assets in any single Neighborhood",
      bonusAmount: 40_000,
    },
    myPrivateDeed: null,
    myInspectedCondition: null,
    myDeedConditions: {
      [studio.instanceId]: "GEM",
      [hotel.instanceId]: "STANDARD",
    },
    myRoundSlip: null,
    myRevealCondition: null,
    myAuctionSubmission: null,
    ...overrides,
  };
}

describe("client cash and rule previews", () => {
  it("projects round cash flow identically to Round Slip, keeping set bonus on frozen deeds", () => {
    const snap = makeSnap({
      players: [
        {
          id: "p1",
          name: "Alex",
          cashTier: "MID",
          deeds: [studio, hotel], // 2 Downtown => +4k bonus
          frozenDeedIds: [hotel.instanceId],
          indexShares: 2,
          activeLoans: [
            {
              id: "l1",
              borrowerId: "p1",
              lenderId: "p2",
              principal: 15_000,
              totalDue: 18_000,
              createdRound: 1,
              dueRound: 4,
              status: "ACTIVE",
              repaidAmount: 0,
            },
          ],
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
          secretGoalId: null,
        },
      ],
    });
    // Steady now: salary 10k - living 10k + studio(4k+3k GEM) + hotel(frozen=0) + set(4k) + div(2k) - loan(18k) = -5k
    expect(getProjectedRoundCashFlow(snap, "STEADY", 4)).toBe(-5_000);
    // Recession next (no freeze, no due loan): studio(2k+3k GEM) + hotel(-4k) + set(4k) + div(0) = +5k
    expect(getProjectedRoundCashFlow(snap, "RECESSION", 5)).toBe(5_000);
  });

  it("identifies Surprise Bill freeze target and flags trap when payout > $8k", () => {
    const preview = getFreezeChoicePreview(makeSnap());
    expect(preview?.deed.instanceId).toBe(hotel.instanceId);
    expect(preview?.payoutLost).toBe(10_000);
    expect(preview?.isWorseThanPaying).toBe(true);
  });

  it("computes sealed auction auto-liquidation and tier shift accurately", () => {
    const impact = getAuctionBidImpact(makeSnap({ myCash: 62_000 }), 80_000);
    // Short $18k -> sells 2 Index shares ($20k) -> $82k - $80k = $2k (High -> Low)
    expect(impact.sharesSold).toBe(2);
    expect(impact.liquidationProceeds).toBe(20_000);
    expect(impact.cashAfter).toBe(2_000);
    expect(impact.tierShift).toBe("High → Low");
  });

  it("flags set-bonus break only when selling drops a neighborhood from 2 to 1", () => {
    const snap = makeSnap();
    const breakImpact = getSellDeedImpact(snap, studio);
    expect(breakImpact.breaksSetBonus).toBe(true);
    expect(breakImpact.lostSetBonusPerRound).toBe(4_000);

    const threeSnap = makeSnap({
      players: [
        {
          id: "p1",
          name: "Alex",
          cashTier: "MID",
          deeds: [studio, townhome, hotel],
          frozenDeedIds: [],
          indexShares: 0,
          activeLoans: [],
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
          secretGoalId: null,
        },
      ],
    });
    expect(getSellDeedImpact(threeSnap, studio).breaksSetBonus).toBe(false);
  });

  it("detects cash tier boundary crossings at $20k and $60k", () => {
    expect(getTierShiftHint(60_000, 59_000)).toBe("High → Mid");
    expect(getTierShiftHint(20_000, 19_000)).toBe("Mid → Low");
    expect(getTierShiftHint(40_000, 55_000)).toBeNull();
  });

  it("computes personal event deltas and loan overlap warnings", () => {
    const snap = makeSnap({
      myCash: 2_000,
      publicEventCard: {
        cardKind: "EVENT",
        instanceId: "evt-tax-audit-1",
        eventId: "evt-tax-audit",
        headline: "Property Tax Bill",
        categoryLabel: "Table Pressure",
        description: "",
        interactive: false,
      },
    });
    const tax = getEventPersonalPreview(snap, "DOWNTOWN");
    expect(tax?.delta).toBe(-6_000);
    expect(tax?.sharesSold).toBe(1);
    expect(tax?.cashAfter).toBe(6_000);

    const grant = getDistrictGrantPreview(makeSnap(), "DOWNTOWN");
    expect(grant.myGain).toBe(8_000);
    expect(grant.rivalTotalGain).toBe(4_000);

    const overlapSnap = makeSnap({
      round: 4,
      players: [
        {
          id: "p1",
          name: "Alex",
          cashTier: "MID",
          deeds: [],
          frozenDeedIds: [],
          indexShares: 0,
          activeLoans: [
            {
              id: "l2",
              borrowerId: "p1",
              lenderId: "p2",
              principal: 15_000,
              totalDue: 18_000,
              createdRound: 4,
              dueRound: 7,
              status: "ACTIVE",
              repaidAmount: 0,
            },
          ],
          loansCollectedCount: 0,
          auctionsWonCount: 0,
          defaultPenalties: 0,
          connected: true,
          ready: false,
          secretGoalId: null,
        },
      ],
    });
    expect(getLoanOverlapDue(overlapSnap)).toEqual({
      dueRound: 7,
      existingDue: 18_000,
    });
  });

  it("tailors goal progress to the active goal and never falsely claims Cash King won", () => {
    expect(getGoalProgress(makeSnap())?.status).toBe("met"); // Downtown 2 > 1
    const cashKing = getGoalProgress(
      makeSnap({
        mySecretGoal: {
          id: "cash-king",
          title: "Cash King",
          description: "Highest cash and $0 debt",
          bonusAmount: 40_000,
        },
      }),
    );
    expect(cashKing?.status).toBe("hidden");
    expect(cashKing?.statusLabel).toBe("Rival cash hidden");
  });
});
