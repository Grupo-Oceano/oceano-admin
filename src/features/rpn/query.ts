import { z } from "@qwik.dev/router";
import {
  ADMIN_ESCAPIA_FILTERS,
  ADMIN_PAGE_SIZE,
  ADMIN_PARTNER_STATES,
  ADMIN_SORTS,
  INQUIRY_STATUSES,
  LISTING_STATUSES,
  LISTING_TYPES,
  LISTING_VISIBILITIES,
  PROPERTY_STRATEGIES,
  REVIEW_QUEUE_FILTERS,
  REVIEW_SUBJECTS,
} from "./contract";

/** Page size of the review queue (the API allows 1–100). */
export const REVIEW_PAGE_SIZE = 25;

const CURSOR =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A uuid param (cursor, partner, listing), lowercased; anything else drops to "". */
const uuidParam = z
  .string()
  .regex(CURSOR)
  .transform((c) => c.toLowerCase())
  .or(z.literal(""))
  .catch("");

/** Free-text search: trimmed, 2–100 characters, otherwise dropped. */
const searchParam = z.string().trim().min(2).max(100).catch("");

/** An optional enum param: a known value or "" (all). */
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values).or(z.literal("")).catch("");

/** Builds `<base>?k=v&…` from entries in the given order, dropping empty values (canonical links). */
const hrefOf = (
  base: string,
  entries: [string, string | undefined][],
): string => {
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value) params.set(key, value);
  const qs = params.toString();
  return `${base}${qs ? `?${qs}` : ""}`;
};

/** "" → undefined, so the API query leaves the key out. */
const opt = <T extends string>(value: T | ""): T | undefined =>
  value === "" ? undefined : value;

/**
 * `/sites/rpn/reviews/?status=&subject=&cursor=` (the URL is the state). Never throws: unknown values drop to the
 * defaults. Mirrors rockypoint-net `apps/web/src/lib/admin/review-query.ts`.
 */
export const reviewQueueQuery = z.object({
  status: z.enum(REVIEW_QUEUE_FILTERS).catch("open"),
  subject: z.enum(REVIEW_SUBJECTS).or(z.literal("")).catch(""),
  cursor: z
    .string()
    .regex(CURSOR)
    .transform((c) => c.toLowerCase())
    .or(z.literal(""))
    .catch(""),
});
export type ReviewQueueView = z.infer<typeof reviewQueueQuery>;

/** The API query for a view (`limit` fixed, empty values left out). */
export const reviewQueueApiQuery = (view: ReviewQueueView) => ({
  status: view.status,
  subject: view.subject || undefined,
  cursor: view.cursor || undefined,
  limit: REVIEW_PAGE_SIZE,
});

/** `/sites/rpn/reviews/` plus non-default params in a fixed order (status, subject, cursor), so links stay canonical. */
export const reviewQueueHref = (view: Partial<ReviewQueueView>): string =>
  hrefOf("/sites/rpn/reviews/", [
    ["status", view.status === "open" ? "" : view.status],
    ["subject", view.subject],
    ["cursor", view.cursor],
  ]);

/** Params that marked a review queue URL before it moved from `/sites/rpn/` to `/sites/rpn/reviews/`. */
const LEGACY_REVIEW_PARAMS = ["status", "subject", "cursor"];
/** Router-internal params that never belong in a redirect target. */
const INTERNAL_PARAMS = ["qaction", "qloaders", "qfunc", "qdata"];

/**
 * Plan D6: an old review queue link (`/sites/rpn/?status=…`, `?subject=`, `?cursor=`) → the same query on
 * `/sites/rpn/reviews/` (301). Null for anything else, including every path below `/sites/rpn/`, so a
 * redirect built on it can't loop.
 */
export function legacyReviewQueueRedirect(url: URL): string | null {
  const path = url.pathname.replace(/\/+$/, "");
  if (path !== "/sites/rpn") return null;
  if (!LEGACY_REVIEW_PARAMS.some((key) => url.searchParams.has(key)))
    return null;
  const params = new URLSearchParams(url.search);
  for (const key of INTERNAL_PARAMS) params.delete(key);
  return `/sites/rpn/reviews/?${params.toString()}`;
}

export const ESCAPIA_ASSIGNEE_FILTERS = ["", "unassigned", "me"] as const;

/** `/sites/rpn/escapia?assignee=` — empty = everything pending. */
export const escapiaQueueQuery = z.object({
  assignee: z.enum(["unassigned", "me"]).or(z.literal("")).catch(""),
});
export type EscapiaQueueView = z.infer<typeof escapiaQueueQuery>;

export const escapiaQueueApiQuery = (view: EscapiaQueueView) => ({
  assignee: view.assignee || undefined,
  limit: 200,
});

export const escapiaQueueHref = (view: Partial<EscapiaQueueView>): string =>
  hrefOf("/sites/rpn/escapia/", [["assignee", view.assignee]]);

// ---- Partners: `/sites/rpn/partners/?state=&q=&sort=&cursor=` ----

export const partnersQuery = z.object({
  state: optionalEnum(ADMIN_PARTNER_STATES),
  q: searchParam,
  sort: z.enum(ADMIN_SORTS).catch("newest"),
  cursor: uuidParam,
});
export type PartnersView = z.infer<typeof partnersQuery>;

/** Order: state, q, sort (when not `newest`), cursor. */
export const partnersHref = (view: Partial<PartnersView>): string =>
  hrefOf("/sites/rpn/partners/", [
    ["state", view.state],
    ["q", view.q],
    ["sort", view.sort === "newest" ? "" : view.sort],
    ["cursor", view.cursor],
  ]);

/** `GET /admin/partners` query. */
export const partnersApiQuery = (view: PartnersView) => ({
  state: opt(view.state),
  q: opt(view.q),
  sort: view.sort,
  cursor: opt(view.cursor),
  limit: ADMIN_PAGE_SIZE,
});
export type PartnersApiQuery = ReturnType<typeof partnersApiQuery>;

// ---- Listings: `/sites/rpn/listings/?type=&status=&visibility=&strategy=&escapia=&area=&partner=&q=&sort=&cursor=` ----

/** An area slug, or `none` (listings without an area). */
const AREA = /^[a-z0-9][a-z0-9-]{0,99}$/;

export const listingsQuery = z.object({
  type: optionalEnum(LISTING_TYPES),
  status: optionalEnum(LISTING_STATUSES),
  visibility: optionalEnum(LISTING_VISIBILITIES),
  strategy: optionalEnum(PROPERTY_STRATEGIES),
  escapia: optionalEnum(ADMIN_ESCAPIA_FILTERS),
  area: z
    .string()
    .trim()
    .transform((a) => a.toLowerCase())
    .pipe(z.string().regex(AREA))
    .catch(""),
  partner: uuidParam,
  q: searchParam,
  sort: z.enum(ADMIN_SORTS).catch("newest"),
  cursor: uuidParam,
});
export type ListingsView = z.infer<typeof listingsQuery>;

/**
 * The listings view from the URL. `strategy` and `escapia` only apply to properties (the API filters
 * `type = property` when either is set), so they drop out when another type is chosen.
 */
export function parseListingsView(
  params: Record<string, string>,
): ListingsView {
  const view = listingsQuery.parse(params);
  if (view.type && view.type !== "property")
    return { ...view, strategy: "", escapia: "" };
  return view;
}

/** Fixed order: type, status, visibility, strategy, escapia, area, partner, q, sort (when not `newest`), cursor. */
export const listingsHref = (view: Partial<ListingsView>): string =>
  hrefOf("/sites/rpn/listings/", [
    ["type", view.type],
    ["status", view.status],
    ["visibility", view.visibility],
    ["strategy", view.strategy],
    ["escapia", view.escapia],
    ["area", view.area],
    ["partner", view.partner],
    ["q", view.q],
    ["sort", view.sort === "newest" ? "" : view.sort],
    ["cursor", view.cursor],
  ]);

/** `GET /admin/listings` query (`partner` → `partnerId`). */
export const listingsApiQuery = (view: ListingsView) => ({
  type: opt(view.type),
  status: opt(view.status),
  visibility: opt(view.visibility),
  strategy: opt(view.strategy),
  escapia: opt(view.escapia),
  area: opt(view.area),
  partnerId: opt(view.partner),
  q: opt(view.q),
  sort: view.sort,
  cursor: opt(view.cursor),
  limit: ADMIN_PAGE_SIZE,
});
export type ListingsApiQuery = ReturnType<typeof listingsApiQuery>;

// ---- Inquiries: `/sites/rpn/inquiries/?status=&partner=&listing=&q=&cursor=` (newest first only) ----

export const inquiriesQuery = z.object({
  status: optionalEnum(INQUIRY_STATUSES),
  partner: uuidParam,
  listing: uuidParam,
  q: searchParam,
  cursor: uuidParam,
});
export type InquiriesView = z.infer<typeof inquiriesQuery>;

export const inquiriesHref = (view: Partial<InquiriesView>): string =>
  hrefOf("/sites/rpn/inquiries/", [
    ["status", view.status],
    ["partner", view.partner],
    ["listing", view.listing],
    ["q", view.q],
    ["cursor", view.cursor],
  ]);

/** `GET /admin/inquiries` query (`partner` → `partnerId`, `listing` → `listingId`). */
export const inquiriesApiQuery = (view: InquiriesView) => ({
  status: opt(view.status),
  partnerId: opt(view.partner),
  listingId: opt(view.listing),
  q: opt(view.q),
  cursor: opt(view.cursor),
  limit: ADMIN_PAGE_SIZE,
});
export type InquiriesApiQuery = ReturnType<typeof inquiriesApiQuery>;
