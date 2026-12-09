import type { RequestEventBase } from "@qwik.dev/router";
import type {
  AdminArea,
  AdminInquiryDetail,
  AdminInquiryListItem,
  AdminListingDetail,
  AdminListingListItem,
  AdminOverview,
  AdminPartnerDetail,
  AdminPartnerListItem,
  AdminPlan,
  AdminPlanUpdateBody,
} from "~/features/rpn/contract";
import type {
  InquiriesApiQuery,
  ListingsApiQuery,
  PartnersApiQuery,
} from "~/features/rpn/query";
import { createBackend, type Backend } from "./client.server";
import { dropSiteToken, getSiteToken } from "./site-token.server";
import type { ApiError, KeysetPage, Result } from "./types";

type SiteEvent = Pick<RequestEventBase, "env" | "sharedMap">;

const SITE = "rpn";

/**
 * Worth one retry with a fresh site token: 401 (token revoked or rotated), or 403 `admin_only` (the token
 * still carries the role from before a promotion: core puts the role in the token, valid up to 10 min).
 */
const staleToken = (error: ApiError | null): boolean =>
  error?.status === 401 ||
  (error?.status === 403 && error.message === "admin_only");

/**
 * The RockyPoint.net API (`RPN_API_URL`, including `/api/v1`), called with a core site token (`aud site:rpn`).
 * A 401, or a 403 `admin_only`, drops the cached token and retries once with a fresh one.
 * ```ts
 * const result = await rpnCall(ev, rpnApi.overview());
 * const result = await rpnCall(ev, (api) => api.get<ReviewQueuePage>('/admin/review-queue', query));
 * ```
 */
export async function rpnCall<T>(
  ev: SiteEvent,
  call: (api: Backend) => Promise<Result<T>>,
): Promise<Result<T>> {
  const client = (token: string) =>
    createBackend({
      baseUrl: ev.env.get("RPN_API_URL"),
      envName: "RPN_API_URL",
      headers: { authorization: `Bearer ${token}` },
    });

  const [tokenError, token] = await getSiteToken(ev, SITE);
  if (tokenError) return [tokenError, null];
  const result = await call(client(token.token));
  if (!staleToken(result[0])) return result;

  dropSiteToken(ev, SITE);
  const [retryError, fresh] = await getSiteToken(ev, SITE);
  if (retryError) return [retryError, null];
  return call(client(fresh.token));
}

/** One RPN API call, run by `rpnCall` (loaders) or `rpnWrite` / `rpnAdminWrite` (actions). */
export type RpnCall<T> = (api: Backend) => Promise<Result<T>>;

/** A path segment from a route param (the API answers 400 for anything that isn't a uuid v4). */
const seg = (id: string) => encodeURIComponent(id);

/**
 * Typed calls for the phase A staff endpoints (`features/rpn/contract.ts` lists the routes). List queries
 * come from `features/rpn/query.ts` (`partnersApiQuery`, …), with empty values already left out.
 * ```ts
 * const { data, error } = loaderResult(ev, await rpnCall(ev, rpnApi.partner(id)), rpnLoaderOptions);
 * ```
 */
export const rpnApi = {
  overview: (): RpnCall<AdminOverview> => (api) => api.get("/admin/overview"),
  partners:
    (query: PartnersApiQuery): RpnCall<KeysetPage<AdminPartnerListItem>> =>
    (api) =>
      api.get("/admin/partners", query),
  partner:
    (id: string): RpnCall<AdminPartnerDetail> =>
    (api) =>
      api.get(`/admin/partners/${seg(id)}`),
  listings:
    (query: ListingsApiQuery): RpnCall<KeysetPage<AdminListingListItem>> =>
    (api) =>
      api.get("/admin/listings", query),
  listing:
    (id: string): RpnCall<AdminListingDetail> =>
    (api) =>
      api.get(`/admin/listings/${seg(id)}`),
  areas: (): RpnCall<{ items: AdminArea[] }> => (api) =>
    api.get("/admin/areas"),
  inquiries:
    (query: InquiriesApiQuery): RpnCall<KeysetPage<AdminInquiryListItem>> =>
    (api) =>
      api.get("/admin/inquiries", query),
  inquiry:
    (id: string): RpnCall<AdminInquiryDetail> =>
    (api) =>
      api.get(`/admin/inquiries/${seg(id)}`),
  /** Admin role only (403 `admin_only` for moderators). */
  plans: (): RpnCall<{ items: AdminPlan[] }> => (api) =>
    api.get("/admin/plans"),
  /** Admin role only: call it through `rpnAdminWrite`. */
  updatePlan:
    (id: string, body: AdminPlanUpdateBody): RpnCall<AdminPlan> =>
    (api) =>
      api.patch(`/admin/plans/${seg(id)}`, body),
};
