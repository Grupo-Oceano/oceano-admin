import type { AdminInquiryListItem, InquiryStatus } from "./contract";
import type { InquiriesView } from "./query";

/**
 * Pure parts of the inquiries list and detail (plan §1.7), kept out of the routes so they are unit-tested.
 * Read-only: staff never change an inquiry's status (that is the partner's inbox).
 */

type Tone = "success" | "warning" | "danger" | "muted" | "info";

/** Pending waits on the partner; viewed is in progress; responded is done; closed is archived. */
export const inquiryStatusTone = (status: InquiryStatus | string): Tone =>
  status === "pending"
    ? "warning"
    : status === "viewed"
      ? "info"
      : status === "responded"
        ? "success"
        : "muted";

/** Filters other than paging (status pill, company/listing chips, search). */
export const inquiriesFiltered = (view: InquiriesView): boolean =>
  Boolean(view.status || view.partner || view.listing || view.q);

/** The list's empty message for a view: names the search term when there is one. */
export function inquiriesEmptyText(view: InquiriesView): string {
  if (view.q) return `No inquiries match “${view.q}”.`;
  if (inquiriesFiltered(view)) return "No inquiries match these filters.";
  if (view.cursor) return "No more inquiries.";
  return "No inquiries yet.";
}

/**
 * The unfiltered first page is empty: nothing has come in at all, which today usually means the public
 * inquiry form isn't live yet (plan §1.7).
 */
export const noInquiriesAtAll = (
  view: InquiriesView,
  items: AdminInquiryListItem[],
): boolean => items.length === 0 && !inquiriesFiltered(view) && !view.cursor;

/** Chip names from the first row (every row shares them when the filter is on); a generic word otherwise. */
export const inquiryChipNames = (
  items: AdminInquiryListItem[],
): { partner: string; listing: string } => ({
  partner: items[0]?.partner.companyName ?? "selected company",
  listing: items[0]?.listing.name ?? "selected listing",
});

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A `YYYY-MM-DD` calendar date as "Jan 10, 2027". It is a date, not an instant: formatted in UTC so no time
 * zone moves it a day. Anything else is returned as is.
 */
export function formatDay(day: string): string {
  const m = DAY.exec(day);
  if (!m) return day;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Jan 10, 2027 → Jan 14, 2027 (4 nights)", "From Jan 10, 2027", "Until …", or null without dates. */
export function inquiryStayLabel(
  checkin: string | null,
  checkout: string | null,
): string | null {
  if (checkin && checkout) {
    const nights = nightsBetween(checkin, checkout);
    const suffix =
      nights !== null && nights > 0
        ? ` (${nights} night${nights === 1 ? "" : "s"})`
        : "";
    return `${formatDay(checkin)} → ${formatDay(checkout)}${suffix}`;
  }
  if (checkin) return `From ${formatDay(checkin)}`;
  if (checkout) return `Until ${formatDay(checkout)}`;
  return null;
}

/** Whole nights between two `YYYY-MM-DD` dates, or null when either doesn't parse. */
export function nightsBetween(
  checkin: string,
  checkout: string,
): number | null {
  const a = DAY.exec(checkin);
  const b = DAY.exec(checkout);
  if (!a || !b) return null;
  const from = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const to = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((to - from) / 86_400_000);
}

/** "4 guests", "1 guest", or null. */
export const partySizeLabel = (size: number | null): string | null =>
  size === null ? null : `${size} guest${size === 1 ? "" : "s"}`;
