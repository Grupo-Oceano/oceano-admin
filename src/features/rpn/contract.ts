import { z } from "@qwik.dev/router";

/**
 * The RockyPoint.net staff API (`/api/v1/admin/*`), copied from rockypoint-net
 * `packages/shared/src/review/api-contract.ts` and `escapia-contract.ts` (and the enums they import) as local
 * zod schemas. No cross-repo dependency on purpose: when the RPN contract changes, update this file.
 * Routes (apps/api/src/admin/admin-review.controller.ts, admin-escapia.controller.ts):
 *
 *   GET  /admin/review-queue                          → ReviewQueuePage
 *   GET  /admin/status-requests/:id                   → StatusRequestDetail
 *   POST /admin/status-requests/:id/approve           → StatusRequestDetail
 *   POST /admin/status-requests/:id/reject            → StatusRequestDetail
 *   GET  /admin/escapia-queue                         → EscapiaQueuePage
 *   GET  /admin/escapia-queue/:listingId              → EscapiaKeyingDetail
 *   POST /admin/properties/:listingId/claim           → EscapiaQueueItem
 *   POST /admin/properties/:listingId/unclaim         → EscapiaQueueItem
 *   POST /admin/properties/:listingId/link-escapia    → 202 EscapiaQueueItem
 *
 * Phase A directory and plans (`admin-directory.ts`, `admin-plans.ts`; controllers
 * admin-directory.controller.ts, admin-plans.controller.ts; OpenAPI at GET /admin/openapi.json):
 *
 *   GET   /admin/overview                             → AdminOverview
 *   GET   /admin/partners                             → KeysetPage<AdminPartnerListItem>
 *   GET   /admin/partners/:id                         → AdminPartnerDetail
 *   GET   /admin/listings                             → KeysetPage<AdminListingListItem>
 *   GET   /admin/listings/:id                         → AdminListingDetail
 *   GET   /admin/areas                                → { items: AdminArea[] }
 *   GET   /admin/inquiries                            → KeysetPage<AdminInquiryListItem>
 *   GET   /admin/inquiries/:id                        → AdminInquiryDetail
 *   GET   /admin/plans              (admin role only) → { items: AdminPlan[] }
 *   PATCH /admin/plans/:id          (admin role only) → AdminPlan
 *
 * Typed calls for these live in `lib/backends/rpn.server.ts` (`rpnApi`).
 */

export const STATUS_REQUEST_STATUSES = [
  "pending",
  "under_review",
  "approved",
  "rejected",
] as const;
export type StatusRequestStatus = (typeof STATUS_REQUEST_STATUSES)[number];

export const REVIEW_SUBJECTS = ["partner", "listing"] as const;
export type ReviewSubject = (typeof REVIEW_SUBJECTS)[number];

/** `open` = pending | under_review, the review queue itself. */
export const REVIEW_QUEUE_FILTERS = ["open", "approved", "rejected"] as const;
export type ReviewQueueFilter = (typeof REVIEW_QUEUE_FILTERS)[number];

/** rockypoint-net `intake/steps.ts`. */
export const PROPERTY_STRATEGIES = ["self_managed", "oceano_managed"] as const;
export type PropertyStrategy = (typeof PROPERTY_STRATEGIES)[number];

/** rockypoint-net `intake/lifecycle.ts` (derived, never stored). */
export const LISTING_LIFECYCLE_STATES = [
  "draft",
  "pending_review",
  "rejected",
  "pending_escapia_onboarding",
  "live_self_managed",
  "live_oceano_managed",
  "archived",
] as const;
export type ListingLifecycleState = (typeof LISTING_LIFECYCLE_STATES)[number];

/** rockypoint-net `onboarding/partner-onboarding-state.ts` (derived, never stored). */
export const PARTNER_ONBOARDING_STATES = [
  "no_partner",
  "profile_incomplete",
  "in_review",
  "rejected",
  "approved",
  "archived",
] as const;
export type PartnerOnboardingState = (typeof PARTNER_ONBOARDING_STATES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (raw: string | undefined | null): raw is string =>
  !!raw && UUID.test(raw);

/** Notes the partner reads. Required on reject, optional on approve. */
const reviewNotes = z
  .string()
  .trim()
  .max(2000, "Notes can be at most 2000 characters.");

/** POST /admin/status-requests/:id/approve (+ the route id). */
export const approveRequestInput = z.object({
  id: z.string().regex(UUID),
  reviewNotes: reviewNotes.optional().transform((v) => (v ? v : undefined)),
  /** Listings only; defaults (API side) to the partner's requested strategy. Ignored for partners. */
  strategy: z
    .enum(PROPERTY_STRATEGIES)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
export type ApproveRequestInput = z.infer<typeof approveRequestInput>;

/** POST /admin/status-requests/:id/reject (+ the route id). */
export const rejectRequestInput = z.object({
  id: z.string().regex(UUID),
  reviewNotes: reviewNotes.min(
    3,
    "Write at least 3 characters for the partner.",
  ),
});
export type RejectRequestInput = z.infer<typeof rejectRequestInput>;

/** An Escapia unit's native PMS id (job-id-safe alphabet: no ':'). */
export const ESCAPIA_UNIT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** POST /admin/properties/:listingId/link-escapia (+ the route id). */
export const linkEscapiaInput = z.object({
  listingId: z.string().regex(UUID),
  escapiaUnitId: z
    .string()
    .trim()
    .regex(
      ESCAPIA_UNIT_ID_PATTERN,
      "Use the unit id exactly as Escapia shows it: letters, digits, - and _ only (max 64).",
    ),
});

/** POST /admin/properties/:listingId/claim | unclaim */
export const listingIdInput = z.object({ listingId: z.string().regex(UUID) });

// ---- Response shapes (interfaces in the RPN shared package) ----

export type ReviewQueueItem = {
  id: string;
  subject: ReviewSubject;
  status: StatusRequestStatus;
  /** The subject's status before this request (e.g. 'draft', 'rejected'). */
  previousStatus: string | null;
  createdAt: string;
  reviewedAt: string | null;
  partner: { id: string; companyName: string };
  /** Set when subject = 'listing'. */
  listing: { id: string; name: string; type: string } | null;
};

export type ReviewQueuePage = {
  items: ReviewQueueItem[];
  nextCursor: string | null;
};

export type StatusRequestDetail = ReviewQueueItem & {
  reviewNotes: string | null;
  reviewer: { id: string; name: string; email: string } | null;
  /** The entity as submitted: a company profile, or a PropertyIntakePayloadV1. */
  snapshot: unknown;
  partnerState: PartnerOnboardingState;
  listingState: ListingLifecycleState | null;
};

export type EscapiaQueueStaff = { id: string; name: string; email: string };

export type EscapiaQueueItem = {
  listingId: string;
  name: string;
  slug: string;
  partner: { id: string; companyName: string };
  approvedAt: string | null;
  assignee: EscapiaQueueStaff | null;
  assignedAt: string | null;
  /** A pasted unit id still being verified; null when nothing is in flight. */
  escapiaUnitId: string | null;
  /** The last pasted unit id was NOT found in Escapia (cleared by the next link). */
  linkFailure: { escapiaUnitId: string; failedAt: string } | null;
  listingState: ListingLifecycleState;
};

export type EscapiaQueuePage = { items: EscapiaQueueItem[] };

export type EscapiaFieldValue = string | number | boolean | string[] | null;

export const ESCAPIA_KEYING_SECTIONS = [
  "unit",
  "address",
  "rooms",
  "descriptions",
  "amenities",
  "policies",
  "photos",
  "contact",
] as const;
export type EscapiaKeyingSectionId = (typeof ESCAPIA_KEYING_SECTIONS)[number];

export type EscapiaKeyingSection = {
  id: EscapiaKeyingSectionId;
  fields: { key: string; value: EscapiaFieldValue }[];
};

export type EscapiaKeyingDetail = EscapiaQueueItem & {
  intake: {
    id: string;
    submittedAt: string;
    sections: EscapiaKeyingSection[];
  } | null;
};

// ---- Phase A: directory, overview and plans (rockypoint-net `review/admin-directory.ts`, `admin-plans.ts`) ----
//
// Words (plan D10): LIVE = approved listing, company active and not archived, and non-property or
// self-managed or Escapia `linked` (no subscription needed). PUBLIC = the id is in the `public_listings`
// view (live plus a subscription row that is not paused/cancelled).

/** `listings.type` (rockypoint-net `review/revalidate.ts`). */
export const LISTING_TYPES = [
  "property",
  "restaurant",
  "leisure",
  "event",
  "attraction",
] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

/** `listings.status` (rockypoint-net `intake/lifecycle.ts`). */
export const LISTING_STATUSES = [
  "draft",
  "pending_review",
  "approved",
  "rejected",
  "archived",
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const ESCAPIA_STATUSES = [
  "not_applicable",
  "pending",
  "linked",
] as const;
export type EscapiaStatus = (typeof ESCAPIA_STATUSES)[number];

/** Partner states staff can filter by (`no_partner` never has a row). */
export const ADMIN_PARTNER_STATES = [
  "profile_incomplete",
  "in_review",
  "rejected",
  "approved",
  "archived",
] as const;
export type AdminPartnerState = (typeof ADMIN_PARTNER_STATES)[number];

export const ADMIN_SORTS = ["newest", "oldest", "name"] as const;
export type AdminSort = (typeof ADMIN_SORTS)[number];

/** `hidden` = live but not public. */
export const LISTING_VISIBILITIES = ["live", "public", "hidden"] as const;
export type ListingVisibility = (typeof LISTING_VISIBILITIES)[number];

/** `link_failed` = Escapia `pending` with a failed unit id waiting for staff. */
export const ADMIN_ESCAPIA_FILTERS = [
  "not_applicable",
  "pending",
  "linked",
  "link_failed",
] as const;
export type AdminEscapiaFilter = (typeof ADMIN_ESCAPIA_FILTERS)[number];

export const INQUIRY_STATUSES = [
  "pending",
  "viewed",
  "responded",
  "closed",
] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

/** Page size of the phase A lists (the API allows 1–100, default 25). */
export const ADMIN_PAGE_SIZE = 25;

export type AdminStaffRef = { id: string; name: string; email: string };
export type AdminAreaRef = { slug: string; name: string };

/** GET /admin/overview. Cached up to 30 s per API instance. */
export type AdminOverview = {
  reviews: {
    open: number;
    openPartners: number;
    openListings: number;
    oldestOpenAt: string | null;
  };
  /** `pending`/`unclaimed`: the keying queue. `linkFailed`: same rows as `escapia=link_failed`. */
  escapia: { pending: number; unclaimed: number; linkFailed: number };
  listings: {
    byStatus: Record<ListingStatus, number>;
    liveByType: Record<ListingType, number>;
    live: number;
    publicNow: number;
  };
  partners: Record<AdminPartnerState, number>;
  inquiries: { pending: number; last30Days: number };
  generatedAt: string;
};

export type AdminPartnerListItem = {
  id: string;
  companyName: string;
  legalName: string | null;
  contactEmail: string;
  state: AdminPartnerState;
  listingCounts: {
    total: number;
    live: number;
    public: number;
    inReview: number;
  };
  createdAt: string;
  profileCompletedAt: string | null;
  archivedAt: string | null;
};

/** A status request in a partner's or listing's review history. */
export type AdminReviewHistoryItem = {
  id: string;
  status: StatusRequestStatus;
  previousStatus: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewNotes: string | null;
  reviewer: AdminStaffRef | null;
};

export type AdminPartnerListingItem = {
  id: string;
  name: string;
  slug: string;
  type: ListingType;
  status: ListingStatus;
  /** Null for non-property listings. */
  lifecycle: ListingLifecycleState | null;
  /** Null for non-property listings. */
  strategy: PropertyStrategy | null;
  area: AdminAreaRef | null;
  createdAt: string;
};

/** GET /admin/partners/:id */
export type AdminPartnerDetail = {
  id: string;
  clerkOrgId: string;
  companyName: string;
  legalName: string | null;
  taxId: string | null;
  contactEmail: string;
  contactPhone: string | null;
  website: string | null;
  /** Presigned GET (15 min), or null without a logo. */
  logoUrl: string | null;
  state: AdminPartnerState;
  active: boolean;
  createdAt: string;
  updatedAt: string | null;
  profileCompletedAt: string | null;
  archivedAt: string | null;
  trialEndsAt: string | null;
  /** Partner-subject requests, newest first (max 100). */
  reviewHistory: AdminReviewHistoryItem[];
  /** Newest first, max 100; `listingsTruncated` when there are more. */
  listings: AdminPartnerListingItem[];
  listingsTruncated: boolean;
  /** Inquiries on any of this company's listings. */
  inquiryCount: number;
};

export type AdminListingListItem = {
  id: string;
  name: string;
  slug: string;
  type: ListingType;
  status: ListingStatus;
  /** Null for non-property listings. */
  lifecycle: ListingLifecycleState | null;
  property: {
    strategy: PropertyStrategy;
    escapiaStatus: EscapiaStatus;
    linkFailed: boolean;
  } | null;
  partner: { id: string; companyName: string };
  area: AdminAreaRef | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
};

/**
 * `past_due_expired`: past due with the grace period over (hidden by `public_listings` since partner portal
 * M5); the API infers it when that is the only condition left that hides the listing.
 */
export type AdminSubscriptionCheck =
  | "missing"
  | "paused"
  | "cancelled"
  | "past_due_expired"
  | "ok";

export type AdminListingImage = {
  id: string;
  /** Presigned GET (15 min) for stored images, else the external URL; null when neither exists. */
  url: string | null;
  width: number | null;
  height: number | null;
  altText: string | null;
  isCover: boolean;
  sortOrder: number;
  /** False while still under `uploads/` (temporary; removed within 24 h unless promoted). */
  verified: boolean;
};

/** GET /admin/listings/:id */
export type AdminListingDetail = Omit<AdminListingListItem, "property"> & {
  description: string | null;
  contentLocale: string;
  address: string | null;
  city: string | null;
  country: string;
  lat: number | null;
  lng: number | null;
  contact: {
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
  };
  price: {
    fromCents: number | null;
    currency: string;
    unit: string | null;
    band: number | null;
  };
  rating: { avg: number | null; count: number };
  /** `/{module}/{slug}` only while the listing is PUBLIC; a path, not a URL. */
  publicPath: string | null;
  visibility: {
    public: boolean;
    live: boolean;
    listingApproved: boolean;
    partnerActive: boolean;
    partnerNotArchived: boolean;
    /** Self-managed or Escapia linked; null for non-property listings (not applicable). */
    propertyVisible: boolean | null;
    subscription: AdminSubscriptionCheck;
  };
  openReviewRequestId: string | null;
  property: {
    strategy: PropertyStrategy;
    strategyChangedAt: string | null;
    escapiaStatus: EscapiaStatus;
    escapiaUnitId: string | null;
    escapiaSyncedAt: string | null;
    assignee: AdminStaffRef | null;
    assignedAt: string | null;
    linkFailure: { escapiaUnitId: string; failedAt: string } | null;
    /** True while the listing is in the Escapia keying queue (its keying detail exists). */
    inEscapiaQueue: boolean;
    bedrooms: number | null;
    bathrooms: number | null;
    maxOccupancy: number | null;
    houseRules: unknown;
  } | null;
  /** Max 50, by sort order. */
  images: AdminListingImage[];
  /** Listing-subject requests, newest first (max 100). */
  reviewRequests: AdminReviewHistoryItem[];
  /** Newest first, max 20, metadata only. */
  intakes: {
    id: string;
    submittedAt: string;
    submittedByClerkUserId: string | null;
  }[];
  /** The newest intake's payload, or null. */
  latestIntakePayload: unknown;
  inquiryCount: number;
};

/** GET /admin/areas: active first, then sort order, then name. */
export type AdminArea = {
  id: string;
  slug: string;
  name: string;
  city: string;
  isActive: boolean;
  sortOrder: number;
  listingCount: number;
};

export type AdminInquiryListItem = {
  id: string;
  status: InquiryStatus;
  createdAt: string;
  guestName: string;
  guestEmail: string;
  /** `YYYY-MM-DD`. */
  checkinDate: string | null;
  checkoutDate: string | null;
  partySize: number | null;
  listing: { id: string; name: string; type: ListingType };
  partner: { id: string; companyName: string };
};

/** GET /admin/inquiries/:id */
export type AdminInquiryDetail = AdminInquiryListItem & {
  guestPhone: string | null;
  message: string | null;
  respondedAt: string | null;
  updatedAt: string | null;
  /** The guest has a Clerk account. */
  registeredGuest: boolean;
};

/** Plans whose price is always 0 and that must stay active (every new listing lands on one). */
export const FREE_PLAN_NAMES = ["trial", "basic"] as const;
export const isFreePlanName = (name: string): boolean =>
  (FREE_PLAN_NAMES as readonly string[]).includes(name);

/** GET /admin/plans item (admin role only). */
export type AdminPlan = {
  id: string;
  name: string;
  billingCycle: "monthly" | "yearly";
  displayName: string;
  /** `translations.es.displayName.value`, or null. */
  displayNameEs: string | null;
  priceUsdCents: number;
  stripePriceAttached: boolean;
  appearanceWeight: number;
  landingPageSlot: boolean;
  mapPriority: boolean;
  listingBadge: boolean;
  analyticsEnabled: boolean;
  /** Read-only in phase A (Elite slot cap, billing-owned). */
  maxSlotsPerCategory: number | null;
  trialDays: number;
  maxListings: number | null;
  isActive: boolean;
  /** Listing subscriptions on this plan, any status. */
  subscriptionCount: number;
  /** ISO, millisecond precision. Send it back as `expectedUpdatedAt`. */
  updatedAt: string | null;
};

/**
 * PATCH /admin/plans/:id body (`adminPlanUpdateSchema`, strict: unknown keys such as
 * `maxSlotsPerCategory` are a 400). The BFF's form schema (plans editor) produces this shape.
 */
export type AdminPlanUpdateBody = {
  /** The `updatedAt` the client read; a mismatch is 409 `stale_plan`. */
  expectedUpdatedAt: string | null;
  displayName?: string;
  /** `""` removes the human Spanish name. */
  displayNameEs?: string;
  priceUsdCents?: number;
  appearanceWeight?: number;
  landingPageSlot?: boolean;
  mapPriority?: boolean;
  listingBadge?: boolean;
  analyticsEnabled?: boolean;
  isActive?: boolean;
};
