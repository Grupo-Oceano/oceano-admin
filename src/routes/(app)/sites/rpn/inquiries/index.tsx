import { $, component$, useSignal } from "@qwik.dev/core";
import {
  Link,
  routeLoader$,
  useNavigate,
  type DocumentHead,
} from "@qwik.dev/router";
import KeysetFooter from "~/components/modules/rpn/KeysetFooter";
import {
  Badge,
  Button,
  button,
  DataTable,
  Input,
  type Column,
} from "~/components/ui";
import {
  INQUIRY_STATUSES,
  type AdminInquiryListItem,
} from "~/features/rpn/contract";
import {
  inquiriesEmptyText,
  inquiriesFiltered,
  inquiryChipNames,
  inquiryStatusTone,
  inquiryStayLabel,
  noInquiriesAtAll,
  partySizeLabel,
} from "~/features/rpn/inquiries";
import { loadInquiries } from "~/features/rpn/inquiries.server";
import { INQUIRY_STATUS, labelOf } from "~/features/rpn/labels";
import { inquiriesHref, inquiriesQuery } from "~/features/rpn/query";
import { searchKeys } from "~/lib/crud/search-keys";
import { formatDateTime } from "~/lib/utils/format";

/** Guest inquiries on every listing, read-only: status, company, listing, search and cursor live in the URL (plan §1.7). */
export const useInquiries = routeLoader$((ev) => loadInquiries(ev), {
  search: searchKeys(inquiriesQuery),
});

const link = "font-medium text-sky-700 hover:underline dark:text-sky-300";
const muted = "text-xs font-normal text-gray-500 dark:text-gray-400";
const chip =
  "bg-surface-3 inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium text-gray-700 hover:text-sky-700 dark:text-gray-200 dark:hover:text-sky-300 pointer-coarse:min-h-11";

const Guest = component$<{ row: AdminInquiryListItem }>(({ row }) => (
  <Link
    href={`/sites/rpn/inquiries/${row.id}/`}
    class={["flex min-w-0 flex-col", link]}
    data-testid={`inquiry-${row.id}`}
  >
    <span class="truncate">{row.guestName}</span>
    <span class={["truncate", muted]}>{row.guestEmail}</span>
  </Link>
));

const Listing = component$<{ row: AdminInquiryListItem }>(({ row }) => (
  <span class="flex max-w-60 min-w-0 flex-col text-sm">
    <Link
      href={`/sites/rpn/listings/${row.listing.id}/`}
      class={["truncate", link]}
    >
      {row.listing.name}
    </Link>
    <Link
      href={`/sites/rpn/partners/${row.partner.id}/`}
      class={["truncate hover:underline", muted]}
    >
      {row.partner.companyName}
    </Link>
  </span>
));

const Dates = component$<{ row: AdminInquiryListItem }>(({ row }) => {
  const stay = inquiryStayLabel(row.checkinDate, row.checkoutDate);
  const party = partySizeLabel(row.partySize);
  if (!stay && !party)
    return <span class="text-gray-400 dark:text-gray-500">—</span>;
  return (
    <span class="flex flex-col text-sm">
      {stay && <span class="whitespace-nowrap">{stay}</span>}
      {party && <span class={muted}>{party}</span>}
    </span>
  );
});

const Status = component$<{ row: AdminInquiryListItem }>(({ row }) => (
  <Badge tone={inquiryStatusTone(row.status)}>
    {labelOf(INQUIRY_STATUS, row.status)}
  </Badge>
));

const Received = component$<{ row: AdminInquiryListItem }>(({ row }) => (
  <span class="text-sm whitespace-nowrap">{formatDateTime(row.createdAt)}</span>
));

const columns: Column<AdminInquiryListItem>[] = [
  { key: "guestName", header: "Guest", cell: Guest },
  { key: "listing", header: "Listing", cell: Listing, hideBelow: "md" },
  { key: "checkinDate", header: "Dates", cell: Dates, hideBelow: "lg" },
  { key: "status", header: "Status", cell: Status },
  { key: "createdAt", header: "Received", cell: Received, hideBelow: "sm" },
];

const pill = (active: boolean) =>
  button({ intent: active ? "primary" : "secondary", size: "sm" });

export default component$(() => {
  const inquiries = useInquiries();
  const { view, items, firstHref, nextHref, error } = inquiries.value;
  const nav = useNavigate();
  const busy = useSignal(false);
  const names = inquiryChipNames(items);

  // Progressive enhancement: without JS the form GETs this page (empty values included); with JS the
  // canonical href (fixed order, defaults dropped, cursor reset) replaces it, without a full reload.
  const search$ = $(async (_: SubmitEvent, form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    busy.value = true;
    try {
      await nav(inquiriesHref({ ...inquiriesQuery.parse(data), cursor: "" }));
    } finally {
      busy.value = false;
    }
  });

  return (
    <div class="flex flex-col gap-3">
      <p class="px-1 text-sm text-gray-500 dark:text-gray-400">
        Guest inquiries on every listing, newest first. Read-only: partners
        answer them from their own inbox.
      </p>
      <DataTable
        columns={columns}
        rows={items}
        error={error}
        rowKey="id"
        emptyText={inquiriesEmptyText(view)}
        class={busy.value ? "opacity-60" : undefined}
        testId="inquiries"
      >
        <div
          q:slot="toolbar"
          class="flex flex-col gap-3 border-b border-gray-200 p-3 dark:border-gray-700"
        >
          <nav aria-label="Inquiry status" class="flex flex-wrap gap-2">
            {(["", ...INQUIRY_STATUSES] as const).map((status) => (
              <Link
                key={status || "all"}
                href={inquiriesHref({ ...view, status, cursor: "" })}
                aria-current={view.status === status ? "page" : undefined}
                class={pill(view.status === status)}
                data-testid={`inquiries-status-${status || "all"}`}
              >
                {status ? INQUIRY_STATUS[status] : "All"}
              </Link>
            ))}
          </nav>
          <form
            key={inquiriesHref({ ...view, cursor: "" })}
            method="get"
            action="/sites/rpn/inquiries/"
            preventdefault:submit
            onSubmit$={search$}
            role="search"
            class="flex flex-col gap-2 sm:flex-row sm:items-center"
            data-testid="inquiries-search"
          >
            {view.status && (
              <input type="hidden" name="status" value={view.status} />
            )}
            {view.partner && (
              <input type="hidden" name="partner" value={view.partner} />
            )}
            {view.listing && (
              <input type="hidden" name="listing" value={view.listing} />
            )}
            <Input
              type="search"
              name="q"
              icon="search"
              value={view.q}
              maxLength={100}
              placeholder="Guest name or email"
              aria-label="Search inquiries"
              class="min-w-0 sm:flex-1"
              testId="inquiries-q"
            />
            <Button
              type="submit"
              intent="secondary"
              loading={busy.value}
              testId="inquiries-apply"
            >
              Search
            </Button>
          </form>
          {inquiriesFiltered(view) && (
            <div class="flex flex-wrap items-center gap-2 text-sm">
              {view.partner && (
                <Link
                  href={inquiriesHref({ ...view, partner: "", cursor: "" })}
                  class={chip}
                  aria-label={`Remove company filter (${names.partner})`}
                  data-testid="inquiries-partner-chip"
                >
                  Company: {names.partner}
                  <span
                    class="material-symbols-rounded text-base"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </Link>
              )}
              {view.listing && (
                <Link
                  href={inquiriesHref({ ...view, listing: "", cursor: "" })}
                  class={chip}
                  aria-label={`Remove listing filter (${names.listing})`}
                  data-testid="inquiries-listing-chip"
                >
                  Listing: {names.listing}
                  <span
                    class="material-symbols-rounded text-base"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </Link>
              )}
              {view.q && (
                <span class="text-gray-500 dark:text-gray-400">
                  Results for “{view.q}”.
                </span>
              )}
              <Link
                href={inquiriesHref({})}
                class="font-semibold text-sky-700 hover:underline dark:text-sky-300 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                data-testid="inquiries-clear"
              >
                Clear filters
              </Link>
            </div>
          )}
          {!error && noInquiriesAtAll(view, items) && (
            <p
              class="text-sm text-gray-500 dark:text-gray-400"
              data-testid="inquiries-form-note"
            >
              Guests send inquiries from listing pages on RockyPoint.net. If the
              public inquiry form isn't live yet, this list stays empty.
            </p>
          )}
        </div>
        <KeysetFooter
          q:slot="footer"
          firstHref={firstHref}
          nextHref={nextHref}
          testId="inquiries"
        />
      </DataTable>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Inquiries - RockyPoint.net - Oceano Admin",
};
