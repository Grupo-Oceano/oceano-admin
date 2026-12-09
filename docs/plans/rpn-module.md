# Plan: RockyPoint.net module, phase A (staff screens without partner billing)

Status: **A1 (RPN admin API) built** on rockypoint-net branch `feat/rpn-admin-api-phase-a` (from `dev`,
not merged; see [As built](#8-as-built-a1-rpn-admin-api) for the deviations from this contract). A2–A6
(oceano-admin screens) not started. Planned 2026-12-08; revised the same day after review, see
[Review notes](#7-review-notes). Contract doc:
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
| D1 | **Role gating:** `moderator` = everything read-only in this plan plus the existing review/Escapia actions; `admin` = same + the plans editor. BFF helper `rpnIsAdmin(role)` = `role === "admin" \|\| role === "owner"` (`siteRoleOf` returns `owner` for owners; in the site token oceano-core puts `roles[0]` of the site's `['admin','moderator']`, so owners carry `admin`). RPN API enforces with a new `@StaffRoles('admin')` + `StaffRolesGuard` (403 `admin_only`). Admin-only loaders and `rpnAdminWrite` gate with exactly `rpnIsAdmin(siteRoleOf(ev, "rpn"))`. | RPN 10 matrix. The BFF check is UX + defence in depth; the RPN API is the boundary. |
| D2 | **Listing actions are read-only in phase A.** No staff unpublish/archive. | RPN 08 defines no staff unpublish. Archiving correctly needs `listings.archived_at` / `status_before_archive` (partner-portal **M1**), the `paid_subscription_active` rule and the plan-cap trigger on unarchive: all part of the billing/portal run. Writing `status = 'archived'` now without M1 would break M1's CHECK backfill assumptions. Moved to phase B (B6). |
| D3 | **No staff "internal notes" on partners.** Partner detail shows the review notes history (`status_requests.review_notes`) instead. | Free-form staff notes need a new column/table (schema change, not allowed). Phase B candidate (B8). |
| D4 | **Pagination: keyset, same as `/admin/review-queue`.** `?limit=` (1–100, default 25 for new endpoints) + opaque `cursor` = the last row's `id`; response `{ items, nextCursor }`; Prisma `cursor: { id }, skip: 1, take: limit + 1`, `orderBy: [<sort key>, { id }]`. UI: "Back to first page" / "Next page" links, like the review queue. No totals on lists; totals live on the overview. | Consistency with the existing endpoint and screens; stable under inserts. |
| D5 | **Plans editor edits only safe columns** (`displayName`, `translations.es.displayName` labelled as not yet public, `priceUsdCents` for paid tiers while no Stripe price is attached, the four presentation flags + `analyticsEnabled`, `isActive`). Never create or delete. `name`, `billingCycle`, `stripePriceId`, `trialDays`, `maxListings` and **`maxSlotsPerCategory`** stay read-only in phase A. The price of `trial` and `basic` is locked at 0 (409 `plan_price_fixed`). | `name`+`billingCycle` is the plan's identity (unique, referenced by the trial/basic registration logic). Stripe Prices are immutable: changing `priceUsdCents` on a plan with a `stripePriceId` would desync RPN from Stripe (409 `price_managed_by_stripe`). Trial and basic are free by schema (0 cents, no Stripe price) and nothing bills them. `trialDays`/`maxListings` drive the trial window and the DB cap trigger; `maxSlotsPerCategory` is the Elite slot cap the billing run enforces (`billing/elite-slots.ts`, M4): lowering it below the slots already held overcommits a billed resource (phase B, B3/B9). |
| D6 | **The overview replaces the review queue at `/sites/rpn/`**; the review queue moves to `/sites/rpn/reviews/`. Old review URLs (`/sites/rpn/?status=…`, `?subject=`, `?cursor=`) **301** to `/sites/rpn/reviews/?…` (same query). | A module home with counts was asked for; keeping old links (bookmarks, `returnTo`) working. |
| D7 | **Images** on listing detail come from the API as short-lived presigned GET URLs (`StorageService.presignDownload`, 15 min) or the stored `externalUrl`. oceano-admin renders a plain `<img>` (no imgproxy here). | Stored images are object keys; the admin has no imgproxy loader. Presigned URLs carry no RPN credential. |
| D8 | **RPN code stays in files the billing run doesn't own, and A1 starts after its Foundation slice is merged into rockypoint-net `dev`** (or works on its own branch and rebases onto Foundation before merging). New files: `apps/api/src/admin/admin-*.controller.ts`, `*.service.ts`, `apps/api/src/staff-auth/staff-roles.ts`, `staff-auth/staff-write-throttler.guard.ts`, and shared schemas in `packages/shared/src/review/admin-*.ts`, re-exported from `review/index.ts` (no new `@repo/shared/admin` entry: that needs an `exports` entry in `packages/shared/package.json`, which Foundation owns). Edits to existing files: `admin.module.ts` (providers/controllers; the billing run's optional staff slice also adds change-request providers there, so expect a small conflict) and the existing admin controllers (throttling, §2). No `apps/api/package.json`, `ci.yml`, `app.module.ts` or `onboarding-queue/**` edits (all Foundation-owned). | The billing run (`.claude/plans/partner-portal-management.md`, file-ownership table) edits `app.module.ts`, `schema.prisma`, `apps/api/package.json`, `packages/shared/package.json`, the onboarding-queue job contracts, `listings/**`, `partner/**` on rockypoint-net `dev`. "New files only" was not achievable; this keeps the overlap to one known file. |
| D9 | **No schema changes.** Every field below exists today. | Hard rule for this run. |
| D10 | **Two visibility words, used consistently.** **Live** = approved listing, company `active` and not archived, and non-property or self-managed or Escapia `linked` (the §2.2 rule, no subscription). **Public** = the listing's id is in the `public_listings` view (live **plus** a `listing_subscriptions` row not `paused`/`cancelled`, and after billing M5 not past grace). Every count, filter, `publicPath` and badge says which one it means; links from a count go to a filter that returns the same rows. | Today no listing has a subscription row, so "live" listings 404 publicly. A path shown for a non-public listing would be wrong, and staff will ask "why isn't it showing?". |
| D11 | **Throttling for admin routes is per staff member, not per IP.** `AppThrottlerGuard.shouldSkip` skips requests without `CF-Connecting-IP`: if the BFF reaches `api(-staging).rockypoint.net` through Cloudflare, every staff member shares the BFF's IP bucket (120/min global, 60/min writes) and the new screens would hit 429s; if it doesn't, nothing is limited. Either way: `@SkipThrottle()` on every admin controller (existing review/Escapia ones too), and a new `StaffWriteThrottlerGuard` (`staff-auth/staff-write-throttler.guard.ts`, runs after `StaffGuard`, keyed `staff:{req.staff.id}`, 60 writes/min, uses the injected `ThrottlerStorage`; not a `ThrottlerGuard` subclass, so `@SkipThrottle` metadata doesn't turn it off) on every admin write route. | Makes the limit independent of how the BFF is routed, and keeps one staff member's burst from blocking the others. No `app.module.ts` change (no new named throttler). |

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
  (header comment lists every route), copied from `@repo/shared/review` `admin-*.ts` (no cross-repo
  dependency, as today; this local copy is the contract for phase A, no OpenAPI). Error codes added to
  `RPN_ERROR_CODES`.
- Admin-only screens and actions: loaders and `rpnAdminWrite` gate with exactly
  `rpnIsAdmin(siteRoleOf(ev, "rpn"))`. Optional (in `rpnCall`): on a 403 `admin_only` from the API, drop
  the cached site token and retry once, as for 401, so a freshly promoted admin doesn't keep a moderator
  token for up to ~9 minutes.

### Module nav (`layout.tsx`)

Pills, in order: **Overview** `/sites/rpn/` · **Reviews** `/sites/rpn/reviews/` · **Escapia**
`/sites/rpn/escapia/` · **Partners** `/sites/rpn/partners/` · **Listings** `/sites/rpn/listings/` ·
**Inquiries** `/sites/rpn/inquiries/` · **Plans** `/sites/rpn/plans/` (**rendered only when
`rpnIsAdmin(role)`**; the route also refuses non-admins, see 1.8). Seven pills overflow on phones: the
`<nav>` becomes `overflow-x-auto` with `whitespace-nowrap` pills (no page-level sideways scroll; touch
targets stay ≥ 44 px). The header blurb changes to "Partner companies, listings and inquiries on
RockyPoint.net." `NavLink` already matches exactly (normalized `pathname === href`), so Overview is
only active on `/sites/rpn/`. The real gap: on detail pages (`/sites/rpn/partners/<id>/`,
`/listings/<id>/`, `/inquiries/<id>/`, `/requests/<id>/`, `/escapia/<id>/`) no pill is active. Shell
change (platform-steward territory, keep it to this): add a `match?: "exact" | "prefix"` prop to
`NavLink` (default `exact`); the section pills use `prefix`, Overview stays `exact`. Request detail
belongs to Reviews: its pill gets prefix-matching on `/sites/rpn/requests/` too (an extra
`alsoMatch` path list, or render Reviews active from the layout when the path starts with `requests/`;
pick the smaller change). Unit-test the matcher as a pure function.

### 1.1 Overview `/sites/rpn/` (moderator)

- Loader: `GET /admin/overview` (new, §2.2). No URL state. `onRequest`/`onGet` of this route: if the
  URL has `status`, `subject` or `cursor`, **301** to `/sites/rpn/reviews/` + the same query (D6).
- Layout: a grid of stat cards (`card()`; 2 columns on phones, 4 on desktop). Each card is a `Link`
  to a filtered list **whose rows match the count** (D10):
  - Open reviews: total, split companies / listings → `/sites/rpn/reviews/` (and `?subject=`).
    Oldest open request age ("oldest waiting 3 days").
  - Escapia keying: pending total, unclaimed → `/sites/rpn/escapia/` (`?assignee=unassigned`); with a
    failed link → `/sites/rpn/listings/?escapia=link_failed`.
  - Live listings: total and per type → `/sites/rpn/listings/?visibility=live` (`&type=…` per type);
    Public now → `/sites/rpn/listings/?visibility=public`.
  - Partners by state: `profile_incomplete`, `in_review`, `rejected`, `approved`, `archived` → each to
    `/sites/rpn/partners/?state=…`.
  - Inquiries: pending → `/sites/rpn/inquiries/?status=pending`; last 30 days as plain text (no
    date filter on the list, so no link that would claim to match).
- Warning `Alert` (tone warning) when `live - publicNow > 0`: "N live listings aren't public (no
  active subscription row yet). Billing setup fixes this." linking to
  `/sites/rpn/listings/?visibility=hidden`. (Today's known gap; partner-portal plan M6.)
- The card list is built by a pure `overviewCards(overview)` (label, count, href) so the count ↔ filter
  pairing is unit-tested.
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
  **Listings** ("3 live · 2 public · 1 in review · 5 total", hidden below `md`) · **Contact** (email, hidden below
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
  4. **Inquiries**: "See inquiries" link → `/sites/rpn/inquiries/?partner=<id>` (company-level support
     questions), with the count from the response.
- No actions (approve/reject live on the request page). 404 → "This company doesn't exist."

### 1.5 Listings directory `/sites/rpn/listings/` (moderator)

- URL: `?type=&status=&visibility=&strategy=&escapia=&area=&partner=&q=&sort=&cursor=` (that order).
  `type` ∈ ListingType | `""`; `status` ∈ ListingStatus | `""`; `visibility` ∈ `live | public |
  hidden | ""` (D10; `hidden` = live but not public); `strategy` ∈ `self_managed |
  oceano_managed | ""`; `escapia` ∈ `not_applicable | pending | linked | link_failed | ""`
  (`link_failed` = pending with `escapiaLinkFailedUnitId` set); `area` = area **slug** or `none`
  (listings without an area) or `""`; `partner` = partner uuid or `""` (shown as a removable chip
  "Company: Casa Sol" when set); `sort` ∈ `newest` (default, `createdAt desc`) | `oldest` | `name`.
  `strategy`/`escapia` only make sense for properties: the form disables them unless `type` is
  `property` or empty, and the API ignores them for other types (it filters `type = property` when either
  is set).
- `q` matches name/slug, or an Escapia unit id exactly (staff search by unit).
- Filters UI: `<Form method="get">` toolbar: `Select` type, status, visibility, strategy, Escapia, area (options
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
  1. **Header**: name, type, lifecycle/status badge, company link, and the public path when the
     listing is **public** (in `public_listings`, D10; `publicPath` from the API) shown as text. It is
     not a link: the RPN API has no public-origin env var and this plan adds none. A later phase can add
     `RPN_PUBLIC_ORIGIN` to oceano-admin to turn it into a link. If there is an open review request for
     this listing, a "Review now" button links to `/sites/rpn/requests/[id]/` (as on partner detail).
  2. **Visibility checklist** ("Why isn't it showing?"): one row per condition of the view, each a
     pass/fail `Badge` from `visibility` in the API: listing approved · company active · company not
     archived · property self-managed or Escapia linked (n/a for other types) · subscription row present
     and not paused/cancelled. Summary line: Public / Live but not public / Not live.
  3. **Status & lifecycle**: `status`, `publishedAt` (first approval), `createdAt`/`updatedAt`; for
     properties: strategy, `strategyChangedAt`, Escapia status, unit id, synced at, assignee + claimed at,
     last link failure; link "Open in Escapia keying" → `/sites/rpn/escapia/[listingId]/` only while
     the listing is in that queue (`status = approved`, oceano-managed, Escapia `pending`; otherwise the
     Escapia detail 404s `not_in_escapia_queue`).
  4. **Facts**: address, city, area, lat/lng, contact phone/WhatsApp/email, price from (cents + currency
     + unit) or price band, rating avg/count, content locale; for properties bedrooms, bathrooms,
     max occupancy, house rules (laid out like `RequestSnapshot`'s rules block; reuse its pieces if they
     can take the shape, else raw JSON fallback).
  5. **Images**: grid of thumbnails (`<img loading="lazy" referrerpolicy="no-referrer">`, alt text,
     cover marker, sort order), max 50. Images with `verified: false` (still under `uploads/`, removed by
     the bucket lifecycle rule within 24 h unless `verify-images` promotes them) get a warning badge
     "Unverified upload" and a dimmed frame, never shown as real photos. Expired presigned URLs just
     break after 15 min: a "Reload images" link re-runs the loader.
  6. **Review requests**: every `status_request` for this listing, newest first (status, dates,
     reviewer, notes), each linking to `/sites/rpn/requests/[id]/`.
  7. **Intake history**: every `property_intake` (id, submitted at, submitted by Clerk user id), newest
     first; the latest one is what the Escapia keying view lays out. Only the **latest** intake's payload
     comes in the response, shown in a collapsed `<details>` with the JSON (the request page already lays
     out snapshots).
  8. **Inquiries**: count + "See inquiries" → `/sites/rpn/inquiries/?listing=<id>`.
- No actions in phase A. 404 → "This listing doesn't exist."

### 1.7 Inquiries `/sites/rpn/inquiries/` and `/sites/rpn/inquiries/[id]/` (moderator, read-only)

- URL: `?status=&partner=&listing=&q=&cursor=` (that order). `status` ∈ `pending | viewed | responded |
  closed | ""` (pills); `partner` = partner uuid (chip, set from partner detail's "See inquiries" link);
  `listing` = listing uuid (chip, set from listing detail's "Inquiries" link); `q` searches guest name /
  email. Newest first only.
- `q` puts guest email/name in the URL, so in nginx access logs and browser history. Accepted for an
  internal staff tool; if that changes, switch to POST-then-redirect with a short-lived opaque token.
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

- Route `onRequest`: a new `requireSiteAdmin("rpn")` handler in `guard.server.ts` that calls
  `deny(ev, { reason: "site_admin_only", site })` when `!rpnIsAdmin(siteRoleOf(ev, "rpn"))` (generalised:
  site role `admin` or `owner`). Shell change (platform steward): add `"site_admin_only"` to
  `AccessDenied.reason` and its copy to `Forbidden.tsx` ("Only <site> admins can open this."). Note that
  `deny()` makes the module layout render `Forbidden` **in place of the whole module, nav included**;
  acceptable for a page moderators never see a pill for. Loaders also return empty for non-admins.
- API: `GET /admin/plans`, `PATCH /admin/plans/:id` (§2.9).
- Table (no pagination; ≤ ~12 rows, **rendered from whatever rows the API returns**: billing's M8
  deletes the `basic/yearly` row, so never assume a fixed row set): **Plan** (`displayName`, `name` ·
  `billingCycle` muted) · **Price** (`formatCents`, "Free" at 0) · **Features** (badges: weight N,
  landing slot, map priority, badge, analytics) · **Limits** (max listings, trial days, Elite slots per
  category; all read-only) · **Stripe** ("attached" / "not attached") · **Active** badge ·
  **Subscriptions** (count using it; hidden below `md`) · row action **Edit**.
- Edit `Dialog` + `<Form>` (crud pattern §4), keyed on the plan id: `displayName` (1–60), Spanish display
  name `displayNameEs` (0–60, blank = remove the human translation; description "Used by the partner
  billing pages (coming). The public pricing page shows the English name today."), `priceUsd` as a
  decimal input converted **server side** to integer cents (`Math.round(x * 100)`, 0–1,000,000.00):
  - `trial` / `basic`: disabled, description "Always free."
  - `stripePriceAttached`: disabled, description "Price is set in Stripe for this plan".
  - paid tier without a Stripe price: editable, description "Must match the Stripe price you create for
    this plan" (`billing:link-prices` only links a Stripe Price whose `unit_amount` equals
    `price_usd_cents`).
  `appearanceWeight` (int 0–100), checkboxes `landingPageSlot`, `mapPriority`, `listingBadge`,
  `analyticsEnabled`, `isActive` checkbox (disabled for `trial` and `basic` with a description). Hidden
  `id` and `updatedAt` (optimistic concurrency, §2.9). `maxSlotsPerCategory` is **not** in the form
  (phase B, B3/B9).
- Action `useUpdatePlan` = `rpnAdminWrite` → `PATCH`; send all editable fields (the API treats it as a
  full patch of editable fields; it ignores an unchanged price on trial/basic/Stripe-linked plans).
  Toast "Plan updated. Listing results and pricing refresh within a few minutes; area and listing
  pages within the hour." (§2.9 revalidation; if the admin revalidate job is not shipped, the toast says
  "Pages refresh within the hour."). Field errors from zod; 409 `stale_plan` → "Someone else changed this plan. Reload and try
  again."
- Never a delete or create control.

### Error copy to add (`RPN_ERROR_CODES`)

`admin_only` "Only RockyPoint.net admins can do this.", `partner_not_found`, `listing_not_found`,
`inquiry_not_found`, `plan_not_found`, `stale_plan`, `price_managed_by_stripe` "This plan's price is set
in Stripe. Change it there (billing setup).", `plan_price_fixed` "Trial and Basic are always free.",
`plan_required` "Trial and Basic must stay active: every
new listing is put on one of them.", `invalid_cursor` "That page link is no longer valid. Start from the
first page."

## 2. RPN admin API contract (new endpoints)

All under `/api/v1/admin/*`, `@UseGuards(StaffGuard)` (site token `aud site:rpn`), JSON, dates ISO 8601
strings, money integer cents, ids uuid v4 (`ParseUUIDPipe({ version: '4' })` → 400). Queries and bodies
are zod schemas in `packages/shared/src/review/admin-*.ts`, re-exported from `review/index.ts` (so
`@repo/shared/review`; no new package export, D8), validated with the existing `ZodValidationPipe`
(→ 400 with the zod issues). Response types are TS interfaces next to them, like
`review/api-contract.ts`. Common errors on every route: 401 `missing_token` / `invalid_token`, 503
`staff_auth_unconfigured`, 403 `staff_email_conflict`; 429 only on writes. Throttling per D11: admin
controllers carry `@SkipThrottle()`; write routes add `StaffWriteThrottlerGuard` (60/min per staff id;
`@UseGuards(StaffGuard, [StaffRolesGuard,] StaffWriteThrottlerGuard)`). The same slice moves the
existing review/Escapia write routes from the IP throttle to it. Tested: 61st write in a minute by one
staff id → 429, a second staff id is unaffected, reads never 429 with or without `CF-Connecting-IP`.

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
    "liveByType": { "property": 13, "restaurant": 4, "leisure": 2, "event": 0, "attraction": 0 },
    "live": 19,
    "publicNow": 0
  },
  "partners": { "profile_incomplete": 5, "in_review": 1, "rejected": 0, "approved": 12, "archived": 0 },
  "inquiries": { "pending": 0, "last30Days": 0 },
  "generatedAt": "2026-12-08T18:00:00.000Z"
}
```

- `live` (and `liveByType`) = approved listings whose partner is `active` and not archived and that
  are visible by the property rule (non-property, self-managed, or Escapia `linked`): D10 "live".
  `publicNow` = `SELECT count(*) FROM public_listings` (`$queryRaw`; the view also needs a
  `listing_subscriptions` row not paused/cancelled): D10 "public". Both exposed so the gap is visible
  until billing lands. The live predicate is one SQL fragment (`liveListingSql`) reused by §2.3–2.6 so
  counts and filters can't drift; `escapia.linkFailed` uses the same predicate as `escapia=link_failed`.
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
  predicates; rejected/in_review need the latest partner request). The page is **one SQL statement**
  (`$queryRaw`, bounded): `FROM partners pa LEFT JOIN LATERAL (SELECT status FROM status_requests WHERE
  partner_id = pa.id AND subject = 'partner' ORDER BY created_at DESC, id DESC LIMIT 1) lr ON true`,
  the state predicate on `lr.status`, `q`, the keyset condition (`(created_at, id) < (SELECT created_at,
  id FROM partners WHERE id = $cursor)` for `newest`, mirrored for the other sorts), `ORDER BY … LIMIT
  n + 1`. No id list is ever materialized in JS. Same statement for every `state` (the simple ones just
  don't read `lr`), so there is one code path.
- `listingCounts`: **one aggregate over the page's partner ids**, never a per-row count: `SELECT
  l.partner_id, count(*) AS total, count(*) FILTER (WHERE <liveListingSql>) AS live, count(*) FILTER
  (WHERE pl.id IS NOT NULL) AS public, count(*) FILTER (WHERE l.status = 'pending_review') AS in_review
  FROM listings l JOIN partners pa … LEFT JOIN properties p … LEFT JOIN public_listings pl ON pl.id =
  l.id WHERE l.partner_id = ANY($ids) GROUP BY l.partner_id` (Prisma `groupBy` can't express "live").
  Two queries per page in total.
- Sort: `newest` = `created_at desc, id desc`; `oldest` = asc; `name` = `company_name asc, id asc`.

Response item (`AdminPartnerListItem`):

```json
{
  "id": "uuid", "companyName": "Casa Sol", "legalName": "Casa Sol SA de CV",
  "contactEmail": "a@b.mx", "state": "approved",
  "listingCounts": { "total": 5, "live": 3, "public": 2, "inReview": 1 },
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
      "lifecycle": "live_self_managed", "strategy": "self_managed",
      "area": { "slug": "las-conchas", "name": "Las Conchas" }, "createdAt": "…" }
  ],
  "listingsTruncated": false,
  "inquiryCount": 3
}
```

`reviewHistory`: all partner-subject requests, newest first. `listings`: newest first, max 100,
`listingsTruncated` true if more. `lifecycle` null for non-property listings (as in
`StatusRequestDetail.listingState`). `stripeCustomerId` is **not** returned in phase A. Errors: 400 (bad
uuid), 404 `partner_not_found`.

### 2.5 `GET /admin/listings` — moderator

Query (`adminListingsQuerySchema`): `type?` (ListingType), `status?` (ListingStatus), `visibility?`
(`live|public|hidden`: `live` = `liveListingSql`; `public` = `id IN (SELECT id FROM public_listings)`;
`hidden` = live and not public; via a `$queryRaw` id subquery used as `id IN (subquery)` inside the
same paged statement, never materialized in JS), `strategy?`
(`self_managed|oceano_managed`), `escapia?` (`not_applicable|pending|linked|link_failed`), `area?`
(slug string ≤ 100, or the literal `none`), `partnerId?` (uuid), `q?` (2–100), `sort`
(`newest|oldest|name`, default `newest`), `limit`, `cursor`.

- `strategy`/`escapia` imply `type = property` (joins `properties`). `link_failed` =
  `escapia_status = 'pending' AND escapia_link_failed_unit_id IS NOT NULL`.
- `area` unknown slug → empty page (not an error). `q`: `ILIKE` on `name` and `slug`, **or**
  `properties.escapia_unit_id = q` exactly (unique index).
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
  "visibility": {
    "public": false, "live": true,
    "listingApproved": true, "partnerActive": true, "partnerNotArchived": true,
    "propertyVisible": "true | false | null (null = not a property, n/a)",
    "subscription": "missing | paused | cancelled | ok"
  },
  "openReviewRequestId": "uuid | null",
  "property": {
    "strategy": "oceano_managed", "strategyChangedAt": null,
    "escapiaStatus": "pending", "escapiaUnitId": null, "escapiaSyncedAt": null,
    "assignee": { "id": "uuid", "name": "…", "email": "…" }, "assignedAt": "…",
    "linkFailure": { "escapiaUnitId": "U1", "failedAt": "…" },
    "inEscapiaQueue": true,
    "bedrooms": 3, "bathrooms": 2, "maxOccupancy": 8, "houseRules": { "schemaVersion": 1 }
  },
  "images": [
    { "id": "uuid", "url": "https://…presigned or external…", "width": 1600, "height": 1067,
      "altText": "…", "isCover": true, "sortOrder": 0, "verified": true }
  ],
  "reviewRequests": [ { "id": "uuid", "status": "approved", "previousStatus": "draft", "createdAt": "…",
                        "reviewedAt": "…", "reviewNotes": null, "reviewer": { "id": "…", "name": "…", "email": "…" } } ],
  "intakes": [ { "id": "uuid", "submittedAt": "…", "submittedByClerkUserId": "user_…" } ],
  "latestIntakePayload": {},
  "inquiryCount": 0
}
```

- `ratingAvg` Decimal → `Number()`. `publicPath` = `/{LISTING_TYPE_MODULE[type]}/{slug}` (the
  `@repo/shared/review` map) only when the listing is **public**: its id is in `public_listings` (one
  indexed lookup by id, `$queryRaw`), else null (D10). A path, not a URL: the API has no public web
  origin configured (only `WEB_INTERNAL_URL`).
- `visibility`: each condition of the `public_listings` WHERE, evaluated separately for this row
  (`subscription` from the listing's `listing_subscriptions` row: `missing` when none, else `paused` /
  `cancelled` / `ok`), plus `live` (§2.2 rule) and `public` (the view lookup, authoritative: after
  billing M5 the view also drops past-grace rows, which the checklist doesn't model, so the UI says
  "not public for another reason" when every row passes but `public` is false).
- `openReviewRequestId`: the open (`pending` or `under_review`) listing-subject request, if any.
- Images: max 50 by `sortOrder`; `url` = `presignDownload(storageKey, 900)` or `externalUrl`;
  `verified` = `storageKey` is null (external) or does not start with `uploads/` (see
  `verify-images.job.ts`).
- `intakes`: newest first, max 20, metadata only; `latestIntakePayload` = the newest intake's payload
  or null (staff need it for disputes, RPN 08; older payloads are not sent: 20 × 5000-char descriptions
  would bloat every load for no screen use).
- Errors: 400, 404 `listing_not_found`.

### 2.7 `GET /admin/areas` — moderator

No params. `{ items: [{ id, slug, name, city, isActive, sortOrder, listingCount }] }`, ordered
`isActive desc, sortOrder, name`. (Area editing is out of scope; see phase B list.) A method on
`AdminDirectoryService` (one `area.findMany` + a `listing.groupBy` by `areaId`), not a new service.
`PropertyReferenceService.get()` is not reusable as is: it returns active areas only and no
`city`/`isActive`, and the filter must show inactive areas that still hold listings.

### 2.8 `GET /admin/inquiries`, `GET /admin/inquiries/:id` — moderator (read-only)

Query: `status?` (`pending|viewed|responded|closed`), `partnerId?` (uuid; `listing.partnerId`),
`listingId?` (uuid), `q?` (2–100: `ILIKE` on guest name and email), `limit`, `cursor`. Order `created_at desc, id desc` (`inquiries_status_created_at_idx`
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

`GET` → `{ items: AdminPlan[] }`, all rows that exist including inactive and `trial`, ordered
`appearanceWeight, name, billingCycle`. No fixed row set: billing's M8 deletes `basic/yearly`, so
nothing (API rules, UI, tests) keys on a specific row; plan rules key on `name`.

```json
{ "id": "uuid", "name": "pro", "billingCycle": "monthly", "displayName": "Pro",
  "displayNameEs": "Pro", "priceUsdCents": 4900, "stripePriceAttached": false,
  "appearanceWeight": 40, "landingPageSlot": false, "mapPriority": true, "listingBadge": true,
  "analyticsEnabled": true, "maxSlotsPerCategory": null, "trialDays": 30, "maxListings": null,
  "isActive": true, "subscriptionCount": 0, "updatedAt": "…" }
```

(`stripePriceId` itself is not returned: a boolean is enough for the UI. `maxSlotsPerCategory` is
returned read-only.)

`PATCH` body (`adminPlanUpdateSchema`, `.strict()`, every field optional, at least one besides
`expectedUpdatedAt`):

| Field | Rule |
|---|---|
| `expectedUpdatedAt` | **required**, ISO string or null; must equal the row's `updatedAt` **at millisecond precision** (null when never updated), else **409 `stale_plan`** |
| `displayName` | trimmed 1–60. When it changes and `translations.es.displayName` is a `source: "human"` leaf (and `displayNameEs` isn't sent in the same body), set that leaf's `stale: true`, so `has_stale_translations` queues it |
| `displayNameEs` | trimmed 0–60; `""` removes `translations.es.displayName`; else writes the leaf `{ value, source: "human", stale: false }` (shape per the translations CHECK). No public effect yet: `GET /plans` (`toPublicPlan`) returns no translations until billing's localized plans land |
| `priceUsdCents` | int 0–100,000,000; **409 `plan_price_fixed`** if `name ∈ {trial, basic}` and the value isn't 0; **409 `price_managed_by_stripe`** if the row has a `stripePriceId` and the value differs. An unchanged value is accepted (the form sends all fields) |
| `appearanceWeight` | int 0–100 |
| `landingPageSlot`, `mapPriority`, `listingBadge`, `analyticsEnabled` | boolean |
| `isActive` | boolean; `false` on `name ∈ {trial, basic}` → **409 `plan_required`** (keyed on `name`, never on a row id or cycle) |

`maxSlotsPerCategory` is **not** in the schema (`.strict()` → 400): it is the Elite slot cap the
billing run enforces (`claimEliteSlot` reads it under the per-type lock, M4), and lowering it below the
slots already held overcommits a billed resource. Phase B (B3/B9).

Response 200 = the updated `AdminPlan`. Errors: 400 (validation), 403 `admin_only`, 404
`plan_not_found`, 409 as above. Writes in one transaction: `SELECT id, stripe_price_id, name,
translations, date_trunc('milliseconds', updated_at) AS updated_at_ms FROM subscription_plans WHERE id
= $1 FOR UPDATE`, compare `updated_at_ms` with `expectedUpdatedAt` (the column is `timestamptz(6)`: a
raw-SQL write with `now()` stores microseconds, which a JS ms ISO string never equals, so a plain
equality would give a permanent `stale_plan`). Raw-SQL writes such as `billing:link-prices` don't bump
`updated_at`; that's fine because the Stripe check (`stripe_price_id`) is re-read under the same lock.

**After commit:**

- Clear the `GET /plans` cache entry (inject `CACHE_MANAGER`, delete the key the `CacheInterceptor`
  uses).
- **Revalidation.** The flags (`listingBadge`, `appearanceWeight`, `mapPriority`, `landingPageSlot`)
  reach `public_listings` through the plan join, so every module page changes, not only `/advertise`:
  the tags needed are `plans` plus `module:{hotels,restaurants,activities,events,attractions}`. The
  existing `revalidate-web` job only takes `{ listingId }` (`onboarding-queue.constants.ts`,
  `revalidate-web.job.ts`), and Foundation's F6b extension (`{ listingId, extraTags? }`) still needs a
  listing; both files are Foundation-owned. Phase A therefore adds an **admin-owned** job: a
  `AdminRevalidateService` in `admin/` that calls `POST {WEB_INTERNAL_URL}/api/revalidate` with
  `{ tags }` (`revalidateBodySchema`, same `REVALIDATE_SECRET` and config as the existing job), run
  after commit through a small queue of its own registered inside `AdminModule` (job id
  `admin-revalidate-plans-{10 s window}`, delayed to the window's end so edits within it collapse
  into one job; the BullMQ root defaults apply: 5 attempts, exponential backoff from 30 s), so a web outage doesn't fail the
  PATCH. If adding a queue to `AdminModule` turns out to need `app.module.ts`, fall back to a
  fire-and-forget call with one retry and a logged failure. Area and listing pages are not tagged
  and rely on the 3600 s time-based safety net (the toast says so, §1.8). A later change can switch to a tags variant of
  `revalidate-web` once Foundation's union is merged.
- Audit: no table exists (D9): log a structured `Logger.log` line `{ event: "plan.updated", staffId,
  planId, before, after }` (changed fields only); an audit table is phase B (B8).

## 3. OpenAPI: served by the RPN API (A1)

Asked for after this plan was written, so A1 wires it (the earlier "cut" is superseded):

- `GET /api/v1/admin/openapi.json` returns an OpenAPI 3 document of **`AdminModule` only** (every
  `/api/v1/admin/*` route, the existing review/Escapia ones included; the openapi route itself is
  excluded). Built once at bootstrap (`setupAdminOpenApi(app)` in `main.ts`, after prefix + versioning).
- **Behind `StaffGuard` in every environment** (any staff role; 401 without a token). Not dev-only,
  because it is the BFF's contract source (drift checks against staging need it); not public, because it
  maps the whole staff surface. JSON only, no Swagger UI (the API's CSP is `default-src 'none'`).
- Bearer auth declared as security scheme `site-token` (`http`/`bearer`/JWT) on every operation.
- Query parameters and request bodies come from the **same zod schemas** that validate the request
  (`z.toJSONSchema`, input side), so they can't drift: e.g. the `PATCH /admin/plans/:id` body has
  `additionalProperties: false` and no `maxSlotsPerCategory`. Responses are documented by **name only**
  (`AdminListingDetail` etc. in `@repo/shared/review`): they are TS interfaces with no runtime schema.
  A later change can add zod response schemas if the BFF wants a generated client or a full drift test.
- Dependency fix: the API had `@nestjs/swagger@12`, which requires Nest 12 and fails at runtime on the
  API's Nest 11 (not only in jest). A1 pins `@nestjs/swagger@^11.4.8` (CommonJS, Nest 11). That is a
  one-line `apps/api/package.json` + `bun.lock` change in a Foundation-owned file (D8): expect a trivial
  merge conflict.
- `contract.ts` in oceano-admin stays the BFF's typed copy; no CI diff gate yet (would touch `ci.yml`).

## 4. Phase B (billing-dependent; do NOT build in phase A)

Blocked on the partner portal/billing work on rockypoint-net `dev`
(`.claude/plans/partner-portal-management.md`: Foundation M1–M7, Billing slice).

| # | Feature | Needs |
|---|---------|-------|
| B1 | Listing subscription panel on listing detail (plan, status, trial/paid trial, grace, Stripe ids) and plan column/filter on listings | M3 + Billing API |
| B2 | **Manual tier override** (admin): change a listing's plan without Stripe | Billing model decision (D-PP*), RP001 cap trigger handling |
| B3 | Elite slots admin (who holds which category, release) and **editing `maxSlotsPerCategory`** (read-only in phase A: lowering it below the slots held overcommits a billed resource) | M4, `billing/elite-slots.ts` |
| B4 | Invoices per partner, `payment_invoices` | Billing webhooks |
| B5 | Refunds / credits (admin) | Stripe client (F5) |
| B6 | Staff archive / unarchive / unpublish with reason (+ notify partner, revalidate) | M1 (`archived_at`, `status_before_archive`), `paid_subscription_active` rule; a reason column or the change-request table |
| B7 | **Staff change-request queue UI** for oceano-managed listings (RPN 08 "request a content change"): list, claim, resolve | M2 `listing_change_requests`; the API (`/admin/change-requests*`) is built by the billing run's optional "Staff change requests" slice, not by this plan. oceano-admin only adds the screens once it lands |
| B8 | Staff internal notes on partners/listings; plan-edit audit table | New table (schema change) |
| B9 | Plan columns `stripePriceId`, `trialDays`, `maxListings`, `maxSlotsPerCategory` editing; creating plans; showing `displayNameEs` publicly | Billing/Stripe sync rules, M4, billing's localized plans |
| B10 | Partner `stripeCustomerId` + Stripe dashboard link on partner detail | F5 |
| B11 | Areas editor (staff own area rows per schema comment) | Not billing, but out of the asked scope: next phase |
| B12 | Staff directory view (RPN `staff` rows) | Not needed: oceano-core `/access` is the authority |

## 5. Implementation order (slices)

**Sequencing (D8):** A1 starts only after the billing run's **Foundation** slice is merged into
rockypoint-net `dev` (it owns `packages/shared/package.json`, `apps/api/package.json`, the
onboarding-queue job contracts and `app.module.ts`), or A1 works on its own branch and rebases onto
Foundation before merging. Expect one conflict in `admin.module.ts` if the billing run's optional staff
change-request slice lands first (both add providers).

1. **RPN API A1** (rockypoint-net, nestjs-api-expert): `StaffRolesGuard` + `StaffWriteThrottlerGuard`
   (and `@SkipThrottle()` on the existing admin controllers); `review/admin-*.ts` schemas re-exported
   from `review/index.ts`; `liveListingSql` + partner-state SQL helpers; `AdminOverviewService` +
   `AdminDirectoryService` (partners, listings, areas, inquiries) + `AdminPlansService` +
   `AdminRevalidateService`; controllers `admin-overview`, `admin-directory`, `admin-plans`; e2e specs.
   Commit per controller.
2. **oceano-admin A2** (module-builder): contract/query/labels/errors additions + tests; route move
   (reviews + 301); nav (`NavLink` `match="prefix"`, platform steward); overview.
3. **oceano-admin A3**: partners list + detail.
4. **oceano-admin A4**: listings list + detail (visibility checklist); inquiries list + detail.
5. **oceano-admin A5**: plans editor (admin): `site_admin_only` + `requireSiteAdmin` (platform
   steward), `rpnAdminWrite`, `rpnIsAdmin`; optional 403 `admin_only` token refresh in `rpnCall`.
6. **oceano-admin A6**: update `multi-site-admin.md` ("As built" routes list) and this plan's status.

oceano-admin screens can be built before A1 is deployed (contract from this doc), but can only be
checked end to end against a local RPN API.

## 6. Test plan

**RPN API (jest, `apps/api/test/*.e2e-spec.ts`, real Postgres test DB, site tokens from
`test/site-tokens.ts`):**

- `staff-roles`: moderator token → 403 `admin_only` on `GET/PATCH /admin/plans`; admin → 200; no token →
  401; unit test of the guard with a fake `req.staff`.
- Throttling (D11): 61st write in a minute by one staff id → 429, another staff id unaffected; reads
  never 429, with and without `CF-Connecting-IP` (simulating BFF traffic through Cloudflare).
- `admin-overview.e2e-spec.ts`: fixtures for every partner state and listing status/strategy/escapia
  combination, with and without a `listing_subscriptions` row (and a paused one); counts match;
  `live` ≠ `publicNow` when the row is missing; derived partner state in SQL equals
  `derivePartnerOnboardingState` for each fixture.
- `admin-directory.e2e-spec.ts`: each filter alone and combined; `visibility=live|public|hidden` returns
  exactly the rows the overview counts; `strategy`/`escapia` imply property; `link_failed`;
  `area=none`; `q` case-insensitive on each field, RFC normalisation, exact Escapia unit id; each sort;
  keyset paging walks all rows exactly once across pages with ties on `created_at`, including with
  `state=in_review|rejected`; partner `listingCounts` (total/live/public/inReview) right on a page of
  several partners and issued as one query (query-count spy); bad cursor → 400 `invalid_cursor`;
  `limit` 0/101 → 400; detail 404s; images return presigned URLs (fake storage) and `verified: false`
  for an `uploads/` key; `lifecycle` null for non-property; `publicPath` only when in
  `public_listings`; `visibility` checklist per condition (missing / paused / cancelled subscription,
  inactive or archived partner, pending Escapia); only `latestIntakePayload` carries a payload;
  `openReviewRequestId`; inquiries `partnerId` filter.
- `admin-plans.e2e-spec.ts`: update each editable field; `displayNameEs` writes a valid translations
  leaf (DB CHECK passes) and `""` removes it; changing `displayName` marks a human `es` leaf stale
  (`has_stale_translations` true); `price_managed_by_stripe`; `plan_price_fixed` for trial/basic
  (non-zero), unchanged price accepted; `plan_required` for trial/basic; `maxSlotsPerCategory` in the
  body → 400 (`.strict()`); `stale_plan` on a wrong `expectedUpdatedAt`; **no false `stale_plan`** after
  `UPDATE subscription_plans SET updated_at = now()` in raw SQL (microsecond value) when the client
  sends the ms ISO it read; works with the `basic/yearly` row absent; revalidate call with `plans` +
  the five `module:` tags (fake fetch/queue); `GET /plans` cache cleared.

**oceano-admin (vitest, pure server-side parts; no browser sign-in possible: Entra credentials are never
entered by agents):**

- `query.test.ts`: every new query schema (incl. listings `visibility`, inquiries `partner`): defaults,
  unknown values dropped, uuid cursor/partner/listing
  lowercased, `q` trimmed and length-bounded; `…Href` canonical order and default omission; `…ApiQuery`
  mapping (`partner` → `partnerId`, empty → undefined, `limit` 25); review-queue href now
  `/sites/rpn/reviews/`; legacy redirect target builder (`/sites/rpn/?status=x` →
  `/sites/rpn/reviews/?status=x`).
- `contract.test.ts`: plan edit input: decimal dollars → integer cents server side (`"12.5"` → 1250,
  `"0"` → 0; more than 2 decimals, negatives or > 1,000,000 → field error), checkbox coercion (absent
  → false), `displayNameEs` blank → `""`, no `maxSlotsPerCategory` key ever sent.
- `actions.server.test.ts` with `rpnCall` mocked (`vi.mock("~/lib/backends/rpn.server")`):
  `rpnAdminWrite` fails 403 `admin_only` for `moderator` and never calls the API; passes for `admin` and
  `owner`; `rpnWrite` keeps the API status; error codes map to the new sentences.
- Loader mapping helpers (extract the pure parts: e.g. `overviewCards(overview)` → card list with hrefs,
  `listingStateLabel(item)`): unit-tested on fixture JSON copied from §2.
- `rpnIsAdmin`: owner/admin true, moderator/null false; the plans loader returns empty and
  `requireSiteAdmin` denies with `site_admin_only` for a moderator.
- `overviewCards`: every card's href is the filter whose rows the count describes (Live →
  `visibility=live`, Public → `visibility=public`, gap alert → `visibility=hidden`, link failed →
  `escapia=link_failed`).
- `NavLink` matcher (pure function): `prefix` pills active on detail pages, Overview exact only.
- `rpnCall` (if the optional refresh ships): a 403 `admin_only` drops the cached token and retries once.
- `pnpm build.types`, `pnpm lint`, `pnpm test`, `pnpm build` pass.

**Manual (once a session is available, by a human):** each route at 375 / 768 / 1280 px, light and dark;
filters reproduce from a pasted URL; back/forward; moderator sees no Plans pill and gets 403 on
`/sites/rpn/plans/`; old `/sites/rpn/?status=approved` lands on Reviews (301).

## 7. Review notes

Revision after a review of this plan against rockypoint-net `dev` @5216335, oceano-admin `dev` @e764ab6,
oceano-core and RPN 10. Each point was checked in the code before changing the plan.

**Applied:** (1) `maxSlotsPerCategory` read-only, editing moved to B3/B9 (F6c `claimEliteSlot` reads it).
(2) trial/basic price locked, 409 `plan_price_fixed` (seed: both 0, basic has no Stripe price).
(3) "Must match the Stripe price" hint (`billing:link-prices` links only on `unit_amount ===
price_usd_cents`); no fixed row set, `plan_required` keyed on `name` (M8 deletes `basic/yearly`).
(4) Revalidation: confirmed the job only takes `{ listingId }` (F6b's `extraTags` still needs a
listing) and the flags reach module pages through the view's plan join; phase A uses an admin-owned
call to `POST /api/revalidate` with `plans` + module tags, area/listing pages on the 3600 s net, toast
says so. (5) D8 rewritten: shared schemas under `review/admin-*.ts`, sequencing after Foundation,
`admin.module.ts` conflict called out. (6) D10 live vs public; `publicPath` from `public_listings`;
visibility checklist; `listingCounts.public`; overview cards point at matching filters
(`visibility=`). (7) Partners page and filter in one bounded SQL statement; `listingCounts` as one
aggregate. (8) Throttling (confirmed `shouldSkip` without `CF-Connecting-IP`): D11 per-staff write
throttle, `@SkipThrottle()` on reads, tested. (9) `updated_at` compared at ms precision under `FOR
UPDATE` (column is `timestamptz(6)`). (10) `NavLink` does match exactly; shell task is now a
`match="prefix"` option. (11) `site_admin_only` + `requireSiteAdmin`; optional 403 token refresh.
(12) `verified` images, `referrerpolicy="no-referrer"`. (13) `displayNameEs` labelled as not yet public
(`toPublicPlan` returns no translations); en change marks a human es leaf stale. (14) OpenAPI cut from
phase A. (15) Inquiries `partner` filter + link, Escapia unit id in listings `q`, "Review now" on listing
detail, cards ↔ filters. (16) Escapia keying link requires `status = approved` too (`IN_QUEUE`); only the
latest intake payload; inquiry `q` in URLs noted.

**Rejected or adjusted:**

- (16, areas) "Reuse `property-reference.service`'s area query": only partly. `PropertyReferenceService.get()`
  filters `isActive: true` and returns no `city`/`isActive`, and the listings filter must show inactive
  areas that still hold listings. Kept as a method on `AdminDirectoryService` (no new service), which is
  the part of the point that holds.
- (4, fix options) Waiting for a tags variant of `revalidate-web` was not chosen for phase A: Foundation's
  F6b union keeps `listingId` required, so it would block on a contract change in someone else's slice.
  The admin-owned call is used now; switching later is noted in §2.9.
- (8) The plan doesn't pick "through Cloudflare or not": D11 makes the limit independent of the route,
  which was the point. Whether `api-staging.rockypoint.net` is proxied was not verifiable from code.

## 8. As built (A1, RPN admin API)

rockypoint-net branch `feat/rpn-admin-api-phase-a`, based on `dev` @5521225 (not merged, D8). Shared
contract: `packages/shared/src/review/admin-directory.ts` (overview, partners, listings, areas,
inquiries) and `admin-plans.ts`, re-exported from `review/index.ts`. API: `apps/api/src/admin/`
(`admin-directory.controller.ts`, `admin-plans.controller.ts`, `admin-{overview,partners,listings,
inquiries,plans}.service.ts`, `admin-sql.ts`, `admin-revalidate*.ts`, `openapi/`),
`apps/api/src/staff-auth/{staff-roles,staff-write-throttler.guard}.ts`.

| Method | Path                   | Role      | Status codes                                                                                                                                    |
| ------ | ---------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/overview`      | any staff | 200, 401, 403 `staff_email_conflict`, 503                                                                                                       |
| GET    | `/admin/partners`      | any staff | 200, 400 `validation_failed` / `invalid_cursor`, 401                                                                                            |
| GET    | `/admin/partners/:id`  | any staff | 200, 400 (not uuid v4), 401, 404 `partner_not_found`                                                                                            |
| GET    | `/admin/listings`      | any staff | 200, 400, 401                                                                                                                                   |
| GET    | `/admin/listings/:id`  | any staff | 200, 400, 401, 404 `listing_not_found`                                                                                                          |
| GET    | `/admin/areas`         | any staff | 200, 401                                                                                                                                        |
| GET    | `/admin/inquiries`     | any staff | 200, 400, 401                                                                                                                                   |
| GET    | `/admin/inquiries/:id` | any staff | 200, 400, 401, 404 `inquiry_not_found`                                                                                                          |
| GET    | `/admin/plans`         | **admin** | 200, 401, 403 `admin_only`                                                                                                                      |
| PATCH  | `/admin/plans/:id`     | **admin** | 200, 400, 401, 403 `admin_only`, 404 `plan_not_found`, 409 `stale_plan` / `plan_price_fixed` / `price_managed_by_stripe` / `plan_required`, 429 |
| GET    | `/admin/openapi.json`  | any staff | 200, 401, 503 `openapi_not_built`                                                                                                               |

Deviations from §2 (the contract above is updated where marked):

- **Error bodies** are Nest's: `{ statusCode, message: "<code>", error }`; validation is
  `{ message: "validation_failed", issues: [{ path, code }] }` (the existing `ZodValidationPipe`). A
  non-uuid `:id` gives Nest's `ParseUUIDPipe` message, not a code. Filter uuids (`partnerId`,
  `listingId`) failing validation are `validation_failed` (only `cursor` is `invalid_cursor`).
- `StaffRolesGuard` answers `403 "<roles joined by _or_>_only"`, i.e. `admin_only` for the plan routes.
- `visibility.propertyVisible` is **`null` for non-property listings** (the checklist shows "n/a"),
  not `true`. `live` treats null as passing.
- Listing detail `property.inEscapiaQueue` (new): true while the Escapia keying detail exists
  (approved + oceano-managed + Escapia pending). Use it instead of re-deriving the rule in the BFF.
- Partner detail `listings[].strategy` (new; null for non-properties). Partner detail `reviewHistory`
  and listing detail `reviewRequests` are capped at 100 rows.
- Images: `url` is `string | null` (an external row with no URL); order `sortOrder, createdAt, id`.
- `public` is read from the `public_listings` view itself, so billing's past-grace rule (already in the
  shared test DB's view) is honoured with no API change; `live` is the §2.2 rule only.
- `GET /admin/partners` `state` filter compares the SQL derivation (`partnerStateSql`), which is
  checked row by row against `derivePartnerOnboardingState` in the e2e suite.
- Plans PATCH: `expectedUpdatedAt` matches if it equals the row's `updated_at` truncated to ms in SQL
  **or** the value the API served (driver rounding of µs), so a raw-SQL `now()` never yields a false
  `stale_plan`. A body that changes nothing writes nothing (no `updatedAt` bump, no revalidation, no
  audit line). Price/`isActive` rules as §2.9. After commit: `cache.del('/api/v1/plans')`, the
  debounced admin revalidate job (`plans` + the five `module:` tags), then
  `Logger.log({ event: "plan.updated", staffId, planId, before, after })`.
- Throttling (D11) as planned: `@SkipThrottle()` on every admin controller; `StaffWriteThrottlerGuard`
  (60/min per staff id, `Retry-After` on 429) on every admin write, the existing review/Escapia writes
  included (their per-IP `@Throttle` was removed).
- OpenAPI is served (§3, rewritten). `@nestjs/swagger` pinned to `^11.4.8` (12 needs Nest 12).
- Overview is cached 30 s per API instance, as planned.
