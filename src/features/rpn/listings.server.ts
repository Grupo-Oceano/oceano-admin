import type { RequestEventBase, RequestEventCommon } from "@qwik.dev/router";
import { siteRoleOf } from "~/lib/auth/guard.server";
import { rpnApi, rpnCall } from "~/lib/backends/rpn.server";
import { loaderResult } from "~/lib/backends/unwrap.server";
import { searchObject } from "~/lib/crud/search-keys";
import { rpnLoaderOptions } from "./actions.server";
import {
  isUuid,
  type AdminArea,
  type AdminListingDetail,
  type AdminListingListItem,
} from "./contract";
import { RPN_ERROR_CODES } from "./errors";
import { listingsApiQuery, listingsHref, parseListingsView } from "./query";
import { RPN_SITE } from "./roles";

/** What the listing loaders read from the request event (a subset, so tests can fake it). */
type LoaderEvent = Pick<RequestEventBase, "env" | "sharedMap" | "params"> &
  Pick<RequestEventCommon, "redirect" | "url">;

/**
 * `/sites/rpn/listings/`: the view from the URL (never throws; `strategy`/`escapia` drop out for non-property
 * types), one keyset page from `GET /admin/listings` and the area filter's options from `GET /admin/areas`,
 * fetched in parallel. A failed area list only empties the area select; the table keeps its own error. No rpn
 * grant (the layout shows 403) → empty, the API is not called.
 */
export async function loadListings(ev: LoaderEvent) {
  const view = parseListingsView(searchObject(ev.url.searchParams));
  const empty = {
    view,
    items: [] as AdminListingListItem[],
    areas: [] as AdminArea[],
    firstHref: null as string | null,
    nextHref: null as string | null,
    error: null as string | null,
  };
  if (!siteRoleOf(ev, RPN_SITE)) return empty;
  const [page, areas] = await Promise.all([
    rpnCall(ev, rpnApi.listings(listingsApiQuery(view))),
    rpnCall(ev, rpnApi.areas()),
  ]);
  const { data, error } = loaderResult(ev, page, rpnLoaderOptions);
  return {
    view,
    items: data?.items ?? [],
    areas: areas[1]?.items ?? [],
    firstHref: view.cursor ? listingsHref({ ...view, cursor: "" }) : null,
    nextHref: data?.nextCursor
      ? listingsHref({ ...view, cursor: data.nextCursor })
      : null,
    error,
  };
}

/**
 * `/sites/rpn/listings/[id]/`: one listing from `GET /admin/listings/:id`. A param that isn't a uuid never
 * reaches the API; it reads as "doesn't exist", like the API's 404 `listing_not_found` and its 400 for a uuid
 * that isn't v4.
 */
export async function loadListing(
  ev: LoaderEvent,
): Promise<{ listing: AdminListingDetail | null; error: string | null }> {
  const id = ev.params.id;
  if (!isUuid(id))
    return { listing: null, error: RPN_ERROR_CODES.listing_not_found };
  if (!siteRoleOf(ev, RPN_SITE)) return { listing: null, error: null };
  const result = await rpnCall(ev, rpnApi.listing(id.toLowerCase()));
  if (result[0]?.status === 400)
    return { listing: null, error: RPN_ERROR_CODES.listing_not_found };
  const { data, error } = loaderResult(ev, result, rpnLoaderOptions);
  return { listing: data, error };
}
