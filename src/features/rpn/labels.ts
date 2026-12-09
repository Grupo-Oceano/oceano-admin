import type {
  AdminEscapiaFilter,
  AdminPartnerState,
  AdminSort,
  EscapiaKeyingSectionId,
  InquiryStatus,
  ListingStatus,
  ListingType,
  ListingVisibility,
  ListingLifecycleState,
  PartnerOnboardingState,
  PropertyStrategy,
  ReviewQueueFilter,
  ReviewSubject,
  StatusRequestStatus,
} from "./contract";

/**
 * UI copy for the RockyPoint.net module, English only (the RPN web panel was en/es; staff here read
 * English). Taken from rockypoint-net `apps/web/messages/en.json` › `manage.admin`.
 */
export const QUEUE_TABS: Record<ReviewQueueFilter, string> = {
  open: "Open",
  approved: "Approved",
  rejected: "Rejected",
};

export const SUBJECT_FILTERS: Record<"" | ReviewSubject, string> = {
  "": "All",
  partner: "Companies",
  listing: "Listings",
};

export const SUBJECT_LABEL: Record<ReviewSubject, string> = {
  partner: "Company",
  listing: "Listing",
};

export const SUBJECT_KICKER: Record<ReviewSubject, string> = {
  partner: "Company profile",
  listing: "Listing",
};

export const REQUEST_STATUS: Record<StatusRequestStatus, string> = {
  pending: "Pending",
  under_review: "Under review",
  approved: "Approved",
  rejected: "Rejected",
};

export const PARTNER_STATES: Record<PartnerOnboardingState, string> = {
  no_partner: "No company",
  profile_incomplete: "Profile incomplete",
  in_review: "In review",
  rejected: "Rejected",
  approved: "Approved",
  archived: "Archived",
};

export const LISTING_STATES: Record<ListingLifecycleState, string> = {
  draft: "Draft",
  pending_review: "Pending review",
  rejected: "Rejected",
  pending_escapia_onboarding: "Approved, waiting for Escapia keying",
  live_self_managed: "Live (self-managed)",
  live_oceano_managed: "Live (Oceano-managed)",
  archived: "Archived",
};

export const STRATEGIES: Record<PropertyStrategy, string> = {
  self_managed: "Self-managed (partner handles bookings)",
  oceano_managed: "Managed by Oceano (keyed into Escapia)",
};

/** Short strategy names for tables. */
export const STRATEGY_SHORT: Record<PropertyStrategy, string> = {
  self_managed: "Self-managed",
  oceano_managed: "Oceano-managed",
};

export const ESCAPIA_SECTIONS: Record<EscapiaKeyingSectionId, string> = {
  unit: "Unit",
  address: "Address",
  rooms: "Rooms",
  descriptions: "Descriptions",
  amenities: "Amenities",
  policies: "Policies",
  photos: "Photos",
  contact: "Contact",
};

export const ASSIGNEE_FILTERS: Record<"" | "unassigned" | "me", string> = {
  "": "All pending",
  unassigned: "Unclaimed",
  me: "Claimed by me",
};

/** A label for any known enum value, or the raw value when the API sends a newer one. */
export const labelOf = <K extends string>(
  table: Record<K, string>,
  value: string | null | undefined,
): string =>
  value && Object.hasOwn(table, value) ? table[value as K] : (value ?? "");

/** `checkInTime` → "Check in time": readable fallback for keying field keys. */
export const humanizeKey = (key: string): string => {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_.-]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
};

/** "Approved" → tone for a Badge. */
export const requestTone = (status: string) =>
  status === "approved"
    ? "success"
    : status === "rejected"
      ? "danger"
      : "warning";

// ---- Phase A: directory and overview ----

/** Listing types as staff say them (the public modules: hotels, restaurants, activities, …). */
export const LISTING_TYPE_LABEL: Record<ListingType, string> = {
  property: "Properties",
  restaurant: "Restaurants",
  leisure: "Activities",
  event: "Events",
  attraction: "Attractions",
};

/** `listings.status` (for non-property listings, and filters). */
export const LISTING_STATUS: Record<ListingStatus, string> = {
  draft: "Draft",
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  archived: "Archived",
};

/** Plan D10: live = would show if subscribed; public = in `public_listings` now. */
export const VISIBILITY_LABEL: Record<ListingVisibility, string> = {
  live: "Live",
  public: "Public now",
  hidden: "Live, not public",
};

export const ESCAPIA_FILTER_LABEL: Record<AdminEscapiaFilter, string> = {
  not_applicable: "Not in Escapia",
  pending: "Waiting for keying",
  linked: "Linked",
  link_failed: "Link failed",
};

export const INQUIRY_STATUS: Record<InquiryStatus, string> = {
  pending: "Pending",
  viewed: "Viewed",
  responded: "Responded",
  closed: "Closed",
};

export const SORT_LABEL: Record<AdminSort, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  name: "Name (A–Z)",
};

/** A partner state's Badge tone: approved success, rejected danger, archived muted, the rest warning. */
export const partnerStateTone = (state: AdminPartnerState | string) =>
  state === "approved"
    ? "success"
    : state === "rejected"
      ? "danger"
      : state === "archived"
        ? "muted"
        : "warning";

/** One listing's type (the Type column and detail header). */
export const LISTING_TYPE_SINGULAR: Record<ListingType, string> = {
  property: "Property",
  restaurant: "Restaurant",
  leisure: "Activity",
  event: "Event",
  attraction: "Attraction",
};
