import type {
  AdminArea,
  AdminListingDetail,
  AdminListingListItem,
  AdminSubscriptionCheck,
} from "./contract";
import { ESCAPIA_FILTER_LABEL, labelOf, VISIBILITY_LABEL } from "./labels";
import type { ListingsView } from "./query";
import { formatPriceFrom } from "./snapshot";

/**
 * Pure parts of the listings directory and listing detail (plan §1.5, §1.6), kept out of the routes so they
 * are unit-tested.
 */

type Tone = "success" | "warning" | "danger" | "muted" | "info";

/** Filters other than paging and sort: when any is set, the toolbar shows "Clear filters". */
export const listingsFiltered = (view: ListingsView): boolean =>
  Boolean(
    view.type ||
      view.status ||
      view.visibility ||
      view.strategy ||
      view.escapia ||
      view.area ||
      view.partner ||
      view.q,
  );

/** The directory's empty message for a view: names the search term when there is one. */
export function listingsEmptyText(view: ListingsView): string {
  if (view.q) return `No listings match “${view.q}”.`;
  if (listingsFiltered(view)) return "No listings match these filters.";
  if (view.cursor) return "No more listings.";
  return "No listings yet.";
}

/**
 * Intake drafts get a `draft-<uuid>` placeholder slug until they are named and approved: that is not a
 * public URL, so the table says so instead of printing it.
 */
export const isPlaceholderSlug = (slug: string): boolean =>
  slug.startsWith("draft-");

/**
 * The Escapia side of an Oceano-managed property, for the State column and the detail header. Null for
 * self-managed properties and other types (Escapia doesn't apply).
 */
export function escapiaBadge(
  property: AdminListingListItem["property"],
): { label: string; tone: Tone } | null {
  if (!property || property.strategy !== "oceano_managed") return null;
  if (property.escapiaStatus === "pending" && property.linkFailed)
    return {
      label: `Escapia: ${ESCAPIA_FILTER_LABEL.link_failed.toLowerCase()}`,
      tone: "danger",
    };
  if (property.escapiaStatus === "linked")
    return { label: "Escapia: linked", tone: "success" };
  if (property.escapiaStatus === "pending")
    return {
      label: `Escapia: ${ESCAPIA_FILTER_LABEL.pending.toLowerCase()}`,
      tone: "warning",
    };
  return { label: "Escapia: not applicable", tone: "muted" };
}

export type AreaOption = { value: string; label: string };

/**
 * The area filter's options: active areas first, then inactive ones marked "(inactive)" (the API already
 * orders them so), then "No area". A slug in the URL that isn't in the list (renamed, or the area list
 * failed to load) is kept as an option, so the select shows what the table is filtered by.
 */
export function areaOptions(areas: AdminArea[], current: string): AreaOption[] {
  const options: AreaOption[] = areas.map((a) => ({
    value: a.slug,
    label: a.isActive ? a.name : `${a.name} (inactive)`,
  }));
  options.push({ value: "none", label: "No area" });
  if (current && !options.some((o) => o.value === current))
    options.unshift({ value: current, label: current });
  return options;
}

/** "Casa Sol" for the `partner` chip: the company name from the first row, else a generic word. */
export const partnerChipName = (items: AdminListingListItem[]): string =>
  items[0]?.partner.companyName ?? "selected company";

// ---- Listing detail ----

export type CheckState = "pass" | "fail" | "na";
export type VisibilityCheck = {
  label: string;
  state: CheckState;
  detail?: string;
};

const SUBSCRIPTION_DETAIL: Record<AdminSubscriptionCheck, string> = {
  ok: "Active subscription row",
  missing: "No subscription row yet (billing setup creates it)",
  paused: "Subscription paused",
  cancelled: "Subscription cancelled",
  past_due_expired: "Payment past due and the grace period has ended",
};

const check = (ok: boolean): CheckState => (ok ? "pass" : "fail");

/**
 * "Why isn't it showing?" (plan §1.6.2): one row per condition of `public_listings`, from the API's
 * `visibility`. `propertyVisible` is null for non-properties (not applicable).
 */
export function visibilityChecks(
  v: AdminListingDetail["visibility"],
): VisibilityCheck[] {
  return [
    { label: "Listing approved", state: check(v.listingApproved) },
    { label: "Company active", state: check(v.partnerActive) },
    { label: "Company not archived", state: check(v.partnerNotArchived) },
    {
      label: "Self-managed, or linked in Escapia",
      state: v.propertyVisible === null ? "na" : check(v.propertyVisible),
      detail:
        v.propertyVisible === null ? "Only applies to properties" : undefined,
    },
    {
      label: "Subscription present, not paused or cancelled, and paid up",
      state: check(v.subscription === "ok"),
      detail: labelOf(SUBSCRIPTION_DETAIL, v.subscription),
    },
  ];
}

/**
 * The checklist's summary (D10 words). `public` is authoritative: when every row passes but the view still
 * leaves the listing out (billing's past-grace rule, which the checklist doesn't model), say so.
 */
export function visibilitySummary(v: AdminListingDetail["visibility"]): {
  label: string;
  tone: Tone;
  detail: string;
} {
  if (v.public)
    return {
      label: VISIBILITY_LABEL.public,
      tone: "success",
      detail: "Guests can find this listing on RockyPoint.net.",
    };
  if (v.live) {
    const allPass = visibilityChecks(v).every((c) => c.state !== "fail");
    return {
      label: VISIBILITY_LABEL.hidden,
      tone: "warning",
      detail: allPass
        ? "Every condition below passes, but RockyPoint.net still leaves it out for another reason (for example a lapsed payment)."
        : v.subscription === "past_due_expired"
          ? "It would show, but its payment is past due and the grace period has ended."
          : "It would show, but it has no active subscription yet.",
    };
  }
  return {
    label: "Not live",
    tone: "muted",
    detail: "At least one condition below fails, so guests can't see it.",
  };
}

/** "$120.00 per night", "$$ (price band 2 of 4)", or null when the listing has neither. */
export function listingPrice(
  price: AdminListingDetail["price"],
): string | null {
  if (price.fromCents !== null) {
    const amount = `From ${formatPriceFrom(price.fromCents, price.currency || "USD")}`;
    return price.unit ? `${amount} per ${price.unit}` : amount;
  }
  if (price.band !== null)
    return `${"$".repeat(Math.max(1, Math.min(4, price.band)))} (price band ${price.band} of 4)`;
  return null;
}

/** "4.5 from 12 reviews", or null without reviews. */
export function listingRating(
  rating: AdminListingDetail["rating"],
): string | null {
  if (!rating.count || rating.avg === null) return null;
  return `${rating.avg.toFixed(1)} from ${rating.count} review${rating.count === 1 ? "" : "s"}`;
}
