// Sidebar areas and their pages; the top bar shows the active area's pages as tabs.
export type NavPage = { path: string; label: string };
export type NavGroup = { id: string; label: string; icon: string; pages: NavPage[] };

export const NAV: NavGroup[] = [
  {
    id: "office",
    label: "rail.sec.office",
    icon: "M12 4 3 12h3v8h5v-5h2v5h5v-8h3z",
    pages: [{ path: "/office", label: "rail.home" }],
  },
  {
    id: "pitch",
    label: "rail.sec.pitch",
    icon: "M3 5h18v14H3Zm2 2v10h6v-3.2a1.8 1.8 0 0 1 0-3.6V7Zm8 0v3.2a1.8 1.8 0 0 1 0 3.6V17h6V7Z",
    pages: [{ path: "/squad", label: "rail.squad" }, { path: "/tactics", label: "rail.tactics" }, { path: "/match", label: "rail.match" }, { path: "/history", label: "rail.hist" }],
  },
  {
    id: "comp",
    label: "rail.sec.comp",
    icon: "M5 3h14l1 5-8 13L4 8l1-5Zm7 3.5L8.2 8h7.6L12 6.5ZM6.5 10l5.5 9.2L17.5 10H6.5Z",
    pages: [{ path: "/league", label: "rail.league" }, { path: "/cups", label: "rail.cups" }],
  },
  {
    id: "market",
    label: "rail.sec.market",
    icon: "M7 7h10v2H7zm-2 4h14v2H5zm2 4h10v2H7z",
    pages: [{ path: "/transfers", label: "rail.xfer" }, { path: "/staff", label: "rail.staff" }],
  },
  {
    id: "club",
    label: "rail.sec.club",
    icon: "M3 18V8l9-4 9 4v10h-5v-5H8v5Z",
    pages: [{ path: "/stadium", label: "rail.ground" }, { path: "/finances", label: "rail.cash" }, { path: "/sponsorship", label: "rail.sponsor" }, { path: "/marketing", label: "rail.promo" }, { path: "/nutrition", label: "rail.diet" }],
  },
];

export function groupFor(path: string): NavGroup | undefined {
  return NAV.find((group) => group.pages.some((page) => path.startsWith(page.path)));
}
