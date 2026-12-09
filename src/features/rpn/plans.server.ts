import type {
  RequestEventAction,
  RequestEventBase,
  RequestEventCommon,
} from "@qwik.dev/router";
import { siteRoleOf } from "~/lib/auth/guard.server";
import { rpnApi, rpnCall } from "~/lib/backends/rpn.server";
import { loaderResult } from "~/lib/backends/unwrap.server";
import { rpnAdminWrite, rpnLoaderOptions } from "./actions.server";
import type { AdminPlan } from "./contract";
import { planSavedMessage, planUpdateBody, type PlanEditInput } from "./plans";
import { RPN_SITE, rpnIsAdmin } from "./roles";

/** What the plans loader reads from the request event (a subset, so tests can fake it). */
type LoaderEvent = Pick<RequestEventBase, "env" | "sharedMap"> &
  Pick<RequestEventCommon, "redirect" | "url">;

/**
 * `/sites/rpn/plans/`: every plan row the API returns (no fixed row set: billing deletes `basic/yearly`).
 * Admins and owners only: anyone else gets nothing and the API is not called (the route's `onRequest`
 * already answers 403; the RPN API checks the role again).
 */
export async function loadPlans(
  ev: LoaderEvent,
): Promise<{ items: AdminPlan[]; error: string | null }> {
  if (!rpnIsAdmin(siteRoleOf(ev, RPN_SITE))) return { items: [], error: null };
  const result = await rpnCall(ev, rpnApi.plans());
  const { data, error } = loaderResult(ev, result, rpnLoaderOptions);
  return { items: data?.items ?? [], error };
}

/** The edit form's action: admin re-check, then `PATCH /admin/plans/:id` with the mapped body. */
export const updatePlan = (ev: RequestEventAction, input: PlanEditInput) =>
  rpnAdminWrite(
    ev,
    rpnApi.updatePlan(input.id.toLowerCase(), planUpdateBody(input)),
    planSavedMessage,
  );
