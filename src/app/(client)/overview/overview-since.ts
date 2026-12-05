// Where the Overview's New section starts (FR-38a): the previous login or 30 days ago, whichever is
// earlier, so the window is never shorter than 30 days. With no earlier login, 30 days ago.
const NEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function overviewSince(previousLogin: Date | null, now: Date): { since: Date; sinceLogin: boolean } {
  const thirtyDaysAgo = new Date(now.getTime() - NEW_WINDOW_MS);
  if (previousLogin && previousLogin < thirtyDaysAgo) return { since: previousLogin, sinceLogin: true };
  return { since: thirtyDaysAgo, sinceLogin: false };
}
