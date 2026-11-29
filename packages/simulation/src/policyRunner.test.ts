import { execSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { OBJECTIVE_IDS, PROFILE_IDS } from "@interests/rules";
import { describe, expect, it } from "vitest";

import {
  chooseOfferedObjective,
  emptyObjectiveCounts,
} from "./objectiveSelection";
import { runActivePolicyBatch } from "./policyRunner";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("active policy runner", () => {
  it("balances offered objectives and forces a target when that seat was offered it", () => {
    const counts = emptyObjectiveCounts();
    expect(
      chooseOfferedObjective(["financier", "founder"], counts, "offered", 0),
    ).toBe("founder");
    counts.founder = 1;
    expect(
      chooseOfferedObjective(["financier", "founder"], counts, "offered", 0),
    ).toBe("financier");
    expect(
      chooseOfferedObjective(
        ["wealth-architect", "property-magnate"],
        counts,
        "target-objective",
        1,
      ),
    ).toBe("property-magnate");
    expect(
      chooseOfferedObjective(
        ["wealth-architect", "deal-maker"],
        counts,
        "target-objective",
        1,
        "deal-maker",
      ),
    ).toBe("deal-maker");
  });

  it("repeats an identical multi-game batch and finishes every match", () => {
    const config = {
      gameCount: 2,
      seedPrefix: "policy-det",
      objectiveMode: "offered" as const,
    };
    const first = runActivePolicyBatch(config);
    const second = runActivePolicyBatch(config);
    expect(second).toEqual(first);
    expect(first.scenario).toBe("active-policy-v1");
    expect(first.totals.gamesRequested).toBe(2);
    expect(first.totals.unfinished).toBe(0);
    expect(first.totals.ordinaryWins + first.totals.safetyDraws).toBe(2);
    expect(first.byObjective.founder.seatCount).toBeGreaterThan(0);
  }, 180_000);

  it("selects and plays all eight objectives without deadlock", () => {
    const report = runActivePolicyBatch({
      gameCount: 8,
      seedPrefix: "policy-cover",
      objectiveMode: "target-objective",
    });
    expect(report.totals.unfinished).toBe(0);
    expect(report.totals.ordinaryWins + report.totals.safetyDraws).toBe(8);
    let objectiveSeats = 0;
    for (const objectiveId of OBJECTIVE_IDS) {
      expect(report.byObjective[objectiveId].seatCount).toBeGreaterThan(0);
      objectiveSeats += report.byObjective[objectiveId].seatCount;
    }
    expect(objectiveSeats).toBe(32);
    let profileSeats = 0;
    for (const profileId of PROFILE_IDS) {
      profileSeats += report.byProfile[profileId].seatCount;
    }
    expect(profileSeats).toBe(32);
    const finaleActions = Object.values(
      report.gameplayTelemetry.finaleActionCounts,
    ).reduce((total, count) => total + count, 0);
    expect(finaleActions).toBe(report.totals.ordinaryWins);
    expect(
      report.gameplayTelemetry.recurringDraws.q1ToQ8.totalDraws,
    ).toBeGreaterThan(0);
  }, 300_000);

  it("executes the active-policy CLI", () => {
    const stdout = execSync(
      "pnpm --filter @interests/simulation exec tsx src/cli.ts --scenario active-policy-v1 --games 1 --seed-prefix policy-cli",
      {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: 180_000,
      },
    );
    const jsonStart = stdout.indexOf("{");
    expect(jsonStart).toBeGreaterThanOrEqual(0);
    const report = JSON.parse(stdout.slice(jsonStart)) as {
      scenario: string;
      totals: {
        gamesRequested: number;
        unfinished: number;
        ordinaryWins: number;
        safetyDraws: number;
      };
    };
    expect(report.scenario).toBe("active-policy-v1");
    expect(report.totals.gamesRequested).toBe(1);
    expect(report.totals.unfinished).toBe(0);
    expect(report.totals.ordinaryWins + report.totals.safetyDraws).toBe(1);
  }, 180_000);
});
