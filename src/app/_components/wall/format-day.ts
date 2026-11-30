// "1 Jan 2025" for a calendar day (YYYY-MM-DD), whatever the server's time zone: the date-taken chips.
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}
