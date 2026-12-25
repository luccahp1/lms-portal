import type { FileApproval, InvoiceStatus, RequestStatus } from "@/db/schema";

export type Tone = "good" | "warn" | "info" | "neutral";

export const requestStatusLabel: Record<RequestStatus, { label: string; tone: Tone }> = {
  received: { label: "Received", tone: "info" },
  in_progress: { label: "In progress", tone: "info" },
  review: { label: "Ready for review", tone: "warn" },
  done: { label: "Done", tone: "good" },
};

export const invoiceStatusLabel: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Due", tone: "warn" },
  paid: { label: "Paid", tone: "good" },
};

export const fileApprovalLabel: Record<FileApproval, { label: string; tone: Tone } | null> = {
  none: null,
  pending: { label: "Needs approval", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  changes_requested: { label: "Changes requested", tone: "info" },
};

/** Where the agency and its clients are. The server runs in UTC, so timestamps must name this. */
export const TIME_ZONE = "America/Toronto";

export function formatDate(value: Date | string) {
  // Plain YYYY-MM-DD dates are calendar days; don't let the timezone shift them.
  if (typeof value === "string") {
    return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  return value.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: TIME_ZONE });
}

/** "Jan 14": for dates close to today, where the year is noise. */
export function formatDay(value: Date | string) {
  return formatDate(value).replace(/,? \d{4}$/, "");
}

/** "12 min ago", "3 hours ago", else the day. */
export function formatAgo(value: Date, now = Date.now()) {
  const minutes = Math.round((now - value.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} hour${hours === 1 ? "" : "s"} ago` : formatDay(value);
}

export function formatDateTime(value: Date) {
  return value.toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE });
}

export function formatMonth(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-CA", { month: "long", year: "numeric" });
}

/** Today's date (YYYY-MM-DD) where the agency and its clients are. */
export function today(timeZone = TIME_ZONE) {
  return new Date().toLocaleDateString("en-CA", { timeZone });
}

export function formatMonthKey(month: string) {
  return formatMonth(`${month}-01`);
}

export function formatMoney(cents: number) {
  return (cents / 100).toLocaleString("en-CA", { style: "currency", currency: "CAD" });
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Multi-line textarea input → list items. */
export function lines(text: string) {
  return text
    .split("\n")
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
}
