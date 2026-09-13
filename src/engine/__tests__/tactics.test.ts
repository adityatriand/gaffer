import { describe, expect, it } from "vitest";
import { createNewGame } from "../seed";
import {
  FORMATIONS,
  applyFormation,
  defaultTactics,
  formationModifier,
  formationSlots,
  preferredTaker,
  counterShapePlan,
} from "../tactics";

describe("tactics shapes", () => {
  it("every formation has eleven stations", () => {
    for (const shape of FORMATIONS) {
      expect(formationSlots(shape)).toHaveLength(11);
    }
  });

  it("attacking mentality outguns park-the-bus", () => {
    const atk = formationModifier("4-3-3", { ...defaultTactics(), mentality: "attacking" });
    const bus = formationModifier("4-3-3", { ...defaultTactics(), mentality: "park-the-bus" });
    expect(atk.attack).toBeGreaterThan(bus.attack);
    expect(bus.defence).toBeGreaterThan(atk.defence);
  });

  it("applyFormation still marks eleven starters", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Board",
      saveId: "tactics-1",
    });
    const next = applyFormation(state.players, state.userClubId, "3-5-2");
    expect(next.filter((p) => p.clubId === state.userClubId && p.isStarter)).toHaveLength(11);
  });

  it("preferredTaker uses the named starter when present", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "Board",
      saveId: "tactics-2",
    });
    const xi = state.players.filter((p) => p.clubId === state.userClubId && p.isStarter);
    const named = xi[2];
    expect(preferredTaker(xi, named.id, xi).id).toBe(named.id);
    expect(preferredTaker(xi, "missing", [xi[0]]).id).toBe(xi[0].id);
  });

  it("chases when two goals down late and sits in against an all-out 3-4-3", () => {
    const state = createNewGame({
      userClubId: "merdeka-united",
      managerName: "React",
      saveId: "tactics-react",
    });
    const squad = state.players.filter((p) => p.clubId === state.userClubId);
    const chase = counterShapePlan({
      squad,
      isHome: true,
      minute: 78,
      goalsFor: 0,
      goalsAgainst: 2,
      oppFormation: "4-4-2",
      oppMentality: "balanced",
    });
    expect(chase.why).toBe("chase");
    expect(["attacking", "all-out"]).toContain(chase.mentality);

    const wall = counterShapePlan({
      squad,
      isHome: true,
      minute: 30,
      goalsFor: 0,
      goalsAgainst: 0,
      oppFormation: "3-4-3",
      oppMentality: "all-out",
    });
    expect(wall.why).toBe("vs-attack");
    expect(["5-4-1", "4-1-4-1"]).toContain(wall.formation);
  });
});
