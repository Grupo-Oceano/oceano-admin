# Plan: RockyPoint.net module, phase A (staff screens without partner billing)

Status: **planned, not started** (2026-12-08). Contract doc:
[../architecture/multi-site-admin.md](../architecture/multi-site-admin.md). Format reference:
[rentals-pazifica-modules.md](rentals-pazifica-modules.md).

`/sites/rpn` today has the review queue (`/sites/rpn/`), request detail (`/sites/rpn/requests/[id]/`),
the Escapia keying queue and its detail (`/sites/rpn/escapia/`, `/sites/rpn/escapia/[listingId]/`), built
on `src/features/rpn/*` (contract, query, labels, errors, `rpnWrite`) and `rpnCall` in
`src/lib/backends/rpn.server.ts`. This plan adds the rest of the staff module that does **not** depend on
partner billing, plus the RPN admin API it needs.

Sources read: oceano-admin `.claude/CLAUDE.md`, skills `qwik-v2-*`, `agents/module-builder.md`, the
existing `/sites/rpn` routes and `features/rpn`; rockypoint-net `apps/api/src/admin/**`, `staff-auth/**`,
`plans/**`, `prisma/schema.prisma`, `packages/shared/src/{review,intake,onboarding}`,
`.claude/plans/business-onboarding.md` (Phase 5), `.claude/plans/partner-portal-management.md` (the
billing/portal work running on rockypoint-net `dev` now); Confluence RPN 08 (27230210) and RPN 10
(27590669).

## 0. Decisions this plan makes (and why)

| # | Decision | Why |
|---|----------|-----|
| D1 | **Role gating:** `moderator` = everything read-only in this plan plus the existing review/Escapia actions; `admin` = same + the plans editor. BFF helper `rpnIsAdmin(role)` = `role === "admin" \|\| role === "owner"` (owners get `admin` in their site token). RPN API enforces with a new `@StaffRoles('admin')` + `StaffRolesGuard` (403 `admin_only`). | RPN 10 matrix. The BFF check is UX + defence in depth; the RPN API is the boundary. |
| D2 | **Listing actions are read-only in phase A.** No staff unpublish/archive. | RPN 08 defines no staff unpublish. Archiving correctly needs `listings.archived_at` / `status_before_archive` (partner-portal **M1**), the `paid_subscription_active` rule and the plan-cap trigger on unarchive: all part of the billing/portal run. Writing `status = 'archived'` now without M1 would break M1's CHECK backfill assumptions. Moved to phase B (B6). |
| D3 | **No staff "internal notes" on partners.** Partner detail shows the review notes history (`status_requests.review_notes`) instead. | Free-form staff notes need a new column/table (schema change, not allowed). Phase B candidate (B8). |
| D4 | **Pagination: keyset, same as `/admin/review-queue`.** `?limit=` (1–100, default 25 for new endpoints) + opaque `cursor` = the last row's `id`; response `{ items, nextCursor }`; Prisma `cursor: { id }, skip: 1, take: limit + 1`, `orderBy: [<sort key>, { id }]`. UI: "Back to first page" / "Next page" links, like the review queue. No totals on lists; totals live on the overview. | Consistency with the existing endpoint and screens; stable under inserts. |
| D5 | **Plans editor edits only safe columns** (`displayName`, `translations.es.displayName`, `priceUsdCents` while no Stripe price is attached, the feature flags, `isActive`). Never create or delete. `name`, `billingCycle`, `stripePriceId`, `trialDays`, `maxListings` stay read-only in phase A. | `name`+`billingCycle` is the plan's identity (unique, referenced by the trial/basic registration logic). Stripe Prices are immutable: changing `priceUsdCents` on a plan with a `stripePriceId` would desync RPN from Stripe (409 `price_managed_by_stripe`). `trialDays`/`maxListings` drive the trial window and the DB cap trigger (billing semantics, phase B). |
| D6 | **The overview replaces the review queue at `/sites/rpn/`**; the review queue moves to `/sites/rpn/reviews/`. Old review URLs (`/sites/rpn/?status=…`, `?subject=`, `?cursor=`) **301** to `/sites/rpn/reviews/?…` (same query). | A module home with counts was asked for; keeping old links (bookmarks, `returnTo`) working. |
| D7 | **Images** on listing detail come from the API as short-lived presigned GET URLs (`StorageService.presignDownload`, 15 min) or the stored `externalUrl`. oceano-admin renders a plain `<img>` (no imgproxy here). | Stored images are object keys; the admin has no imgproxy loader. Presigned URLs carry no RPN credential. |
| D8 | **New RPN code goes in new files** (`apps/api/src/admin/admin-*.controller.ts`, `*.service.ts`, `packages/shared/src/admin/*`) and only adds providers to the existing `AdminModule`. | The billing run is editing `app.module.ts`, `schema.prisma`, `listings/**`, `partner/**` on rockypoint-net `dev`; this keeps merges trivial. |
| D9 | **No schema changes.** Every field below exists today. | Hard rule for this run. |

## 1. Screens (oceano-admin)

Common to every screen:

- Route files under `src/routes/(app)/sites/rpn/**`, guarded by the existing `layout.tsx`
  (`requireSite("rpn")`). Loaders return empty data when `siteRoleOf(ev, "rpn")` is null (existing
  pattern). Every action goes through `rpnWrite` (re-checks the grant) and, for admin-only actions, a
  new `rpnAdminWrite` that also checks `rpnIsAdmin` and fails 403 `admin_only` before calling the API.
- **URL is the state.** One zod query schema per list in `src/features/rpn/query.ts` that never throws
  (`.catch(default)` on every key), `searchKeys(schema)` as the loader's `search`, an `…Href(view)`
  builder that drops defaults and writes params in a **fixed order** (so links are canonical), an
  `…ApiQuery(view)` that adds `limit` and drops empty values. Filters are links (pills, like the review
  queue) when the set is small, and a `<Form method="get">` with `Select`s + a search `Input` when it
  is not (submitting resets `cursor`). Search input: `q`, trimmed, 2–100 chars, otherwise dropped.
- Tables: `DataTable` from `~/components/ui` with `toolbar` and `footer` slots, `error` from
  `loaderResult(..., rpnLoaderOptions)` shown in place, `emptyText` per screen, `testId` per table and
  per row link. Keyset footer copied from the review queue (extract it into
  `src/components/modules/rpn/KeysetFooter.tsx` with `// why: keyset pager (the lib Paginator is offset/total)`).
- Detail pages: `isUuid(param)` else "doesn't exist" message; 404 from the API → same message; cards
  with `card()`, `heading()`, `Badge` tones via `labels.ts` helpers. Dates through
  `formatDateTime`; money through a `formatCents(cents, currency)` helper (move `formatPriceFrom` from
  `snapshot.ts` to `labels.ts` or `lib/utils/format.ts` and reuse it).
- Contract types for new endpoints: local zod schemas / types in `src/features/rpn/contract.ts`
  (header comment lists every route), copied from `@repo/shared/admin` (no cross-repo dependency, as
  today). Error codes added to `RPN_ERROR_CODES`.

### Module nav (`layout.tsx`)

Pills, in order: **Overview** `/sites/rpn/` · **Reviews** `/sites/rpn/reviews/` · **Escapia**
`/sites/rpn/escapia/` · **Partners** `/sites/rpn/partners/` · **Listings** `/sites/rpn/listings/` ·
**Inquiries** `/sites/rpn/inquiries/` · **Plans** `/sites/rpn/plans/` (**rendered only when
`rpnIsAdmin(role)`**; the route also refuses non-admins, see 1.8). Seven pills overflow on phones: the
`<nav>` becomes `overflow-x-auto` with `whitespace-nowrap` pills (no page-level sideways scroll; touch
targets stay ≥ 44 px). The header blurb changes to "Partner companies, listings and inquiries on
RockyPoint.net." `NavLink` active matching must treat `/sites/rpn/` as exact (otherwise Overview is
active everywhere): check `NavLink`'s matching and pass an `exact` flag if it lacks one (shell change:
platform-steward territory, keep it to that flag).

### 1.1 Overview `/sites/rpn/` (moderator)

- Loader: `GET /admin/overview` (new, §2.2). No URL state. `onRequest`/`onGet` of this route: if the
  URL has `status`, `subject` or `cursor`, **301** to `/sites/rpn/reviews/` + the same query (D6).
- Layout: a grid of stat cards (`card()`; 2 columns on phones, 4 on desktop). Each card is a `Link`
  to the filtered list it counts:
  - Open reviews: total, split companies / listings → `/sites/rpn/reviews/` (and `?subject=`).
    Oldest open request age ("oldest waiting 3 days").
  - Escapia keying: pending total, unclaimed, with a failed link → `/sites/rpn/escapia/`
    (`?assignee=unassigned`).
  - Live listings: per type (hotels, restaurants, …) and `publicNow` (rows in `public_listings`, see
    §2.2 note) → `/sites/rpn/listings/?status=approved`.
  - Partners by state: `profile_incomplete`, `in_review`, `rejected`, `approved`, `archived` → each to
    `/sites/rpn/partners/?state=…`.
  - Inquiries last 30 days + pending → `/sites/rpn/inquiries/`.
- Warning `Alert` (tone warning) when `live - publicNow > 0`: "N approved listings aren't public
  (no subscription row yet). Billing setup fixes this." (Today's known gap; partner-portal plan M6.)
- Error: the whole grid is replaced by an inline `Alert` with the RPN error sentence; the nav stays.

### 1.2 Reviews `/sites/rpn/reviews/` (moderator) — moved, unchanged

The current `index.tsx` moves to `reviews/index.tsx`. `reviewQueueHref` returns `/sites/rpn/reviews/…`.
Update `query.test.ts`, `return-to.test.ts` examples, `src/components/shell/nav.ts` (stays
`/sites/rpn/`), and any "back to queue" link in `requests/[id]`.

### 1.3 Partners directory `/sites/rpn/partners/` (moderator)

- URL: `?state=&q=&sort=&cursor=`. `state` ∈ `profile_incomplete | in_review | rejected | approved |
  archived | ""` (pills; `""` = all). `sort` ∈ `newest` (default) | `oldest` | `name`. `q` searches
  company name, legal name, contact email, RFC and Clerk org id. Order in href: state, q, sort, cursor.
- API: `GET /admin/partners` (§2.3).
- Columns: **Company** (link to detail; `legalName` underneath, muted) · **State** (`Badge`,
  `PARTNER_STATES`, tone: approved success, rejected danger, archived neutral, else warning) ·
  **Listings** ("3 live · 1 in review · 5 total", hidden below `md`) · **Contact** (email, hidden below
  `lg`) · **Joined** (`createdAt`, hidden below `sm`).
- Empty: "No companies match these filters." (with `q`: "No companies match “q”.").

### 1.4 Partner detail `/sites/rpn/partners/[id]/` (moderator)

- API: `GET /admin/partners/:id` (§2.4).
- Sections:
  1. **Company**: company name, legal name, RFC, contact email (mailto), phone, website (external link,
     `rel="noopener noreferrer"`), logo (presigned URL or initials `Avatar`), **Clerk org id** (mono, with a
     copy button only if the lib has one; else selectable text), created / profile completed / archived
     dates, trial ends at (read-only, informational).
  2. **Review state**: derived `state` badge, and the **review history**: every `status_request` with
     `subject = partner` newest first: status badge, sent/decided dates, reviewer name, review notes; each
     links to `/sites/rpn/requests/[id]/`. An open request shows a "Review now" button link.
  3. **Listings**: compact table of this partner's listings (all statuses, newest first, max 100 from the
     same response; beyond that a link "See all in Listings" → `/sites/rpn/listings/?partner=<id>`).
     Columns: name (link to listing detail), type, lifecycle/status badge, strategy, area.
- No actions (approve/reject live on the request page). 404 → "This company doesn't exist."

### 1.5 Listings directory `/sites/rpn/listings/` (moderator)

- URL: `?type=&status=&strategy=&escapia=&area=&partner=&q=&sort=&cursor=` (that order).
  `type` ∈ ListingType | `""`; `status` ∈ ListingStatus | `""`; `strategy` ∈ `self_managed |
  oceano_managed | ""`; `escapia` ∈ `not_applicable | pending | linked | link_failed | ""`
  (`link_failed` = pending with `escapiaLinkFailedUnitId` set); `area` = area **slug** or `none`
  (listings without an area) or `""`; `partner` = partner uuid or `""` (shown as a removable chip
  "Company: Casa Sol" when set); `sort` ∈ `newest` (default, `createdAt desc`) | `oldest` | `name`.
  `strategy`/`escapia` only make sense for properties: the form disables them unless `type` is
  `property` or empty, and the API ignores them for other types (it filters `type = property` when either
  is set).
- Filters UI: `<Form method="get">` toolbar: `Select` type, status, strategy, Escapia, area (options
  from `GET /admin/areas`, §2.7, active first then inactive marked "(inactive)"), search `Input`, a
  submit button "Apply" and a "Clear" link. No JS needed; client enhancement only if trivial.
- API: `GET /admin/listings` (§2.5).
- Columns: **Listing** (name link + slug muted; `draft-…` placeholder slugs shown as "no public URL
  yet") · **Company** (link to partner detail; hidden below `md`) · **Type** (hidden below `sm`) ·
  **State** (lifecycle label for properties via `LISTING_STATES`, else `ListingStatus` label; Escapia
  badge via the existing `EscapiaStatus` component when oceano-managed) · **Area** (hidden below `lg`) ·
  **Updated** (hidden below `lg`).
- Empty: "No listings match these filters."

### 1.6 Listing detail `/sites/rpn/listings/[id]/` (moderator, read-only — D2)

- API: `GET /admin/listings/:id` (§2.6).
- Sections:
  1. **Header**: name, type, lifecycle/status badge, company link, and the public path when live
     (`/<module>/<slug>`, `publicPath` from the API) shown as text. It is not a link: the RPN API has no
     public-origin env var and this plan adds none. A later phase can add `RPN_PUBLIC_ORIGIN` to
     oceano-admin to turn it into a link.
  2. **Status & lifecycle**: `status`, `publishedAt` (first approval), `createdAt`/`updatedAt`; for
     properties: strategy, `strategyChangedAt`, Escapia status, unit id, synced at, assignee + claimed at,
     last link failure; link "Open in Escapia keying" → `/sites/rpn/escapia/[listingId]/` while pending.
  3. **Facts**: address, city, area, lat/lng, contact phone/WhatsApp/email, price from (cents + currency
     + unit) or price band, rating avg/count, content locale; for properties bedrooms, bathrooms,
     max occupancy, house rules (laid out like `RequestSnapshot`'s rules block; reuse its pieces if they
     can take the shape, else raw JSON fallback).
  4. **Images**: grid of thumbnails (`<img loading="lazy">`, alt text, cover marker, sort order), max 50.
     Expired presigned URLs just break after 15 min: a "Reload images" link re-runs the loader.
  5. **Review requests**: every `status_request` for this listing, newest first (status, dates,
     reviewer, notes), each linking to `/sites/rpn/requests/[id]/`.
  6. **Intake history**: every `property_intake` (id, submitted at, submitted by Clerk user id), newest
     first; the latest one is what the Escapia keying view lays out. No payload view here beyond a
     collapsed `<details>` with the JSON (the request page already lays out snapshots).
- No actions in phase A. 404 → "This listing doesn't exist."

### 1.7 Inquiries `/sites/rpn/inquiries/` and `/sites/rpn/inquiries/[id]/` (moderator, read-only)

- URL: `?status=&listing=&q=&cursor=` (that order). `status` ∈ `pending | viewed | responded | closed |
  ""` (pills); `listing` = listing uuid (chip, set from listing detail's "Inquiries" link); `q` searches
  guest name / email. Newest first only.
- API: `GET /admin/inquiries`, `GET /admin/inquiries/:id` (§2.8).
- List columns: **Guest** (name, email muted; link to detail) · **Listing** (link to listing detail;
  company muted; hidden below `md`) · **Dates** (check-in → check-out, party size; hidden below `lg`) ·
  **Status** badge · **Received** (`createdAt`).
- Detail: guest name, email, phone, registered (guest has a Clerk user) yes/no, message (pre-wrapped
  text, never HTML), dates, party size, status, responded at, listing + company links.
- Staff see guest PII here (RPN 10: moderators read inquiries); the screen is `noindex` like the rest of
  the app and nothing is cached client side beyond Qwik's loader data.
- Empty: "No inquiries yet." (the public inquiry form may not be live yet: say so in muted text when the
  unfiltered list is empty).

### 1.8 Subscription plans `/sites/rpn/plans/` (**admin only**)

- Route `onRequest`: if `!rpnIsAdmin(siteRoleOf(ev,"rpn"))` → render the existing `Forbidden`-style 403
  ("Only RockyPoint.net admins can edit plans."), status 403. Loaders return empty for non-admins.
- API: `GET /admin/plans`, `PATCH /admin/plans/:id` (§2.9).
- Table (no pagination; ≤ ~12 rows): **Plan** (`displayName`, `name` · `billingCycle` muted) ·
  **Price** (`formatCents`, "Free" at 0) · **Features** (badges: weight N, landing slot, map priority,
  badge, analytics, slots/category) · **Limits** (max listings, trial days; read-only) · **Stripe**
  ("attached" / "not attached") · **Active** badge · **Subscriptions** (count using it; hidden below
  `md`) · row action **Edit**.
- Edit `Dialog` + `<Form>` (crud pattern §4), keyed on the plan id: `displayName` (1–60), Spanish display
  name `displayNameEs` (0–60, blank = remove the human translation), `priceUsd` as a decimal input
  converted **server side** to integer cents (`Math.round(x * 100)`, 0–1,000,000.00; disabled with a
  description "Price is set in Stripe for this plan" when `stripePriceId` is set), `appearanceWeight`
  (int 0–100), checkboxes `landingPageSlot`, `mapPriority`, `listingBadge`, `analyticsEnabled`,
  `maxSlotsPerCategory` (blank = unlimited, else 1–100), `isActive` checkbox (disabled for `trial` and
  `basic` with a description). Hidden `id` and `updatedAt` (optimistic concurrency, §2.9).
- Action `useUpdatePlan` = `rpnAdminWrite` → `PATCH`; only changed fields are sent (diff computed in
  the action against hidden originals, or send all editable fields: the API treats it as a full patch
  of editable fields; pick "send all" for simplicity). Toast "Plan updated. The public pricing page
  refreshes within a few minutes." Field errors from zod; 409 `stale_plan` → "Someone else changed this
  plan. Reload and try again."
- Never a delete or create control.

### Error copy to add (`RPN_ERROR_CODES`)

`admin_only` "Only RockyPoint.net admins can do this.", `partner_not_found`, `listing_not_found`,
`inquiry_not_found`, `plan_not_found`, `stale_plan`, `price_managed_by_stripe` "This plan's price is set
in Stripe. Change it there (billing setup).", `plan_required` "Trial and Basic must stay active: every
new listing is put on one of them.", `invalid_cursor` "That page link is no longer valid. Start from the
first page."

## 2. RPN admin API contract (new endpoints)

All under `/api/v1/admin/*`, `@UseGuards(StaffGuard)` (site token `aud site:rpn`), JSON, dates ISO 8601
strings, money integer cents, ids uuid v4 (`ParseUUIDPipe({ version: '4' })` → 400). Queries and bodies
are zod schemas in a new shared entry **`@repo/shared/admin`** (`packages/shared/src/admin/*.ts`,
exported like `review`), validated with the existing `ZodValidationPipe` (→ 400 with the zod issues).
Response types are **zod schemas too** (`z.infer` types), so OpenAPI (§3) can be generated from them.
Common errors on every route: 401 `missing_token` / `invalid_token`, 503 `staff_auth_unconfigured`,
403 `staff_email_conflict`, 429 (throttler). Reads are not throttled beyond the global limit; writes use
`@Throttle({ default: { limit: 60, ttl: 60_000 } })` like the existing ones.

### 2.1 Role guard (new, `staff-auth/staff-roles.ts`)

`@StaffRoles('admin')` (SetMetadata) + `StaffRolesGuard` (reads `req.staff.role`, set by `StaffGuard`;
must run after it: `@UseGuards(StaffGuard, StaffRolesGuard)`). Missing role → **403 `admin_only`**.
Unit test + e2e with a moderator token. Only the plan routes use it in phase A.

### Pagination (all lists below)

`limit`: int 1–100, default **25**. `cursor`: the `id` of the last row of the previous page. A value
that is not a uuid, or a uuid with no row, → 400 `invalid_cursor` (the service checks that the row
exists before the paged query, because Prisma's cursor needs a real row). Response `{ items: T[], nextCursor: string | null }`. Order always ends
with `id` in the same direction as the sort key, so ties are stable (as `review.service.ts` does).

### 2.2 `GET /admin/overview` — moderator

No params. Response:

```json
{
  "reviews": { "open": 4, "openPartners": 1, "openListings": 3, "oldestOpenAt": "2026-12-01T10:00:00.000Z" },
  "escapia": { "pending": 2, "unclaimed": 1, "linkFailed": 0 },
  "listings": {
    "byStatus": { "draft": 10, "pending_review": 3, "approved": 21, "rejected": 2, "archived": 1 },
    "approvedByType": { "property": 15, "restaurant": 4, "leisure": 2, "event": 0, "attraction": 0 },
    "live": 19,
    "publicNow": 0
  },
  "partners": { "profile_incomplete": 5, "in_review": 1, "rejected": 0, "approved": 12, "archived": 0 },
  "inquiries": { "pending": 0, "last30Days": 0 },
  "generatedAt": "2026-12-08T18:00:00.000Z"
}
```

- `live` = approved listings whose partner is `active` and not archived and that are visible by the
  property rule (non-property, self-managed, or Escapia `linked`). `publicNow` = `SELECT count(*) FROM
  public_listings` (`$queryRaw`; the view also needs a `listing_subscriptions` row). Both exposed so the
  gap is visible until billing lands.
- `partners`: derived state per `derivePartnerOnboardingState` in SQL: `archived_at IS NOT NULL` →
  archived; `active` → approved; `profile_completed_at IS NULL` → profile_incomplete; latest partner
  status_request `rejected` → rejected; else in_review. One `$queryRaw` with a `LATERAL` latest-request
  join and `GROUP BY` (the derivation lives in one SQL helper reused by §2.3, unit-tested against the TS
  function on fixtures).
- Implementation: `Promise.all` of `count`/`groupBy` queries; cached in memory 30 s (overview is cheap
  anyway; the cache only absorbs reload bursts).

### 2.3 `GET /admin/partners` — moderator

Query (`adminPartnersQuerySchema`): `state?` (`profile_incomplete|in_review|rejected|approved|archived`),
`q?` (trimmed string 2–100), `sort` (`newest|oldest|name`, default `newest`), `limit`, `cursor`.

- `q`: `ILIKE %q%` (Prisma `contains`, `mode: 'insensitive'`) on `company_name`, `legal_name`,
  `contact_email`, and exact match on `tax_id` (normalised upper, no spaces/hyphens) and `clerk_org_id`.
  No index needed at RPN's scale (hundreds of partners); revisit with `pg_trgm` if it grows.
- `state` → WHERE using the same derivation as §2.2 (approved/archived/profile_incomplete are column
  predicates; rejected/in_review need the latest partner request: `EXISTS`/`NOT EXISTS` on
  `status_requests` latest row via `LATERAL`, or Prisma `statusRequests: { some/none }` on the latest
  row id resolved in a subquery; the service picks `$queryRaw` for ids + Prisma `findMany` for rows).
- Sort: `newest` = `created_at desc, id desc`; `oldest` = asc; `name` = `company_name asc, id asc`.

Response item (`AdminPartnerListItem`):

```json
{
  "id": "uuid", "companyName": "Casa Sol", "legalName": "Casa Sol SA de CV",
  "contactEmail": "a@b.mx", "state": "approved",
  "listingCounts": { "total": 5, "live": 3, "inReview": 1 },
  "createdAt": "…", "profileCompletedAt": "…" , "archivedAt": null
}
```

Errors: 400 (bad query, `invalid_cursor`).

### 2.4 `GET /admin/partners/:id` — moderator

Response (`AdminPartnerDetail`):

```json
{
  "id": "uuid", "clerkOrgId": "org_…", "companyName": "…", "legalName": "…", "taxId": "…",
  "contactEmail": "…", "contactPhone": "…", "website": "…",
  "logoUrl": "https://…presigned… | null",
  "state": "in_review", "active": false,
  "createdAt": "…", "updatedAt": "…", "profileCompletedAt": "…", "archivedAt": null,
  "trialEndsAt": null,
  "reviewHistory": [
    { "id": "uuid", "status": "rejected", "previousStatus": "profile_incomplete",
      "createdAt": "…", "reviewedAt": "…", "reviewNotes": "…",
      "reviewer": { "id": "uuid", "name": "…", "email": "…" } }
  ],
  "listings": [
    { "id": "uuid", "name": "…", "slug": "…", "type": "property", "status": "approved",
      "lifecycle": "live_self_managed", "area": { "slug": "las-conchas", "name": "Las Conchas" },
      "createdAt": "…" }
  ],
  "listingsTruncated": false
}
```

`reviewHistory`: all partner-subject requests, newest first. `listings`: newest first, max 100,
`listingsTruncated` true if more. `lifecycle` null for non-property listings (as in
`StatusRequestDetail.listingState`). `stripeCustomerId` is **not** returned in phase A. Errors: 400 (bad
uuid), 404 `partner_not_found`.

### 2.5 `GET /admin/listings` — moderator

Query (`adminListingsQuerySchema`): `type?` (ListingType), `status?` (ListingStatus), `strategy?`
(`self_managed|oceano_managed`), `escapia?` (`not_applicable|pending|linked|link_failed`), `area?`
(slug string ≤ 100, or the literal `none`), `partnerId?` (uuid), `q?` (2–100), `sort`
(`newest|oldest|name`, default `newest`), `limit`, `cursor`.

- `strategy`/`escapia` imply `type = property` (joins `properties`). `link_failed` =
  `escapia_status = 'pending' AND escapia_link_failed_unit_id IS NOT NULL`.
- `area` unknown slug → empty page (not an error). `q`: `ILIKE` on `name` and `slug`.
- Uses `listings_type_status_idx`, `listings_partner_id_idx`, `listings_area_id_idx`.

Response item (`AdminListingListItem`):

```json
{
  "id": "uuid", "name": "…", "slug": "…", "type": "property", "status": "approved",
  "lifecycle": "pending_escapia_onboarding",
  "property": { "strategy": "oceano_managed", "escapiaStatus": "pending", "linkFailed": false } ,
  "partner": { "id": "uuid", "companyName": "…" },
  "area": { "slug": "…", "name": "…" },
  "publishedAt": "…", "createdAt": "…", "updatedAt": "…"
}
```

`property` null for non-property types; `area` null when unassigned. Errors: 400.

### 2.6 `GET /admin/listings/:id` — moderator

Response (`AdminListingDetail`) = list item fields plus:

```json
{
  "description": "…", "contentLocale": "es",
  "address": "…", "city": "…", "country": "MX", "lat": 31.3, "lng": -113.5,
  "contact": { "phone": "…", "whatsapp": "…", "email": "…" },
  "price": { "fromCents": 12000, "currency": "USD", "unit": "night", "band": null },
  "rating": { "avg": 4.5, "count": 12 },
  "publicPath": "/hotels/casa-sol | null",
  "property": {
    "strategy": "oceano_managed", "strategyChangedAt": null,
    "escapiaStatus": "pending", "escapiaUnitId": null, "escapiaSyncedAt": null,
    "assignee": { "id": "uuid", "name": "…", "email": "…" }, "assignedAt": "…",
    "linkFailure": { "escapiaUnitId": "U1", "failedAt": "…" },
    "bedrooms": 3, "bathrooms": 2, "maxOccupancy": 8, "houseRules": { "schemaVersion": 1 }
  },
  "images": [
    { "id": "uuid", "url": "https://…presigned or external…", "width": 1600, "height": 1067,
      "altText": "…", "isCover": true, "sortOrder": 0 }
  ],
  "reviewRequests": [ { "id": "uuid", "status": "approved", "previousStatus": "draft", "createdAt": "…",
                        "reviewedAt": "…", "reviewNotes": null, "reviewer": { "id": "…", "name": "…", "email": "…" } } ],
  "intakes": [ { "id": "uuid", "submittedAt": "…", "submittedByClerkUserId": "user_…", "payload": {} } ],
  "inquiryCount": 0
}
```

- `ratingAvg` Decimal → `Number()`. `publicPath` = `/{LISTING_TYPE_MODULE[type]}/{slug}` (the
  `@repo/shared/review` map) only when the listing is `live` by the rule in §2.2, else null. A path, not
  a URL: the API has no public web origin configured (only `WEB_INTERNAL_URL`).
- Images: max 50 by `sortOrder`; `url` = `presignDownload(storageKey, 900)` or `externalUrl`.
- `intakes`: newest first, max 20; `payload` included (staff need it for disputes, RPN 08).
- Errors: 400, 404 `listing_not_found`.

### 2.7 `GET /admin/areas` — moderator

No params. `{ items: [{ id, slug, name, city, isActive, sortOrder, listingCount }] }`, ordered
`isActive desc, sortOrder, name`. (Area editing is out of scope; see phase B list.)

### 2.8 `GET /admin/inquiries`, `GET /admin/inquiries/:id` — moderator (read-only)

Query: `status?` (`pending|viewed|responded|closed`), `listingId?` (uuid), `q?` (2–100: `ILIKE` on
guest name and email), `limit`, `cursor`. Order `created_at desc, id desc` (`inquiries_status_created_at_idx`
/ `inquiries_listing_id_created_at_idx`).

List item:

```json
{ "id": "uuid", "status": "pending", "createdAt": "…", "guestName": "…", "guestEmail": "…",
  "checkinDate": "2027-01-10", "checkoutDate": "2027-01-14", "partySize": 4,
  "listing": { "id": "uuid", "name": "…", "type": "property" },
  "partner": { "id": "uuid", "companyName": "…" } }
```

Detail adds `guestPhone`, `message`, `respondedAt`, `updatedAt`, `registeredGuest` (boolean:
`guest.clerkUserId != null`). Dates (`@db.Date`) are `YYYY-MM-DD`. Errors: 400, 404 `inquiry_not_found`.
No writes: staff never change an inquiry's status (that is the partner's inbox).

### 2.9 `GET /admin/plans`, `PATCH /admin/plans/:id` — **admin** (`@StaffRoles('admin')`)

`GET` → `{ items: AdminPlan[] }`, all rows including inactive and `trial`, ordered
`appearanceWeight, name, billingCycle`:

```json
{ "id": "uuid", "name": "pro", "billingCycle": "monthly", "displayName": "Pro",
  "displayNameEs": "Pro", "priceUsdCents": 4900, "stripePriceAttached": false,
  "appearanceWeight": 40, "landingPageSlot": false, "mapPriority": true, "listingBadge": true,
  "analyticsEnabled": true, "maxSlotsPerCategory": null, "trialDays": 30, "maxListings": null,
  "isActive": true, "subscriptionCount": 0, "updatedAt": "…" }
```

(`stripePriceId` itself is not returned: a boolean is enough for the UI.)

`PATCH` body (`adminPlanUpdateSchema`, `.strict()`, every field optional, at least one besides
`expectedUpdatedAt`):

| Field | Rule |
|---|---|
| `expectedUpdatedAt` | **required**, ISO string or null; must equal the row's `updatedAt` (null when never updated), else **409 `stale_plan`** |
| `displayName` | trimmed 1–60 |
| `displayNameEs` | trimmed 0–60; `""` removes `translations.es.displayName`; else writes the leaf `{ value, source: "human", stale: false }` (shape per the translations CHECK) |
| `priceUsdCents` | int 0–100,000,000; **409 `price_managed_by_stripe`** if the row has a `stripePriceId` and the value differs |
| `appearanceWeight` | int 0–100 |
| `landingPageSlot`, `mapPriority`, `listingBadge`, `analyticsEnabled` | boolean |
| `maxSlotsPerCategory` | int 1–100 or null |
| `isActive` | boolean; `false` on `name ∈ {trial, basic}` → **409 `plan_required`** |

Response 200 = the updated `AdminPlan`. Errors: 400 (validation), 403 `admin_only`, 404
`plan_not_found`, 409 as above. Writes in one transaction with `SELECT … FOR UPDATE` for the
`expectedUpdatedAt` check. After commit: clear the `GET /plans` cache entry (inject `CACHE_MANAGER`,
delete the key the `CacheInterceptor` uses) and enqueue `revalidate-web` with `{ tags: ["plans"] }`
(job id `revalidate-web-plans-{planId}-{epochMs}`). Audit: no table exists (D9): log a structured
`Logger.log` line `{ event: "plan.updated", staffId, planId, before, after }` (changed fields only);
an audit table is phase B (B8).

## 3. OpenAPI for `/api/v1/admin/*`

`@nestjs/swagger` is in `apps/api/package.json` but not wired. Goal: a machine-readable contract this
module is checked against.

1. **Generation from zod.** Contracts are zod 4 (`@repo/shared/review`, `@repo/shared/admin`). Add a
   small `apps/api/src/common/openapi/zod-openapi.ts`: `z.toJSONSchema(schema, { target: "openapi-3.0" })`
   registered as `components.schemas` under the schema's export name, plus decorators
   `@ApiZodQuery(schema)`, `@ApiZodBody(schema)`, `@ApiZodResponse(status, schema)` built on
   `ApiQuery`/`ApiBody`/`ApiResponse` with `schema: { $ref }`. No `class-validator` DTO classes.
2. **Response schemas for existing endpoints.** `ReviewQueuePage`, `StatusRequestDetail`,
   `EscapiaQueuePage`, `EscapiaKeyingDetail`, `EscapiaQueueItem` are TS interfaces today; add zod
   mirrors in `@repo/shared/review` (`reviewQueuePageSchema`, …) with a type-level test that each
   interface and `z.infer` are mutually assignable (`expectTypeOf`), so they can't drift.
3. **Document builder** (`apps/api/src/openapi.ts`): `DocumentBuilder().setTitle("RockyPoint.net admin
   API").setVersion("1").addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT",
   description: "oceano-core site token, aud site:rpn" })`, `SwaggerModule.createDocument(app, config,
   { include: [AdminModule] })`, every admin controller tagged (`@ApiTags("admin")`) and
   `@ApiBearerAuth()`; role in each operation's description (`x-rpn-role: moderator|admin` extension).
   Error responses documented as `{ message: "<code>", statusCode, error }` with the codes listed per
   route.
4. **Where it is served.** `GET /api/v1/admin/openapi.json`, **behind `StaffGuard`** (a tiny controller
   in `AdminModule` returning the document built once at bootstrap), so it is no more public than the
   endpoints. No Swagger UI in production. A script `bun run openapi:admin` (apps/api) writes
   `apps/api/openapi/admin.json` (committed); CI fails if the committed file differs from a fresh
   generation (`git diff --exit-code`), the same way `env:check` guards `.env.example`.
5. **oceano-admin side.** Copy `admin.json` into `oceano-admin/docs/contracts/rpn-admin.openapi.json`
   when the contract changes, and add a vitest `src/features/rpn/contract.openapi.test.ts` that loads it
   and checks every route listed in `contract.ts`'s header exists with the same method, and that the
   local query zod schemas accept the documented enum values (cheap drift alarm; no codegen).

## 4. Phase B (billing-dependent; do NOT build in phase A)

Blocked on the partner portal/billing work on rockypoint-net `dev`
(`.claude/plans/partner-portal-management.md`: Foundation M1–M7, Billing slice).

| # | Feature | Needs |
|---|---------|-------|
| B1 | Listing subscription panel on listing detail (plan, status, trial/paid trial, grace, Stripe ids) and plan column/filter on listings | M3 + Billing API |
| B2 | **Manual tier override** (admin): change a listing's plan without Stripe | Billing model decision (D-PP*), RP001 cap trigger handling |
| B3 | Elite slots admin (who holds which category, release) | M4 |
| B4 | Invoices per partner, `payment_invoices` | Billing webhooks |
| B5 | Refunds / credits (admin) | Stripe client (F5) |
| B6 | Staff archive / unarchive / unpublish with reason (+ notify partner, revalidate) | M1 (`archived_at`, `status_before_archive`), `paid_subscription_active` rule; a reason column or the change-request table |
| B7 | Change requests queue for oceano-managed listings (RPN 08 "request a content change") | M2 `listing_change_requests` |
| B8 | Staff internal notes on partners/listings; plan-edit audit table | New table (schema change) |
| B9 | Plan columns `stripePriceId`, `trialDays`, `maxListings` editing; creating plans | Billing/Stripe sync rules |
| B10 | Partner `stripeCustomerId` + Stripe dashboard link on partner detail | F5 |
| B11 | Areas editor (staff own area rows per schema comment) | Not billing, but out of the asked scope: next phase |
| B12 | Staff directory view (RPN `staff` rows) | Not needed: oceano-core `/access` is the authority |

## 5. Implementation order (slices)

1. **RPN API A1** (rockypoint-net `dev`, nestjs-api-expert): `StaffRolesGuard`; `@repo/shared/admin`
   schemas; `AdminOverviewService` + `AdminDirectoryService` (partners, listings, areas, inquiries) +
   `AdminPlansService`; controllers `admin-overview`, `admin-directory`, `admin-plans`; e2e specs.
   Commit per controller.
2. **RPN API A2**: OpenAPI (§3), zod mirrors of the review/escapia responses, `openapi:admin` script +
   CI check, committed `openapi/admin.json`.
3. **oceano-admin A3** (module-builder): contract/query/labels/errors additions + tests; route move
   (reviews + 301); nav; overview.
4. **oceano-admin A4**: partners list + detail.
5. **oceano-admin A5**: listings list + detail; inquiries list + detail.
6. **oceano-admin A6**: plans editor (admin), `rpnAdminWrite`, `rpnIsAdmin`.
7. **oceano-admin A7**: OpenAPI drift test; update `multi-site-admin.md` ("As built" routes list) and
   this plan's status.

oceano-admin screens can be built before A1 is deployed (contract from this doc), but can only be
checked end to end against a local RPN API.

## 6. Test plan

**RPN API (jest, `apps/api/test/*.e2e-spec.ts`, real Postgres test DB, site tokens from
`test/site-tokens.ts`):**

- `staff-roles`: moderator token → 403 `admin_only` on `GET/PATCH /admin/plans`; admin → 200; no token →
  401; unit test of the guard with a fake `req.staff`.
- `admin-overview.e2e-spec.ts`: fixtures for every partner state and listing status/strategy/escapia
  combination; counts match; derived partner state in SQL equals `derivePartnerOnboardingState` for each
  fixture.
- `admin-directory.e2e-spec.ts`: each filter alone and combined; `strategy`/`escapia` imply property;
  `link_failed`; `area=none`; `q` case-insensitive on each field, RFC normalisation; each sort; keyset
  paging walks all rows exactly once across pages with ties on `created_at`; bad cursor → 400
  `invalid_cursor`; `limit` 0/101 → 400; detail 404s; images return presigned URLs (fake storage);
  `lifecycle` null for non-property; `publicPath` only when live.
- `admin-plans.e2e-spec.ts`: update each field; `displayNameEs` writes a valid translations leaf (DB
  CHECK passes) and `""` removes it; `price_managed_by_stripe`; `plan_required` for trial/basic;
  `stale_plan` on a wrong `expectedUpdatedAt`; unknown field → 400 (`.strict()`); revalidate job enqueued
  with tag `plans` (fake queue); `GET /plans` cache cleared.
- OpenAPI: generation test asserts every `/admin/*` route is in the document with a bearer security
  requirement; CI diff check.

**oceano-admin (vitest, pure server-side parts; no browser sign-in possible: Entra credentials are never
entered by agents):**

- `query.test.ts`: every new query schema: defaults, unknown values dropped, uuid cursor/partner/listing
  lowercased, `q` trimmed and length-bounded; `…Href` canonical order and default omission; `…ApiQuery`
  mapping (`partner` → `partnerId`, empty → undefined, `limit` 25); review-queue href now
  `/sites/rpn/reviews/`; legacy redirect target builder (`/sites/rpn/?status=x` →
  `/sites/rpn/reviews/?status=x`).
- `contract.test.ts`: plan edit input: decimal dollars → integer cents server side (`"12.5"` → 1250,
  `"0"` → 0; more than 2 decimals, negatives or > 1,000,000 → field error), blank
  `maxSlotsPerCategory` → null, checkbox coercion (absent → false), `displayNameEs` blank → `""`.
- `actions.server.test.ts` with `rpnCall` mocked (`vi.mock("~/lib/backends/rpn.server")`):
  `rpnAdminWrite` fails 403 `admin_only` for `moderator` and never calls the API; passes for `admin` and
  `owner`; `rpnWrite` keeps the API status; error codes map to the new sentences.
- Loader mapping helpers (extract the pure parts: e.g. `overviewCards(overview)` → card list with hrefs,
  `listingStateLabel(item)`): unit-tested on fixture JSON copied from §2.
- `rpnIsAdmin`: owner/admin true, moderator/null false.
- OpenAPI drift test (A7).
- `pnpm build.types`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

**Manual (once a session is available, by a human):** each route at 375 / 768 / 1280 px, light and dark;
filters reproduce from a pasted URL; back/forward; moderator sees no Plans pill and gets 403 on
`/sites/rpn/plans/`; old `/sites/rpn/?status=approved` lands on Reviews (301).
