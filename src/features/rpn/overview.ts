import {
  ADMIN_PARTNER_STATES,
  LISTING_TYPES,
  type AdminOverview,
} from "./contract";
import { LISTING_TYPE_LABEL, PARTNER_STATES } from "./labels";
import {
  escapiaQueueHref,
  inquiriesHref,
  listingsHref,
  partnersHref,
  reviewQueueHref,
} from "./query";

/** One number on the overview, and the list whose rows it counts (null when no list can match it). */
export type OverviewStat = {
  id: string;
  label: string;
  count: number;
  href: string | null;
};

export type OverviewGroup = {
  id: string;
  title: string;
  icon: string;
  stats: OverviewStat[];
  note?: string;
};

export type OverviewCards = {
  /** The four headline numbers. */
  headline: (OverviewStat & { icon: string })[];
  /** Breakdowns, one card each. */
  groups: OverviewGroup[];
  /** Live listings that aren't public (no subscription row yet), plan D10; null when there are none. */
  gap: { count: number; href: string } | null;
};

const DAY_MS = 86_400_000;

/** "Oldest waiting 3 days", measured at the overview's own `generatedAt` (pure). */
export function oldestWaiting(
  oldestOpenAt: string | null,
  generatedAt: string,
): string | undefined {
  if (!oldestOpenAt) return undefined;
  const ms = Date.parse(generatedAt) - Date.parse(oldestOpenAt);
  if (Number.isNaN(ms)) return undefined;
  const days = Math.floor(ms / DAY_MS);
  if (days < 1) return "Oldest waiting less than a day";
  return `Oldest waiting ${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * The overview's numbers, each paired with the filtered list that shows exactly the rows it counts
 * (plan §1.1, D10): Live → `visibility=live`, Public → `visibility=public`, the gap → `visibility=hidden`,
 * Escapia link failures → `escapia=link_failed`. "Last 30 days" has no matching list filter, so no link.
 */
export function overviewCards(o: AdminOverview): OverviewCards {
  const partnersTotal = ADMIN_PARTNER_STATES.reduce(
    (sum, state) => sum + (o.partners[state] ?? 0),
    0,
  );
  const hidden = o.listings.live - o.listings.publicNow;

  return {
    headline: [
      {
        id: "open-reviews",
        icon: "rule",
        label: "Open reviews",
        count: o.reviews.open,
        href: reviewQueueHref({}),
      },
      {
        id: "escapia-pending",
        icon: "key",
        label: "Escapia keying",
        count: o.escapia.pending,
        href: escapiaQueueHref({}),
      },
      {
        id: "live-listings",
        icon: "storefront",
        label: "Live listings",
        count: o.listings.live,
        href: listingsHref({ visibility: "live" }),
      },
      {
        id: "pending-inquiries",
        icon: "mail",
        label: "Pending inquiries",
        count: o.inquiries.pending,
        href: inquiriesHref({ status: "pending" }),
      },
    ],
    groups: [
      {
        id: "reviews",
        title: "Open reviews",
        icon: "rule",
        note: oldestWaiting(o.reviews.oldestOpenAt, o.generatedAt),
        stats: [
          {
            id: "reviews-partners",
            label: "Companies",
            count: o.reviews.openPartners,
            href: reviewQueueHref({ subject: "partner" }),
          },
          {
            id: "reviews-listings",
            label: "Listings",
            count: o.reviews.openListings,
            href: reviewQueueHref({ subject: "listing" }),
          },
        ],
      },
      {
        id: "escapia",
        title: "Escapia keying",
        icon: "key",
        stats: [
          {
            id: "escapia-waiting",
            label: "Waiting to be keyed",
            count: o.escapia.pending,
            href: escapiaQueueHref({}),
          },
          {
            id: "escapia-unclaimed",
            label: "Unclaimed",
            count: o.escapia.unclaimed,
            href: escapiaQueueHref({ assignee: "unassigned" }),
          },
          {
            id: "escapia-link-failed",
            label: "Unit id not found in Escapia",
            count: o.escapia.linkFailed,
            href: listingsHref({ escapia: "link_failed" }),
          },
        ],
      },
      {
        id: "listings",
        title: "Live listings",
        icon: "storefront",
        stats: [
          ...LISTING_TYPES.map((type) => ({
            id: `live-${type}`,
            label: LISTING_TYPE_LABEL[type],
            count: o.listings.liveByType[type] ?? 0,
            href: listingsHref({ type, visibility: "live" }),
          })),
          {
            id: "public-now",
            label: "Public now",
            count: o.listings.publicNow,
            href: listingsHref({ visibility: "public" }),
          },
        ],
      },
      {
        id: "partners",
        title: "Partner companies",
        icon: "apartment",
        stats: [
          ...ADMIN_PARTNER_STATES.map((state) => ({
            id: `partners-${state}`,
            label: PARTNER_STATES[state],
            count: o.partners[state] ?? 0,
            href: partnersHref({ state }),
          })),
          {
            id: "partners-all",
            label: "All companies",
            count: partnersTotal,
            href: partnersHref({}),
          },
        ],
      },
      {
        id: "inquiries",
        title: "Inquiries",
        icon: "mail",
        stats: [
          {
            id: "inquiries-pending",
            label: "Pending",
            count: o.inquiries.pending,
            href: inquiriesHref({ status: "pending" }),
          },
          {
            id: "inquiries-30-days",
            label: "Received in the last 30 days",
            count: o.inquiries.last30Days,
            href: null,
          },
        ],
      },
    ],
    gap:
      hidden > 0
        ? { count: hidden, href: listingsHref({ visibility: "hidden" }) }
        : null,
  };
}
