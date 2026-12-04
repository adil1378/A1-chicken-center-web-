/**
 * Business-timezone calendar date formatting utilities.
 * Always evaluates dates in the shop's configured business timezone (Asia/Kolkata)
 * via Intl.DateTimeFormat, independent of the administrator's browser or OS timezone.
 */
export const SHOP_TIMEZONE = "Asia/Kolkata";

const shopDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SHOP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatLocalCalendarDate(date: Date): string {
  const parts = shopDateFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Failed to format calendar date in Asia/Kolkata timezone.");
  }

  return `${year}-${month}-${day}`;
}

export function getLocalMonthToDateRange(referenceDate: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const endDate = formatLocalCalendarDate(referenceDate);
  const startDate = `${endDate.slice(0, 7)}-01`;
  return {
    startDate,
    endDate,
  };
}
