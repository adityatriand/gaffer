import { createRouter, createWebHistory } from "vue-router";
import { useSaveStore } from "../store/saveStore";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "home", component: () => import("../features/home/HomePage.vue") },
    { path: "/new", redirect: "/" },
    { path: "/settings", redirect: "/" },
    { path: "/office", name: "office", component: () => import("../features/office/OfficePage.vue") },
    { path: "/club", redirect: "/office" },
    { path: "/squad", name: "squad", component: () => import("../features/squad/SquadPage.vue") },
    { path: "/tactics", name: "tactics", component: () => import("../features/tactics/TacticsPage.vue") },
    { path: "/match", name: "match", component: () => import("../features/match/MatchPage.vue") },
    { path: "/history", name: "history", component: () => import("../features/history/HistoryPage.vue") },
    { path: "/league", name: "league", component: () => import("../features/league/LeaguePage.vue") },
    { path: "/cups", name: "cups", component: () => import("../features/cups/CupsPage.vue") },
    { path: "/transfers", name: "transfers", component: () => import("../features/transfers/TransferPage.vue") },
    { path: "/stadium", name: "stadium", component: () => import("../features/stadium/StadiumPage.vue") },
    { path: "/finances", name: "finances", component: () => import("../features/finances/FinancesPage.vue") },
    { path: "/sponsorship", name: "sponsorship", component: () => import("../features/sponsorship/SponsorshipPage.vue") },
    { path: "/marketing", name: "marketing", component: () => import("../features/marketing/MarketingPage.vue") },
    { path: "/nutrition", name: "nutrition", component: () => import("../features/nutrition/NutritionPage.vue") },
    { path: "/staff", name: "staff", component: () => import("../features/staff/StaffPage.vue") },
  ],
});

const NEEDS_SAVE = new Set([
  "office",
  "squad",
  "tactics",
  "match",
  "history",
  "league",
  "cups",
  "transfers",
  "stadium",
  "finances",
  "sponsorship",
  "marketing",
  "nutrition",
  "staff",
]);

router.beforeEach((to) => {
  const save = useSaveStore();
  if (save.liveMatch && to.name !== "match") {
    return { name: "match" };
  }
  if (to.name && NEEDS_SAVE.has(String(to.name)) && !save.state) {
    return { name: "home" };
  }
  return true;
});
