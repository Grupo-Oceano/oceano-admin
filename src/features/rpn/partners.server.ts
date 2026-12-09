import type { RequestEventBase, RequestEventCommon } from "@qwik.dev/router";
import { siteRoleOf } from "~/lib/auth/guard.server";
import { rpnApi, rpnCall } from "~/lib/backends/rpn.server";
import { loaderResult } from "~/lib/backends/unwrap.server";
import { searchObject } from "~/lib/crud/search-keys";
import { rpnLoaderOptions } from "./actions.server";
import {
  isUuid,
  type AdminPartnerDetail,
  type AdminPartnerListItem,
} from "./contract";
import { RPN_ERROR_CODES } from "./errors";
import { partnersApiQuery, partnersHref, partnersQuery } from "./query";
import { RPN_SITE } from "./roles";

/** What the partner loaders read from the request event (a subset, so tests can fake it). */
type LoaderEvent = Pick<RequestEventBase, "env" | "sharedMap" | "params"> &
  Pick<RequestEventCommon, "redirect" | "url">;

/**
 * `/sites/rpn/partners/`: the view from the URL (never throws), one keyset page from `GET /admin/partners`, and
 * the pager hrefs. No rpn grant (the layout shows 403) → empty, the API is not called.
 */
export async function loadPartners(ev: LoaderEvent) {
  const view = partnersQuery.parse(searchObject(ev.url.searchParams));
  const empty = {
    view,
    items: [] as AdminPartnerListItem[],
    firstHref: null as string | null,
    nextHref: null as string | null,
    error: null as string | null,
  };
  if (!siteRoleOf(ev, RPN_SITE)) return empty;
  const { data, error } = loaderResult(
    ev,
    await rpnCall(ev, rpnApi.partners(partnersApiQuery(view))),
    rpnLoaderOptions,
  );
  return {
    view,
    items: data?.items ?? [],
    firstHref: view.cursor ? partnersHref({ ...view, cursor: "" }) : null,
    nextHref: data?.nextCursor
      ? partnersHref({ ...view, cursor: data.nextCursor })
      : null,
    error,
  };
}

/**
 * `/sites/rpn/partners/[id]/`: one company from `GET /admin/partners/:id`. A param that isn't a uuid never
 * reaches the API; it reads as "doesn't exist", like the API's 404 `partner_not_found`.
 */
export async function loadPartner(
  ev: LoaderEvent,
): Promise<{ partner: AdminPartnerDetail | null; error: string | null }> {
  const id = ev.params.id;
  if (!isUuid(id))
    return { partner: null, error: RPN_ERROR_CODES.partner_not_found };
  if (!siteRoleOf(ev, RPN_SITE)) return { partner: null, error: null };
  const result = await rpnCall(ev, rpnApi.partner(id.toLowerCase()));
  // A uuid that isn't v4 gets Nest's ParseUUIDPipe 400: no company can have that id.
  if (result[0]?.status === 400)
    return { partner: null, error: RPN_ERROR_CODES.partner_not_found };
  const { data, error } = loaderResult(ev, result, rpnLoaderOptions);
  return { partner: data, error };
}
