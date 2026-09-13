let moneyLocale = "en-US";

export function setMoneyLocale(locale: "en" | "id"): void {
  moneyLocale = locale === "id" ? "id-ID" : "en-US";
}

export function money(n: number): string {
  return new Intl.NumberFormat(moneyLocale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}
