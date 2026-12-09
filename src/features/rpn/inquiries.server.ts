import type { RequestEventBase, RequestEventCommon } from "@qwik.dev/router";
import { siteRoleOf } from "~/lib/auth/guard.server";
import { rpnApi, rpnCall } from "~/lib/backends/rpn.server";
import { loaderResult } from "~/lib/backends/unwrap.server";
import { searchObject } from "~/lib/crud/search-keys";
import { rpnLoaderOptions } from "./actions.server";
import {
  isUuid,
  type AdminInquiryDetail,
  type AdminInquiryListItem,
} from "./contract";
import { RPN_ERROR_CODES } from "./errors";
import { inquiriesApiQuery, inquiriesHref, inquiriesQuery } from "./query";
import { RPN_SITE } from "./roles";

/** What the inquiry loaders read from the request event (a subset, so tests can fake it). */
type LoaderEvent = Pick<RequestEventBase, "env" | "sharedMap" | "params"> &
  Pick<RequestEventCommon, "redirect" | "url">;

/**
 * `/sites/rpn/inquiries/`: the view from the URL (never throws) and one keyset page from
 * `GET /admin/inquiries`, newest first. No rpn grant (the layout shows 403) → empty, the API is not called.
 */
export async function loadInquiries(ev: LoaderEvent) {
  const view = inquiriesQuery.parse(searchObject(ev.url.searchParams));
  const empty = {
    view,
    items: [] as AdminInquiryListItem[],
    firstHref: null as string | null,
    nextHref: null as string | null,
    error: null as string | null,
  };
  if (!siteRoleOf(ev, RPN_SITE)) return empty;
  const result = await rpnCall(ev, rpnApi.inquiries(inquiriesApiQuery(view)));
  const { data, error } = loaderResult(ev, result, rpnLoaderOptions);
  return {
    view,
    items: data?.items ?? [],
    firstHref: view.cursor ? inquiriesHref({ ...view, cursor: "" }) : null,
    nextHref: data?.nextCursor
      ? inquiriesHref({ ...view, cursor: data.nextCursor })
      : null,
    error,
  };
}

/**
 * `/sites/rpn/inquiries/[id]/`: one inquiry from `GET /admin/inquiries/:id`. A param that isn't a uuid never
 * reaches the API; it reads as "doesn't exist", like the API's 404 `inquiry_not_found` and its 400 for a uuid
 * that isn't v4.
 */
export async function loadInquiry(
  ev: LoaderEvent,
): Promise<{ inquiry: AdminInquiryDetail | null; error: string | null }> {
  const id = ev.params.id;
  if (!isUuid(id))
    return { inquiry: null, error: RPN_ERROR_CODES.inquiry_not_found };
  if (!siteRoleOf(ev, RPN_SITE)) return { inquiry: null, error: null };
  const result = await rpnCall(ev, rpnApi.inquiry(id.toLowerCase()));
  if (result[0]?.status === 400)
    return { inquiry: null, error: RPN_ERROR_CODES.inquiry_not_found };
  const { data, error } = loaderResult(ev, result, rpnLoaderOptions);
  return { inquiry: data, error };
}
