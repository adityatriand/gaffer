import { describe, expect, it } from "vitest";
import { dayForMatchday, matchdayCount, matchdayForDay, roundRobinFixtures } from "../fixtures";

describe("roundRobinFixtures", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];

  it("creates home and away matchdays for 8 clubs", () => {
    const fixtures = roundRobinFixtures(ids);
    expect(matchdayCount(8)).toBe(14);
    expect(fixtures).toHaveLength((8 * 14) / 2);
    expect(new Set(fixtures.map((f) => f.matchday)).size).toBe(14);
  });

  it("supports a 25-club league with byes", () => {
    const many = Array.from({ length: 25 }, (_, i) => `c${i}`);
    const fixtures = roundRobinFixtures(many, 2);
    expect(matchdayCount(25)).toBe(50);
    expect(fixtures).toHaveLength(25 * 24);
    expect(new Set(fixtures.map((f) => f.matchday)).size).toBe(50);
    const md1 = fixtures.filter((f) => f.matchday === 1);
    expect(md1).toHaveLength(12);
    const playing = new Set(md1.flatMap((f) => [f.homeClubId, f.awayClubId]));
    expect(playing.size).toBe(24);
  });

  it("never repeats a pairing in the same direction", () => {
    const fixtures = roundRobinFixtures(ids);
    const keys = fixtures.map((f) => `${f.homeClubId}-${f.awayClubId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives each club one match per matchday", () => {
    const fixtures = roundRobinFixtures(ids);
    for (let md = 1; md <= 14; md += 1) {
      const clubs = fixtures
        .filter((f) => f.matchday === md)
        .flatMap((f) => [f.homeClubId, f.awayClubId]);
      expect(clubs).toHaveLength(8);
      expect(new Set(clubs).size).toBe(8);
    }
  });
});

describe("matchday calendar", () => {
  it("maps matchdays onto weekly days", () => {
    expect(dayForMatchday(1)).toBe(7);
    expect(matchdayForDay(7)).toBe(1);
    expect(matchdayForDay(8)).toBeNull();
  });
});
