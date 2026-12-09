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
  Select,
  type Column,
} from "~/components/ui";
import {
  ADMIN_PARTNER_STATES,
  ADMIN_SORTS,
  type AdminPartnerListItem,
} from "~/features/rpn/contract";
import {
  labelOf,
  PARTNER_STATES,
  partnerStateTone,
  SORT_LABEL,
} from "~/features/rpn/labels";
import {
  listingCountsSummary,
  partnersEmptyText,
} from "~/features/rpn/partners";
import { loadPartners } from "~/features/rpn/partners.server";
import { partnersHref, partnersQuery } from "~/features/rpn/query";
import { searchKeys } from "~/lib/crud/search-keys";
import { formatDateTime } from "~/lib/utils/format";

/** Partner companies: state, search, sort and keyset cursor all live in the URL (plan §1.3). */
export const usePartners = routeLoader$((ev) => loadPartners(ev), {
  search: searchKeys(partnersQuery),
});

const Company = component$<{ row: AdminPartnerListItem }>(({ row }) => (
  <Link
    href={`/sites/rpn/partners/${row.id}/`}
    class="flex min-w-0 flex-col font-medium text-sky-700 hover:underline dark:text-sky-300"
    data-testid={`partner-${row.id}`}
  >
    <span class="truncate">{row.companyName}</span>
    {row.legalName && (
      <span class="truncate text-xs font-normal text-gray-500 dark:text-gray-400">
        {row.legalName}
      </span>
    )}
  </Link>
));

const State = component$<{ row: AdminPartnerListItem }>(({ row }) => (
  <Badge tone={partnerStateTone(row.state)}>
    {labelOf(PARTNER_STATES, row.state)}
  </Badge>
));

const Listings = component$<{ row: AdminPartnerListItem }>(({ row }) => (
  <span class="text-sm">{listingCountsSummary(row.listingCounts)}</span>
));

const Contact = component$<{ row: AdminPartnerListItem }>(({ row }) => (
  <span class="block max-w-60 truncate text-sm">{row.contactEmail}</span>
));

const Joined = component$<{ row: AdminPartnerListItem }>(({ row }) => (
  <span class="text-sm whitespace-nowrap">{formatDateTime(row.createdAt)}</span>
));

const columns: Column<AdminPartnerListItem>[] = [
  { key: "companyName", header: "Company", cell: Company },
  { key: "state", header: "State", cell: State },
  { key: "listingCounts", header: "Listings", cell: Listings, hideBelow: "md" },
  { key: "contactEmail", header: "Contact", cell: Contact, hideBelow: "lg" },
  { key: "createdAt", header: "Joined", cell: Joined, hideBelow: "sm" },
];

const pill = (active: boolean) =>
  button({ intent: active ? "primary" : "secondary", size: "sm" });

export default component$(() => {
  const partners = usePartners();
  const { view, items, firstHref, nextHref, error } = partners.value;
  const nav = useNavigate();
  const busy = useSignal(false);

  // Progressive enhancement: without JS the form GETs this page (empty values included); with JS the
  // canonical href (fixed order, defaults dropped, cursor reset) replaces it, without a full reload.
  const search$ = $(async (_: SubmitEvent, form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    busy.value = true;
    try {
      await nav(partnersHref({ ...partnersQuery.parse(data), cursor: "" }));
    } finally {
      busy.value = false;
    }
  });

  return (
    <div class="flex flex-col gap-3">
      <p class="px-1 text-sm text-gray-500 dark:text-gray-400">
        Every company that signed up on RockyPoint.net. Approving and rejecting
        happens in Reviews.
      </p>
      <DataTable
        columns={columns}
        rows={items}
        error={error}
        rowKey="id"
        emptyText={partnersEmptyText(view)}
        class={busy.value ? "opacity-60" : undefined}
        testId="partners"
      >
        <div
          q:slot="toolbar"
          class="flex flex-col gap-3 border-b border-gray-200 p-3 dark:border-gray-700"
        >
          <nav aria-label="Company state" class="flex flex-wrap gap-2">
            {(["", ...ADMIN_PARTNER_STATES] as const).map((state) => (
              <Link
                key={state || "all"}
                href={partnersHref({ ...view, state, cursor: "" })}
                aria-current={view.state === state ? "page" : undefined}
                class={pill(view.state === state)}
                data-testid={`partners-state-${state || "all"}`}
              >
                {state ? PARTNER_STATES[state] : "All"}
              </Link>
            ))}
          </nav>
          <form
            method="get"
            action="/sites/rpn/partners/"
            preventdefault:submit
            onSubmit$={search$}
            role="search"
            class="flex flex-col gap-2 sm:flex-row sm:items-center"
            data-testid="partners-search"
          >
            {view.state && (
              <input type="hidden" name="state" value={view.state} />
            )}
            <Input
              type="search"
              name="q"
              icon="search"
              value={view.q}
              maxLength={100}
              placeholder="Company, legal name, email, RFC or Clerk org id"
              aria-label="Search companies"
              class="min-w-0 sm:flex-1"
              testId="partners-q"
            />
            <div class="flex gap-2">
              <Select
                name="sort"
                aria-label="Sort"
                class="min-w-40"
                testId="partners-sort"
              >
                {ADMIN_SORTS.map((sort) => (
                  <option key={sort} value={sort} selected={view.sort === sort}>
                    {SORT_LABEL[sort]}
                  </option>
                ))}
              </Select>
              <Button
                type="submit"
                intent="secondary"
                loading={busy.value}
                testId="partners-apply"
              >
                Search
              </Button>
            </div>
          </form>
          {view.q && (
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Results for “{view.q}”.{" "}
              <Link
                href={partnersHref({ ...view, q: "", cursor: "" })}
                class="font-semibold text-sky-700 hover:underline dark:text-sky-300"
                data-testid="partners-clear-q"
              >
                Clear search
              </Link>
            </p>
          )}
        </div>
        <KeysetFooter
          q:slot="footer"
          firstHref={firstHref}
          nextHref={nextHref}
          testId="partners"
        />
      </DataTable>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Partners - RockyPoint.net - Oceano Admin",
};
