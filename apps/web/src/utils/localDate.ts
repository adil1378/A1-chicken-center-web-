/**
 * Local calendar date formatting utilities.
 * Formats YYYY-MM-DD strictly in local time rather than converting to UTC via toISOString(),
 * avoiding previous-month/previous-day shifts near midnight in positive-offset timezones (e.g. IST UTC+05:30).
 */
export function formatLocalCalendarDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getLocalMonthToDateRange(referenceDate: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const firstOfMonth = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    1
  );
  return {
    startDate: formatLocalCalendarDate(firstOfMonth),
    endDate: formatLocalCalendarDate(referenceDate),
  };
}
