import { incomingOffers, pendingProposals } from "./worldSim";
import { fixtureScheduledDay } from "./fixtures";
import { userFixtureOnDay } from "./matchSim";
import { liveIncomingDeals, liveOutgoingDeals } from "./transfers";
import type { Fixture, GameState, NewsItem } from "./types";

export type BriefingDesk = "transfer" | "sponsor" | "promo" | "ground" | "diet" | "match" | "squad" | "cash" | "club";

export type BriefingLine = {
  desk: BriefingDesk;
  title: string;
  body: string;
  route: string;
};

export type DayBriefing = {
  day: number;
  happened: BriefingLine[];
  todos: BriefingLine[];
  news: BriefingLine[];
};

const DESK_ROUTE: Record<BriefingDesk, string> = {
  transfer: "/transfers",
  sponsor: "/sponsorship",
  promo: "/marketing",
  ground: "/stadium",
  diet: "/nutrition",
  match: "/match",
  squad: "/squad",
  cash: "/finances",
  club: "/office",
};

export function classifyNews(item: NewsItem): BriefingDesk {
  const t = `${item.title} ${item.body}`;
  if (/bid in|free agent|market|sold|signs|loan|transfer/i.test(t)) return "transfer";
  if (/sponsor|shirt|brand|nusa|pearl bank|telco/i.test(t)) return "sponsor";
  if (/agency|campaign|promo|billboard|radio|tv/i.test(t)) return "promo";
  if (/stadium|stand|training ground|seats/i.test(t)) return "ground";
  if (/kitchen|diet|medical|menu/i.test(t)) return "diet";
  if (/wage|books closed|ledger|balance/i.test(t)) return "cash";
  if (/injury|injured/i.test(t)) return "squad";
  return "club";
}

function nextUserFixture(state: GameState): Fixture | undefined {
  return state.fixtures
    .filter(
      (f) =>
        !f.played &&
        f.homeClubId !== f.awayClubId &&
        (f.homeClubId === state.userClubId || f.awayClubId === state.userClubId),
    )
    .sort((a, b) => fixtureScheduledDay(a) - fixtureScheduledDay(b))[0];
}

function isMatchDay(state: GameState): boolean {
  const fx = userFixtureOnDay(state, state.day);
  return Boolean(fx && !fx.played);
}

function oppName(state: GameState, fixture: Fixture): string {
  const oppId = fixture.homeClubId === state.userClubId ? fixture.awayClubId : fixture.homeClubId;
  return state.clubs.find((c) => c.id === oppId)?.name ?? "Unknown";
}

function lineFromNews(item: NewsItem): BriefingLine {
  const desk = classifyNews(item);
  return { desk, title: item.title, body: item.body, route: DESK_ROUTE[desk] };
}

function freshNews(prev: GameState, next: GameState): NewsItem[] {
  const old = new Set(prev.news.map((n) => n.id));
  return next.news.filter((n) => !old.has(n.id));
}

export function buildDayBriefing(prev: GameState, next: GameState): DayBriefing {
  const fresh = freshNews(prev, next);
  const happened: BriefingLine[] = [];
  const news: BriefingLine[] = [];
  for (const item of fresh) {
    if (/around the league/i.test(item.title)) news.push(lineFromNews(item));
    else happened.push(lineFromNews(item));
  }

  const todos: BriefingLine[] = [];
  if (isMatchDay(next)) {
    const fx = nextUserFixture(next);
    todos.push({
      desk: "match",
      title: "Matchday — kick off",
      body: fx ? `vs ${oppName(next, fx)}.` : "Your fixture is waiting.",
      route: "/match",
    });
  } else {
    const fx = nextUserFixture(next);
    if (fx) {
      const days = Math.max(0, fixtureScheduledDay(fx) - next.day);
      if (days <= 2) {
        todos.push({
          desk: "match",
          title: days === 0 ? "Matchday" : `Match in ${days} day${days === 1 ? "" : "s"}`,
          body: `Next: ${oppName(next, fx)}. Check XI and tactics.`,
          route: "/tactics",
        });
      }
    }
  }

  for (const p of incomingOffers(next, "sponsor")) {
    todos.push({
      desk: "sponsor",
      title: p.title,
      body: p.status === "counter" ? `They countered. ${p.note}` : `Accept, reject, or re-cut. ${p.note}`,
      route: "/sponsorship",
    });
  }
  for (const p of incomingOffers(next, "marketing")) {
    todos.push({
      desk: "promo",
      title: p.title,
      body: p.status === "counter" ? `Agency countered. ${p.note}` : `Accept, reject, or squeeze the fee. ${p.note}`,
      route: "/marketing",
    });
  }
  for (const p of pendingProposals(next).filter((x) => !x.incoming && x.status === "counter")) {
    const desk: BriefingDesk =
      p.kind === "stadium" || p.kind === "training" ? "ground" : p.kind === "nutrition" ? "diet" : "club";
    todos.push({
      desk,
      title: `Counter: ${p.title}`,
      body: p.note,
      route: DESK_ROUTE[desk],
    });
  }
  for (const d of liveIncomingDeals(next)) {
    todos.push({
      desk: "transfer",
      title: d.note,
      body: "A club wants one of yours. Accept, counter, or reject.",
      route: "/transfers",
    });
  }
  for (const d of liveOutgoingDeals(next).filter((x) => x.status === "counter")) {
    todos.push({
      desk: "transfer",
      title: d.note,
      body: "They sent a counter on your bid.",
      route: "/transfers",
    });
  }

  const injured = next.players.filter((p) => p.clubId === next.userClubId && p.injuredDays > 0 && p.isStarter);
  if (injured.length) {
    todos.push({
      desk: "squad",
      title: `${injured.length} starter${injured.length === 1 ? "" : "s"} injured`,
      body: injured.map((p) => `${p.name} (${p.injuredDays}d)`).join(", "),
      route: "/tactics",
    });
  }

  const waitingBoard = pendingProposals(next).filter((p) => !p.incoming && p.status === "pending");
  for (const p of waitingBoard) {
    happened.push({
      desk: p.kind === "nutrition" ? "diet" : p.kind === "marketing" ? "promo" : p.kind === "sponsor" ? "sponsor" : "ground",
      title: `Waiting: ${p.title}`,
      body: `Reply due day ${p.resolveOnDay}. ${p.note}`,
      route: p.kind === "nutrition" ? "/nutrition" : p.kind === "stadium" || p.kind === "training" ? "/stadium" : "/office",
    });
  }

  if (!happened.length && !news.length) {
    happened.push({
      desk: "club",
      title: "Training day",
      body: "Squad trained. No fresh headlines — check the inbox below.",
      route: "/office",
    });
  }

  return {
    day: next.day,
    happened: happened.slice(0, 10),
    todos: todos.slice(0, 10),
    news: news.slice(0, 6),
  };
}
