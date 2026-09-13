import { describe, expect, it } from "vitest";
import { leagueTable } from "../league";
import type { Club, Fixture } from "../types";

const clubs: Club[] = [
  {
    id: "a",
    name: "Alpha",
    shortName: "ALP",
    color: "#000",
    balance: 0,
    reputation: 50,
    stadiumCapacity: 10000,
    ticketPrice: 10,
    formation: "4-3-3",
  },
  {
    id: "b",
    name: "Beta",
    shortName: "BET",
    color: "#111",
    balance: 0,
    reputation: 50,
    stadiumCapacity: 10000,
    ticketPrice: 10,
    formation: "4-3-3",
  },
];

describe("leagueTable", () => {
  it("awards 3 points for a win and sorts by pts then gd", () => {
    const fixtures: Fixture[] = [
      {
        id: "1",
        season: 1,
        matchday: 1,
        homeClubId: "a",
        awayClubId: "b",
        played: true,
        homeGoals: 2,
        awayGoals: 0,
        playedOnDay: 7,
      },
      {
        id: "2",
        season: 1,
        matchday: 2,
        homeClubId: "b",
        awayClubId: "a",
        played: true,
        homeGoals: 1,
        awayGoals: 1,
        playedOnDay: 14,
      },
    ];
    const table = leagueTable(clubs, fixtures);
    expect(table[0].clubId).toBe("a");
    expect(table[0].pts).toBe(4);
    expect(table[0].gd).toBe(2);
    expect(table[1].pts).toBe(1);
  });
});
