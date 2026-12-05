// System timestamps are stored in UTC and shown in Europe/Oslo (Conventions: Time).
const osloDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", day: "numeric", month: "long", year: "numeric" });
const osloTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

// "25 November 2026, 14:05" in Oslo time, the same shape as the date taken on the Details panel.
export function formatOsloDateTime(value: Date): string {
  return `${osloDate.format(value)}, ${osloTime.format(value)}`;
}

const osloShortDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", day: "numeric", month: "short", year: "numeric" });

// "16 Nov 2026" in Oslo time, e.g. the Overview's "Your last login was …".
export function formatOsloShortDate(value: Date): string {
  return osloShortDate.format(value);
}
