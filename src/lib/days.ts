/** Whole days from today to `date`, counted on the Brazilian calendar. */
export function daysUntil(date: Date, now = new Date()) {
  const day = (d: Date) => {
    const [y, m, dd] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).split("-").map(Number);
    return Date.UTC(y, m - 1, dd);
  };
  return Math.round((day(date) - day(now)) / 86_400_000);
}
