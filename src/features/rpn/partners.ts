import type {
  AdminPartnerListItem,
  AdminPartnerListingItem,
  AdminReviewHistoryItem,
} from "./contract";
import {
  LISTING_STATES,
  LISTING_STATUS,
  labelOf,
  PARTNER_STATES,
} from "./labels";
import type { PartnersView } from "./query";

/**
 * Pure parts of the partners directory and partner detail (plan §1.3, §1.4), kept out of the routes so they
 * are unit-tested.
 */

/** "3 live · 2 public · 1 in review · 5 total"; zero buckets are left out, the total always shows. */
export function listingCountsSummary(
  counts: AdminPartnerListItem["listingCounts"],
): string {
  if (counts.total === 0) return "No listings";
  const parts = [
    counts.live ? `${counts.live} live` : "",
    counts.public ? `${counts.public} public` : "",
    counts.inReview ? `${counts.inReview} in review` : "",
    `${counts.total} total`,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The directory's empty message for a view: names the search term when there is one. */
export function partnersEmptyText(view: PartnersView): string {
  if (view.q) return `No companies match “${view.q}”.`;
  if (view.state)
    return `No companies are ${labelOf(PARTNER_STATES, view.state).toLowerCase()}.`;
  if (view.cursor) return "No more companies.";
  return "No companies have signed up yet.";
}

/** A request staff still has to decide (`pending` or `under_review`). */
export const isOpenRequest = (status: string): boolean =>
  status === "pending" || status === "under_review";

/** The open partner request, if any (history is newest first, so the first open one). */
export const openRequestOf = (
  history: AdminReviewHistoryItem[],
): AdminReviewHistoryItem | null =>
  history.find((r) => isOpenRequest(r.status)) ?? null;

type Tone = "success" | "warning" | "danger" | "muted" | "info";

/**
 * A listing's state on partner detail: the lifecycle for properties (it says Escapia/live), the raw status
 * otherwise. Tone: live/approved success, rejected danger, draft/archived muted, waiting warning.
 */
export function listingStateBadge(
  listing: Pick<AdminPartnerListingItem, "status" | "lifecycle">,
): { label: string; tone: Tone } {
  const key = listing.lifecycle ?? listing.status;
  const label = listing.lifecycle
    ? labelOf(LISTING_STATES, listing.lifecycle)
    : labelOf(LISTING_STATUS, listing.status);
  const tone: Tone =
    key === "approved" || key.startsWith("live_")
      ? "success"
      : key === "rejected"
        ? "danger"
        : key === "draft" || key === "archived"
          ? "muted"
          : "warning";
  return { label, tone };
}

/**
 * A partner-typed website as a safe external href: `http(s)://` kept, a bare host gets `https://`, anything
 * else (`javascript:`, `mailto:`, spaces) is not linked (null).
 */
export function externalHref(
  website: string | null | undefined,
): string | null {
  const raw = website?.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
    ? raw
    : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // No credentials in a partner link (`https://mailto:a@b.mx` would read as user "mailto").
    if (url.username || url.password || !url.hostname.includes("."))
      return null;
    return url.href;
  } catch {
    return null;
  }
}
