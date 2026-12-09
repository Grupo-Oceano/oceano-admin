import { component$ } from "@qwik.dev/core";
import { Link, routeLoader$, type DocumentHead } from "@qwik.dev/router";
import Fact from "~/components/modules/rpn/Fact";
import { SnapshotSection } from "~/components/modules/rpn/RequestSnapshot";
import ReviewHistory from "~/components/modules/rpn/ReviewHistory";
import { Alert, Badge, button, card, heading } from "~/components/ui";
import type {
  AdminListingDetail,
  AdminListingImage,
} from "~/features/rpn/contract";
import {
  ESCAPIA_FILTER_LABEL,
  labelOf,
  LISTING_STATUS,
  LISTING_TYPE_SINGULAR,
  STRATEGY_SHORT,
} from "~/features/rpn/labels";
import {
  escapiaBadge,
  isPlaceholderSlug,
  listingPrice,
  listingRating,
  visibilityChecks,
  visibilitySummary,
  type CheckState,
} from "~/features/rpn/listings";
import { loadListing } from "~/features/rpn/listings.server";
import { listingStateBadge } from "~/features/rpn/partners";
import { inquiriesHref } from "~/features/rpn/query";
import { describeHouseRules } from "~/features/rpn/snapshot";
import { formatDateTime } from "~/lib/utils/format";

/** One listing: visibility checklist, lifecycle, facts, images, review and intake history (plan §1.6). Read-only (D2). */
export const useListing = routeLoader$((ev) => loadListing(ev));

const label =
  "text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400";
const link =
  "font-medium text-sky-700 hover:underline dark:text-sky-300 break-all";
const mutedText = "text-sm text-gray-500 dark:text-gray-400";
const sectionCard = card({ class: "flex flex-col gap-4 p-5" });

const dateOrNull = (iso: string | null | undefined) =>
  iso ? formatDateTime(iso) : null;

const LOCALES: Record<string, string> = { es: "Spanish", en: "English" };

const CHECK_BADGE: Record<
  CheckState,
  { tone: "success" | "danger" | "muted"; icon: string; text: string }
> = {
  pass: { tone: "success", icon: "check", text: "Yes" },
  fail: { tone: "danger", icon: "close", text: "No" },
  na: { tone: "muted", icon: "remove", text: "n/a" },
};

const Visibility = component$<{ listing: AdminListingDetail }>(
  ({ listing }) => {
    const summary = visibilitySummary(listing.visibility);
    return (
      <section
        class={sectionCard}
        aria-labelledby="listing-visibility"
        data-testid="listing-visibility"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 id="listing-visibility" class={label}>
            Why isn't it showing?
          </h3>
          <Badge tone={summary.tone} testId="listing-visibility-summary">
            {summary.label}
          </Badge>
        </div>
        <p class="text-sm">{summary.detail}</p>
        <ul class="flex flex-col divide-y divide-gray-200 dark:divide-gray-700">
          {visibilityChecks(listing.visibility).map((c, i) => {
            const b = CHECK_BADGE[c.state];
            return (
              <li
                key={c.label}
                class="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0"
                data-testid={`listing-check-${i}`}
              >
                <span class="min-w-0 text-sm">
                  {c.label}
                  {c.detail && (
                    <span class="block text-xs text-gray-500 dark:text-gray-400">
                      {c.detail}
                    </span>
                  )}
                </span>
                <Badge tone={b.tone} icon={b.icon}>
                  {b.text}
                </Badge>
              </li>
            );
          })}
        </ul>
      </section>
    );
  },
);

const Lifecycle = component$<{ listing: AdminListingDetail }>(({ listing }) => {
  const p = listing.property;
  return (
    <section
      class={sectionCard}
      aria-labelledby="listing-lifecycle"
      data-testid="listing-lifecycle"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 id="listing-lifecycle" class={label}>
          Status and lifecycle
        </h3>
        {p?.inEscapiaQueue && (
          <Link
            href={`/sites/rpn/escapia/${listing.id}/`}
            class={button({ intent: "secondary", size: "sm" })}
            data-testid="listing-escapia-link"
          >
            Open in Escapia keying
          </Link>
        )}
      </div>
      <dl class="grid gap-4 sm:grid-cols-2">
        <Fact term="Status" value={labelOf(LISTING_STATUS, listing.status)} />
        <Fact term="First approved" value={dateOrNull(listing.publishedAt)} />
        <Fact term="Created" value={formatDateTime(listing.createdAt)} />
        <Fact term="Updated" value={dateOrNull(listing.updatedAt)} />
        {p && (
          <>
            <Fact
              term="Management"
              value={labelOf(STRATEGY_SHORT, p.strategy)}
            />
            <Fact
              term="Management changed"
              value={dateOrNull(p.strategyChangedAt)}
            />
            <Fact
              term="Escapia status"
              value={labelOf(ESCAPIA_FILTER_LABEL, p.escapiaStatus)}
            />
            <Fact term="Escapia unit id">
              {p.escapiaUnitId ? (
                <span class="font-mono text-sm select-all">
                  {p.escapiaUnitId}
                </span>
              ) : (
                <span class="text-gray-400 dark:text-gray-500">—</span>
              )}
            </Fact>
            <Fact
              term="Synced with Escapia"
              value={dateOrNull(p.escapiaSyncedAt)}
            />
            <Fact
              term="Claimed by"
              value={
                p.assignee
                  ? `${p.assignee.name || p.assignee.email}${p.assignedAt ? `, ${formatDateTime(p.assignedAt)}` : ""}`
                  : null
              }
            />
            {p.linkFailure && (
              <Fact term="Last link failure" class="sm:col-span-2">
                <Badge tone="danger" icon="link_off">
                  {p.linkFailure.escapiaUnitId} not found in Escapia (
                  {formatDateTime(p.linkFailure.failedAt)})
                </Badge>
              </Fact>
            )}
          </>
        )}
      </dl>
    </section>
  );
});

const Facts = component$<{ listing: AdminListingDetail }>(({ listing }) => {
  const p = listing.property;
  const c = listing.contact;
  return (
    <section
      class={sectionCard}
      aria-labelledby="listing-facts"
      data-testid="listing-facts"
    >
      <h3 id="listing-facts" class={label}>
        Facts
      </h3>
      <dl class="grid gap-4 sm:grid-cols-2">
        <Fact term="Address" value={listing.address} />
        <Fact
          term="City"
          value={[listing.city, listing.country].filter(Boolean).join(", ")}
        />
        <Fact term="Area" value={listing.area?.name ?? null} />
        <Fact
          term="Coordinates"
          value={
            listing.lat !== null && listing.lng !== null
              ? `${listing.lat}, ${listing.lng}`
              : null
          }
        />
        <Fact term="Phone">
          {c.phone ? (
            <a href={`tel:${c.phone}`} class={link}>
              {c.phone}
            </a>
          ) : (
            <span class="text-gray-400 dark:text-gray-500">—</span>
          )}
        </Fact>
        <Fact term="WhatsApp" value={c.whatsapp} />
        <Fact term="Email">
          {c.email ? (
            <a href={`mailto:${c.email}`} class={link}>
              {c.email}
            </a>
          ) : (
            <span class="text-gray-400 dark:text-gray-500">—</span>
          )}
        </Fact>
        <Fact term="Price" value={listingPrice(listing.price)} />
        <Fact term="Rating" value={listingRating(listing.rating)} />
        <Fact
          term="Written in"
          value={labelOf(LOCALES, listing.contentLocale)}
        />
        {p && (
          <>
            <Fact term="Bedrooms" value={p.bedrooms} />
            <Fact term="Bathrooms" value={p.bathrooms} />
            <Fact term="Max guests" value={p.maxOccupancy} />
          </>
        )}
      </dl>
      {listing.description && (
        <div>
          <p class="text-sm text-gray-500 dark:text-gray-400">Description</p>
          <p class="mt-1 text-sm break-words whitespace-pre-line">
            {listing.description}
          </p>
        </div>
      )}
    </section>
  );
});

const HouseRules = component$<{ rules: unknown }>(({ rules }) => {
  if (rules === null || rules === undefined)
    return (
      <SnapshotSection
        title="House rules"
        rows={[{ label: "House rules", value: "Not entered yet" }]}
      />
    );
  const rows = describeHouseRules(rules);
  if (rows) return <SnapshotSection title="House rules" rows={rows} />;
  return (
    <section class={sectionCard}>
      <h3 class={label}>House rules</h3>
      <pre class="bg-surface-2 overflow-x-auto rounded-lg border border-gray-200 p-4 text-xs leading-5 dark:border-gray-700">
        {JSON.stringify(rules, null, 2)}
      </pre>
    </section>
  );
});

const ImageTile = component$<{ image: AdminListingImage }>(({ image }) => (
  <li
    class={["flex flex-col gap-2", image.verified ? "" : "opacity-60"]}
    data-testid={`listing-image-${image.id}`}
  >
    <div class="bg-surface-2 relative aspect-[4/3] overflow-hidden rounded-lg ring-1 ring-gray-200 dark:ring-gray-700">
      {image.url ? (
        // Presigned URL (15 min) or the partner's external URL: never send a Referer with it.
        <img
          src={image.url}
          alt={image.altText ?? ""}
          width={image.width ?? 400}
          height={image.height ?? 300}
          loading="lazy"
          referrerPolicy="no-referrer"
          class="size-full object-cover"
        />
      ) : (
        <span class="flex size-full items-center justify-center p-2 text-center text-xs text-gray-500 dark:text-gray-400">
          No image file
        </span>
      )}
    </div>
    <div class="flex flex-wrap items-center gap-1">
      <Badge>#{image.sortOrder}</Badge>
      {image.isCover && (
        <Badge tone="info" icon="star">
          Cover
        </Badge>
      )}
      {!image.verified && (
        <Badge tone="warning" icon="warning">
          Unverified upload
        </Badge>
      )}
    </div>
    {image.altText && (
      <p class="text-xs break-words text-gray-500 dark:text-gray-400">
        {image.altText}
      </p>
    )}
  </li>
));

const Images = component$<{ listing: AdminListingDetail }>(({ listing }) => (
  <section
    class={sectionCard}
    aria-labelledby="listing-images"
    data-testid="listing-images"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 id="listing-images" class={label}>
        Images ({listing.images.length})
      </h3>
      {listing.images.length > 0 && (
        // A full load re-runs the loader, which signs fresh URLs (they expire after 15 minutes).
        <a
          href={`/sites/rpn/listings/${listing.id}/`}
          class="text-sm font-semibold text-sky-700 hover:underline dark:text-sky-300 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
          data-testid="listing-images-reload"
        >
          Reload images
        </a>
      )}
    </div>
    {listing.images.length === 0 ? (
      <p class={mutedText}>No images.</p>
    ) : (
      <>
        {listing.images.some((i) => !i.verified) && (
          <p class={mutedText}>
            Unverified uploads are temporary: RockyPoint.net removes them within
            24 hours unless they are confirmed.
          </p>
        )}
        <ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {listing.images.map((image) => (
            <ImageTile key={image.id} image={image} />
          ))}
        </ul>
      </>
    )}
  </section>
));

const Intakes = component$<{ listing: AdminListingDetail }>(({ listing }) => (
  <section
    class={sectionCard}
    aria-labelledby="listing-intakes"
    data-testid="listing-intakes"
  >
    <h3 id="listing-intakes" class={label}>
      Intake history
    </h3>
    {listing.intakes.length === 0 ? (
      <p class={mutedText}>No intake submitted.</p>
    ) : (
      <ol class="flex flex-col divide-y divide-gray-200 dark:divide-gray-700">
        {listing.intakes.map((intake, i) => (
          <li
            key={intake.id}
            class="flex flex-col gap-1 py-2 first:pt-0 last:pb-0"
          >
            <span class="flex flex-wrap items-center gap-2 text-sm font-medium">
              Submitted {formatDateTime(intake.submittedAt)}
              {i === 0 && <Badge tone="info">Latest</Badge>}
            </span>
            <span class="font-mono text-xs break-all text-gray-500 dark:text-gray-400">
              {intake.id}
              {intake.submittedByClerkUserId &&
                ` · by ${intake.submittedByClerkUserId}`}
            </span>
          </li>
        ))}
      </ol>
    )}
    {listing.latestIntakePayload !== null &&
      listing.latestIntakePayload !== undefined && (
        <details class="text-sm">
          <summary class="cursor-pointer font-semibold text-sky-700 dark:text-sky-300 pointer-coarse:min-h-11">
            Latest intake as submitted (JSON)
          </summary>
          <pre class="bg-surface-2 mt-2 max-h-120 overflow-auto rounded-lg border border-gray-200 p-4 text-xs leading-5 dark:border-gray-700">
            {JSON.stringify(listing.latestIntakePayload, null, 2)}
          </pre>
        </details>
      )}
  </section>
));

export default component$(() => {
  const page = useListing();
  const { listing, error } = page.value;
  const back = (
    <Link
      href="/sites/rpn/listings/"
      class="inline-flex items-center gap-1 self-start px-1 text-sm font-medium text-gray-600 hover:text-sky-700 dark:text-gray-300 dark:hover:text-sky-300 pointer-coarse:min-h-11"
    >
      <span class="material-symbols-rounded text-base" aria-hidden="true">
        chevron_left
      </span>
      All listings
    </Link>
  );

  if (!listing) {
    return (
      <div class="flex flex-col gap-4">
        {back}
        {error && (
          <Alert tone="danger" icon="error" role="alert" testId="listing-error">
            {error}
          </Alert>
        )}
      </div>
    );
  }

  const state = listingStateBadge(listing);
  const escapia = escapiaBadge(
    listing.property && {
      strategy: listing.property.strategy,
      escapiaStatus: listing.property.escapiaStatus,
      linkFailed: listing.property.linkFailure !== null,
    },
  );

  return (
    <div class="flex flex-col gap-6" data-testid="listing-detail">
      {back}
      <header class="flex flex-col gap-3 px-1 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <p class="text-xs font-semibold tracking-wide text-sky-700 uppercase dark:text-sky-300">
            {labelOf(LISTING_TYPE_SINGULAR, listing.type)}
          </p>
          <h2 class={heading({ level: "page", class: "mt-1 break-words" })}>
            {listing.name}
          </h2>
          <p class="mt-1 text-sm">
            <Link
              href={`/sites/rpn/partners/${listing.partner.id}/`}
              class={link}
              data-testid="listing-company"
            >
              {listing.partner.companyName}
            </Link>
          </p>
          <p
            class="mt-1 font-mono text-xs break-all text-gray-500 dark:text-gray-400"
            data-testid="listing-public-path"
          >
            {listing.publicPath
              ? listing.publicPath
              : isPlaceholderSlug(listing.slug)
                ? "No public URL yet"
                : `${listing.slug} (not public)`}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <span class="flex flex-wrap gap-1 sm:justify-end">
            <Badge tone={state.tone}>{state.label}</Badge>
            {escapia && <Badge tone={escapia.tone}>{escapia.label}</Badge>}
          </span>
          {listing.openReviewRequestId && (
            <Link
              href={`/sites/rpn/requests/${listing.openReviewRequestId}/`}
              class={button({ intent: "primary", size: "sm" })}
              data-testid="listing-review-now"
            >
              Review now
            </Link>
          )}
        </div>
      </header>

      <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Visibility listing={listing} />
        <Lifecycle listing={listing} />
      </div>

      <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Facts listing={listing} />
        {listing.property ? (
          <HouseRules rules={listing.property.houseRules} />
        ) : (
          <Intakes listing={listing} />
        )}
      </div>

      <Images listing={listing} />

      <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
        <section
          class={sectionCard}
          aria-labelledby="listing-reviews"
          data-testid="listing-reviews"
        >
          <h3 id="listing-reviews" class={label}>
            Review requests
          </h3>
          {listing.reviewRequests.length === 0 ? (
            <p class={mutedText}>
              This listing hasn't been sent for review yet.
            </p>
          ) : (
            <ReviewHistory
              items={listing.reviewRequests}
              testId="listing-history"
            />
          )}
        </section>
        {listing.property && <Intakes listing={listing} />}
      </div>

      <section
        class={card({
          class:
            "flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between",
        })}
        aria-labelledby="listing-inquiries"
      >
        <div>
          <h3 id="listing-inquiries" class={label}>
            Inquiries
          </h3>
          <p class="mt-1 text-sm" data-testid="listing-inquiry-count">
            {listing.inquiryCount === 0
              ? "No inquiries on this listing."
              : `${listing.inquiryCount.toLocaleString("en-US")} ${listing.inquiryCount === 1 ? "inquiry" : "inquiries"} on this listing.`}
          </p>
        </div>
        {listing.inquiryCount > 0 && (
          <Link
            href={inquiriesHref({ listing: listing.id })}
            class={button({ intent: "secondary", size: "sm" })}
            data-testid="listing-inquiries-link"
          >
            See inquiries
          </Link>
        )}
      </section>
    </div>
  );
});

export const head: DocumentHead = ({ resolveValue }) => {
  const { listing } = resolveValue(useListing);
  return {
    title: `${listing?.name ?? "Listing"} - RockyPoint.net - Oceano Admin`,
  };
};
