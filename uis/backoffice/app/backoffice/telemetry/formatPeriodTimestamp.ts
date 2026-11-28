const utcDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const utcTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

export function formatPeriodTimestamp(timestamp: string): string {
  const match = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(timestamp);
  if (!match) return timestamp;

  const instant = new Date(timestamp);
  if (Number.isNaN(instant.getTime())) return timestamp;

  // Keep the source fraction even when it exceeds Date's millisecond precision.
  return `${utcDate.format(instant)} · ${utcTime.format(instant)}${match[1] ?? ""} UTC`;
}
