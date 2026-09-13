import { describe, expect, it } from "vitest";
import { advanceDay } from "../calendar";
import { createNewGame } from "../seed";
import { DAILY_MERCH_MULTIPLIER, merchBoard, merchSeasonTotal } from "../merch";
import { settleMerch } from "../clubOps";

describe("shirt shop", () => {
  it("credits named replica sales to the user club", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Shop",
      saveId: "merch-1",
    });
    const next = settleMerch(state, { multiplier: DAILY_MERCH_MULTIPLIER, note: "Club shop" });
    const board = merchBoard(next);
    const total = merchSeasonTotal(next);
    expect(total.units).toBeGreaterThan(0);
    expect(total.income).toBeGreaterThan(0);
    expect(board[0]!.name.length).toBeGreaterThan(2);
    expect(board[0]!.shirtNumber).toBeGreaterThan(0);
    expect(board[0]!.units).toBeGreaterThan(0);
    const club = next.clubs.find((c) => c.id === next.userClubId)!;
    const before = state.clubs.find((c) => c.id === state.userClubId)!;
    expect(club.balance).toBe(before.balance + total.income);
    expect(next.ledger?.some((e) => e.kind === "merch" && e.amount === total.income)).toBe(true);
    const starter = board.find((r) => r.starter);
    const bench = board.find((r) => !r.starter);
    if (starter && bench) expect(starter.units).toBeGreaterThanOrEqual(bench.units);
  });

  it("posts shop takings on every advanced day, not only home matches", () => {
    const state = createNewGame({
      userClubId: "kampung-baru",
      managerName: "DailyShop",
      saveId: "merch-daily",
    });
    const day = advanceDay({
      ...state,
      fixtures: state.fixtures.map((f) =>
        f.matchday === 1 ? { ...f, played: true, homeGoals: 0, awayGoals: 0, playedOnDay: 1 } : f,
      ),
    });
    expect(day.ok).toBe(true);
    if (day.ok) {
      expect(day.state.ledger?.some((e) => e.kind === "merch")).toBe(true);
      expect(merchSeasonTotal(day.state).units).toBeGreaterThan(0);
    }
  });
});
