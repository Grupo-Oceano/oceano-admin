import { $, component$, useSignal, useTask$ } from "@qwik.dev/core";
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
  DataTable,
  Field,
  Input,
  Label,
  Select,
  type Column,
} from "~/components/ui";
import {
  ADMIN_ESCAPIA_FILTERS,
  ADMIN_SORTS,
  LISTING_STATUSES,
  LISTING_TYPES,
  LISTING_VISIBILITIES,
  PROPERTY_STRATEGIES,
  type AdminListingListItem,
} from "~/features/rpn/contract";
import {
  ESCAPIA_FILTER_LABEL,
  labelOf,
  LISTING_STATUS,
  LISTING_TYPE_LABEL,
  LISTING_TYPE_SINGULAR,
  SORT_LABEL,
  STRATEGY_SHORT,
  VISIBILITY_LABEL,
} from "~/features/rpn/labels";
import {
  areaOptions,
  escapiaBadge,
  isPlaceholderSlug,
  listingsEmptyText,
  listingsFiltered,
  partnerChipName,
} from "~/features/rpn/listings";
import { loadListings } from "~/features/rpn/listings.server";
import { listingStateBadge } from "~/features/rpn/partners";
import {
  listingsHref,
  listingsQuery,
  parseListingsView,
} from "~/features/rpn/query";
import { searchKeys } from "~/lib/crud/search-keys";
import { formatDateTime } from "~/lib/utils/format";

/** Every listing of every company: filters, search, sort and keyset cursor all live in the URL (plan §1.5). */
export const useListings = routeLoader$((ev) => loadListings(ev), {
  search: searchKeys(listingsQuery),
});

const link = "font-medium text-sky-700 hover:underline dark:text-sky-300";
const muted = "text-xs font-normal text-gray-500 dark:text-gray-400";

const Name = component$<{ row: AdminListingListItem }>(({ row }) => (
  <Link
    href={`/sites/rpn/listings/${row.id}/`}
    class={["flex min-w-0 flex-col", link]}
    data-testid={`listing-${row.id}`}
  >
    <span class="truncate">{row.name}</span>
    <span class={["truncate", muted]}>
      {isPlaceholderSlug(row.slug) ? "No public URL yet" : row.slug}
    </span>
  </Link>
));

const Company = component$<{ row: AdminListingListItem }>(({ row }) => (
  <Link
    href={`/sites/rpn/partners/${row.partner.id}/`}
    class={["block max-w-56 truncate text-sm", link]}
  >
    {row.partner.companyName}
  </Link>
));

const Type = component$<{ row: AdminListingListItem }>(({ row }) => (
  <span class="text-sm">{labelOf(LISTING_TYPE_SINGULAR, row.type)}</span>
));

const State = component$<{ row: AdminListingListItem }>(({ row }) => {
  const state = listingStateBadge(row);
  const escapia = escapiaBadge(row.property);
  return (
    <span class="flex flex-col items-start gap-1">
      <Badge tone={state.tone}>{state.label}</Badge>
      {escapia && (
        <Badge tone={escapia.tone} testId={`listing-escapia-${row.id}`}>
          {escapia.label}
        </Badge>
      )}
    </span>
  );
});

const Area = component$<{ row: AdminListingListItem }>(({ row }) => (
  <span class="text-sm">{row.area?.name ?? "—"}</span>
));

const Updated = component$<{ row: AdminListingListItem }>(({ row }) => (
  <span class="text-sm whitespace-nowrap">
    {formatDateTime(row.updatedAt ?? row.createdAt)}
  </span>
));

const columns: Column<AdminListingListItem>[] = [
  { key: "name", header: "Listing", cell: Name },
  { key: "partner", header: "Company", cell: Company, hideBelow: "md" },
  { key: "type", header: "Type", cell: Type, hideBelow: "sm" },
  { key: "status", header: "State", cell: State },
  { key: "area", header: "Area", cell: Area, hideBelow: "lg" },
  { key: "updatedAt", header: "Updated", cell: Updated, hideBelow: "lg" },
];

const option = (value: string, label: string, current: string) => (
  <option key={value || "all"} value={value} selected={current === value}>
    {label}
  </option>
);

export default component$(() => {
  const listings = useListings();
  const { view, items, areas, firstHref, nextHref, error } = listings.value;
  const nav = useNavigate();
  const busy = useSignal(false);
  // Strategy and Escapia only filter properties: the selects switch off while another type is chosen.
  const type = useSignal<string>(view.type);
  useTask$(({ track }) => {
    type.value = track(() => listings.value.view.type);
  });
  const notProperty = type.value !== "" && type.value !== "property";

  // Progressive enhancement: without JS the form GETs this page (empty values included); with JS the
  // canonical href (fixed order, defaults dropped, cursor reset) replaces it, without a full reload.
  const apply$ = $(async (_: SubmitEvent, form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    busy.value = true;
    try {
      await nav(listingsHref({ ...parseListingsView(data), cursor: "" }));
    } finally {
      busy.value = false;
    }
  });

  return (
    <div class="flex flex-col gap-3">
      <p class="px-1 text-sm text-gray-500 dark:text-gray-400">
        Listings of every company. Live means it would show on RockyPoint.net;
        public means it shows now (live plus an active subscription).
      </p>
      <DataTable
        columns={columns}
        rows={items}
        error={error}
        rowKey="id"
        emptyText={listingsEmptyText(view)}
        class={busy.value ? "opacity-60" : undefined}
        testId="listings"
      >
        <div
          q:slot="toolbar"
          class="flex flex-col gap-3 border-b border-gray-200 p-3 dark:border-gray-700"
        >
          <form
            key={listingsHref({ ...view, cursor: "" })}
            method="get"
            action="/sites/rpn/listings/"
            preventdefault:submit
            onSubmit$={apply$}
            role="search"
            class="flex flex-col gap-3"
            data-testid="listings-filters"
          >
            {view.partner && (
              <input type="hidden" name="partner" value={view.partner} />
            )}
            <div class="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
              <Field>
                <Label>Type</Label>
                <Select
                  name="type"
                  onChange$={(_, el) => (type.value = el.value)}
                  testId="listings-type"
                >
                  {option("", "All types", view.type)}
                  {LISTING_TYPES.map((t) =>
                    option(t, LISTING_TYPE_LABEL[t], view.type),
                  )}
                </Select>
              </Field>
              <Field>
                <Label>Status</Label>
                <Select name="status" testId="listings-status">
                  {option("", "Any status", view.status)}
                  {LISTING_STATUSES.map((s) =>
                    option(s, LISTING_STATUS[s], view.status),
                  )}
                </Select>
              </Field>
              <Field>
                <Label>Visibility</Label>
                <Select name="visibility" testId="listings-visibility">
                  {option("", "Any", view.visibility)}
                  {LISTING_VISIBILITIES.map((v) =>
                    option(v, VISIBILITY_LABEL[v], view.visibility),
                  )}
                </Select>
              </Field>
              <Field disabled={notProperty}>
                <Label>Management</Label>
                <Select
                  name="strategy"
                  disabled={notProperty}
                  testId="listings-strategy"
                >
                  {option("", "Any", view.strategy)}
                  {PROPERTY_STRATEGIES.map((s) =>
                    option(s, STRATEGY_SHORT[s], view.strategy),
                  )}
                </Select>
              </Field>
              <Field disabled={notProperty}>
                <Label>Escapia</Label>
                <Select
                  name="escapia"
                  disabled={notProperty}
                  testId="listings-escapia"
                >
                  {option("", "Any", view.escapia)}
                  {ADMIN_ESCAPIA_FILTERS.map((e) =>
                    option(e, ESCAPIA_FILTER_LABEL[e], view.escapia),
                  )}
                </Select>
              </Field>
              <Field>
                <Label>Area</Label>
                <Select name="area" testId="listings-area">
                  {option("", "Any area", view.area)}
                  {areaOptions(areas, view.area).map((a) =>
                    option(a.value, a.label, view.area),
                  )}
                </Select>
              </Field>
            </div>
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                type="search"
                name="q"
                icon="search"
                value={view.q}
                maxLength={100}
                placeholder="Name, slug or Escapia unit id"
                aria-label="Search listings"
                class="min-w-0 sm:flex-1"
                testId="listings-q"
              />
              <div class="flex gap-2">
                <Select
                  name="sort"
                  aria-label="Sort"
                  class="min-w-40"
                  testId="listings-sort"
                >
                  {ADMIN_SORTS.map((s) => option(s, SORT_LABEL[s], view.sort))}
                </Select>
                <Button
                  type="submit"
                  intent="secondary"
                  loading={busy.value}
                  testId="listings-apply"
                >
                  Apply
                </Button>
              </div>
            </div>
          </form>
          {listingsFiltered(view) && (
            <div class="flex flex-wrap items-center gap-2 text-sm">
              {view.partner && (
                <Link
                  href={listingsHref({ ...view, partner: "", cursor: "" })}
                  class="bg-surface-3 inline-flex items-center gap-1 rounded-full px-3 py-1 font-medium text-gray-700 hover:text-sky-700 dark:text-gray-200 dark:hover:text-sky-300 pointer-coarse:min-h-11"
                  aria-label={`Remove company filter (${partnerChipName(items)})`}
                  data-testid="listings-partner-chip"
                >
                  Company: {partnerChipName(items)}
                  <span
                    class="material-symbols-rounded text-base"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </Link>
              )}
              <Link
                href={listingsHref({ sort: view.sort })}
                class="font-semibold text-sky-700 hover:underline dark:text-sky-300 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                data-testid="listings-clear"
              >
                Clear filters
              </Link>
            </div>
          )}
        </div>
        <KeysetFooter
          q:slot="footer"
          firstHref={firstHref}
          nextHref={nextHref}
          testId="listings"
        />
      </DataTable>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Listings - RockyPoint.net - Oceano Admin",
};
