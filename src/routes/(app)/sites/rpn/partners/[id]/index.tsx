import { component$ } from "@qwik.dev/core";
import { Link, routeLoader$, type DocumentHead } from "@qwik.dev/router";
import {
  Alert,
  Avatar,
  Badge,
  button,
  card,
  DataTable,
  heading,
  type Column,
} from "~/components/ui";
import type {
  AdminPartnerDetail,
  AdminPartnerListingItem,
  AdminReviewHistoryItem,
} from "~/features/rpn/contract";
import {
  labelOf,
  LISTING_TYPE_LABEL,
  PARTNER_STATES,
  partnerStateTone,
  REQUEST_STATUS,
  requestTone,
  STRATEGY_SHORT,
} from "~/features/rpn/labels";
import {
  externalHref,
  listingStateBadge,
  openRequestOf,
} from "~/features/rpn/partners";
import { loadPartner } from "~/features/rpn/partners.server";
import { inquiriesHref, listingsHref } from "~/features/rpn/query";
import { formatDateTime } from "~/lib/utils/format";

/** One partner company: profile, review history, its listings (plan §1.4). Read-only. */
export const usePartner = routeLoader$((ev) => loadPartner(ev));

const label =
  "text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400";
const link =
  "font-medium text-sky-700 hover:underline dark:text-sky-300 break-all";

/** A label/value pair in a `<dl>`; an empty value shows a muted dash. */
const Fact = component$<{
  term: string;
  value?: string | null;
  testId?: string;
}>(({ term, value, testId }) => (
  <div class="min-w-0">
    <dt class="text-sm text-gray-500 dark:text-gray-400">{term}</dt>
    <dd
      class="font-medium break-words text-gray-900 dark:text-white"
      data-testid={testId}
    >
      {value || <span class="text-gray-400 dark:text-gray-500">—</span>}
    </dd>
  </div>
));

const Company = component$<{ partner: AdminPartnerDetail }>(({ partner }) => {
  const website = externalHref(partner.website);
  return (
    <section
      class={card({ class: "flex flex-col gap-4 p-5" })}
      aria-labelledby="partner-company"
      data-testid="partner-company"
    >
      <h3 id="partner-company" class={label}>
        Company
      </h3>
      <div class="flex items-center gap-4">
        {partner.logoUrl ? (
          // Presigned URL (15 min): never leak it in a Referer.
          <img
            src={partner.logoUrl}
            alt={`${partner.companyName} logo`}
            width={64}
            height={64}
            referrerPolicy="no-referrer"
            class="size-16 shrink-0 rounded-lg bg-white object-contain ring-1 ring-gray-200 dark:ring-gray-700"
          />
        ) : (
          <Avatar size="lg" name={partner.companyName} />
        )}
        <div class="min-w-0">
          <p class="font-semibold break-words text-gray-900 dark:text-white">
            {partner.companyName}
          </p>
          {partner.legalName && (
            <p class="text-sm break-words text-gray-500 dark:text-gray-400">
              {partner.legalName}
            </p>
          )}
        </div>
      </div>
      <dl class="grid gap-4 sm:grid-cols-2">
        <Fact term="RFC" value={partner.taxId} />
        <div class="min-w-0">
          <dt class="text-sm text-gray-500 dark:text-gray-400">
            Contact email
          </dt>
          <dd>
            <a
              href={`mailto:${partner.contactEmail}`}
              class={link}
              data-testid="partner-email"
            >
              {partner.contactEmail}
            </a>
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-sm text-gray-500 dark:text-gray-400">Phone</dt>
          <dd class="font-medium text-gray-900 dark:text-white">
            {partner.contactPhone ? (
              <a href={`tel:${partner.contactPhone}`} class={link}>
                {partner.contactPhone}
              </a>
            ) : (
              <span class="text-gray-400 dark:text-gray-500">—</span>
            )}
          </dd>
        </div>
        <div class="min-w-0">
          <dt class="text-sm text-gray-500 dark:text-gray-400">Website</dt>
          <dd class="font-medium break-words text-gray-900 dark:text-white">
            {website ? (
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer"
                class={link}
                data-testid="partner-website"
              >
                {partner.website}
              </a>
            ) : (
              partner.website || (
                <span class="text-gray-400 dark:text-gray-500">—</span>
              )
            )}
          </dd>
        </div>
        <div class="min-w-0 sm:col-span-2">
          <dt class="text-sm text-gray-500 dark:text-gray-400">Clerk org id</dt>
          <dd
            class="font-mono text-sm break-all text-gray-900 select-all dark:text-white"
            data-testid="partner-clerk-org"
          >
            {partner.clerkOrgId}
          </dd>
        </div>
        <Fact term="Signed up" value={formatDateTime(partner.createdAt)} />
        <Fact
          term="Profile completed"
          value={
            partner.profileCompletedAt &&
            formatDateTime(partner.profileCompletedAt)
          }
        />
        {partner.archivedAt && (
          <Fact term="Archived" value={formatDateTime(partner.archivedAt)} />
        )}
        <Fact
          term="Trial ends"
          value={partner.trialEndsAt && formatDateTime(partner.trialEndsAt)}
        />
      </dl>
    </section>
  );
});

const HistoryItem = component$<{ item: AdminReviewHistoryItem }>(({ item }) => (
  <li
    class="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
    data-testid={`partner-history-${item.id}`}
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <Link
        href={`/sites/rpn/requests/${item.id}/`}
        class="text-sm font-medium text-sky-700 hover:underline dark:text-sky-300"
      >
        Sent {formatDateTime(item.createdAt)}
      </Link>
      <Badge tone={requestTone(item.status)}>
        {labelOf(REQUEST_STATUS, item.status)}
      </Badge>
    </div>
    {item.reviewedAt && (
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Decided {formatDateTime(item.reviewedAt)}
        {item.reviewer && ` by ${item.reviewer.name || item.reviewer.email}`}
      </p>
    )}
    {item.reviewNotes && (
      <p class="text-sm whitespace-pre-line">{item.reviewNotes}</p>
    )}
  </li>
));

const ReviewState = component$<{ partner: AdminPartnerDetail }>(
  ({ partner }) => {
    const open = openRequestOf(partner.reviewHistory);
    return (
      <section
        class={card({ class: "flex flex-col gap-4 p-5" })}
        aria-labelledby="partner-review"
        data-testid="partner-review"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h3 id="partner-review" class={label}>
            Review history
          </h3>
          {open && (
            <Link
              href={`/sites/rpn/requests/${open.id}/`}
              class={button({ intent: "primary", size: "sm" })}
              data-testid="partner-review-now"
            >
              Review now
            </Link>
          )}
        </div>
        {partner.reviewHistory.length === 0 ? (
          <p class="text-sm text-gray-500 dark:text-gray-400">
            This company hasn't sent its profile for review yet.
          </p>
        ) : (
          <ol class="flex flex-col divide-y divide-gray-200 dark:divide-gray-700">
            {partner.reviewHistory.map((item) => (
              <HistoryItem key={item.id} item={item} />
            ))}
          </ol>
        )}
      </section>
    );
  },
);

const ListingName = component$<{ row: AdminPartnerListingItem }>(({ row }) => (
  <Link
    href={`/sites/rpn/listings/${row.id}/`}
    class="flex min-w-0 flex-col font-medium text-sky-700 hover:underline dark:text-sky-300"
    data-testid={`partner-listing-${row.id}`}
  >
    <span class="truncate">{row.name}</span>
    <span class="text-xs font-normal text-gray-500 dark:text-gray-400">
      {labelOf(LISTING_TYPE_LABEL, row.type)}
    </span>
  </Link>
));

const ListingState = component$<{ row: AdminPartnerListingItem }>(({ row }) => {
  const badge = listingStateBadge(row);
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
});

const ListingStrategy = component$<{ row: AdminPartnerListingItem }>(
  ({ row }) => (
    <span class="text-sm">
      {row.strategy ? labelOf(STRATEGY_SHORT, row.strategy) : "—"}
    </span>
  ),
);

const ListingArea = component$<{ row: AdminPartnerListingItem }>(({ row }) => (
  <span class="text-sm">{row.area?.name ?? "—"}</span>
));

const listingColumns: Column<AdminPartnerListingItem>[] = [
  { key: "name", header: "Listing", cell: ListingName },
  { key: "status", header: "State", cell: ListingState },
  {
    key: "strategy",
    header: "Management",
    cell: ListingStrategy,
    hideBelow: "md",
  },
  { key: "area", header: "Area", cell: ListingArea, hideBelow: "sm" },
];

export default component$(() => {
  const page = usePartner();
  const { partner, error } = page.value;
  const back = (
    <Link
      href="/sites/rpn/partners/"
      class="inline-flex items-center gap-1 self-start px-1 text-sm font-medium text-gray-600 hover:text-sky-700 dark:text-gray-300 dark:hover:text-sky-300 pointer-coarse:min-h-11"
    >
      <span class="material-symbols-rounded text-base" aria-hidden="true">
        chevron_left
      </span>
      All partners
    </Link>
  );

  if (!partner) {
    return (
      <div class="flex flex-col gap-4">
        {back}
        {error && (
          <Alert tone="danger" icon="error" role="alert" testId="partner-error">
            {error}
          </Alert>
        )}
      </div>
    );
  }

  return (
    <div class="flex flex-col gap-6" data-testid="partner-detail">
      {back}
      <header class="flex flex-col gap-3 px-1 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <p class="text-xs font-semibold tracking-wide text-sky-700 uppercase dark:text-sky-300">
            Partner company
          </p>
          <h2 class={heading({ level: "page", class: "mt-1 break-words" })}>
            {partner.companyName}
          </h2>
        </div>
        <Badge tone={partnerStateTone(partner.state)}>
          {labelOf(PARTNER_STATES, partner.state)}
        </Badge>
      </header>

      <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Company partner={partner} />
        <ReviewState partner={partner} />
      </div>

      <section class="flex flex-col gap-3" aria-labelledby="partner-listings">
        <div class="flex flex-wrap items-center justify-between gap-2 px-1">
          <h3 id="partner-listings" class={heading({ level: "section" })}>
            Listings
          </h3>
          <Link
            href={listingsHref({ partner: partner.id })}
            class="text-sm font-semibold text-sky-700 hover:underline dark:text-sky-300"
            data-testid="partner-all-listings"
          >
            {partner.listingsTruncated
              ? "Only the newest 100 show here. See all in Listings"
              : "Open in Listings"}
          </Link>
        </div>
        <DataTable
          columns={listingColumns}
          rows={partner.listings}
          rowKey="id"
          emptyText="This company has no listings yet."
          testId="partner-listings"
        />
      </section>

      <section
        class={card({
          class:
            "flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between",
        })}
        aria-labelledby="partner-inquiries"
      >
        <div>
          <h3 id="partner-inquiries" class={label}>
            Inquiries
          </h3>
          <p class="mt-1 text-sm" data-testid="partner-inquiry-count">
            {partner.inquiryCount === 0
              ? "No inquiries on this company's listings."
              : `${partner.inquiryCount.toLocaleString("en-US")} ${partner.inquiryCount === 1 ? "inquiry" : "inquiries"} on this company's listings.`}
          </p>
        </div>
        {partner.inquiryCount > 0 && (
          <Link
            href={inquiriesHref({ partner: partner.id })}
            class={button({ intent: "secondary", size: "sm" })}
            data-testid="partner-inquiries-link"
          >
            See inquiries
          </Link>
        )}
      </section>
    </div>
  );
});

export const head: DocumentHead = ({ resolveValue }) => {
  const { partner } = resolveValue(usePartner);
  return {
    title: `${partner?.companyName ?? "Partner"} - RockyPoint.net - Oceano Admin`,
  };
};
