import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteRoleOf } from "~/lib/auth/guard.server";
import type { Backend } from "~/lib/backends/client.server";
import { rpnCall } from "~/lib/backends/rpn.server";
import { RPN_ERROR_CODES } from "./errors";
import { planEditInput } from "./plans";
import { loadPlans, updatePlan } from "./plans.server";

vi.mock("~/lib/auth/guard.server", () => ({ siteRoleOf: vi.fn() }));
vi.mock("~/lib/backends/rpn.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/backends/rpn.server")>()),
  rpnCall: vi.fn(),
}));

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const AT = "2026-12-01T10:00:00.123Z";

type LoadEv = Parameters<typeof loadPlans>[0];
type ActionEv = Parameters<typeof updatePlan>[0];
const ev = {
  url: new URL("https://admin.test/sites/rpn/plans/"),
  env: { get: () => undefined },
  sharedMap: new Map(),
  redirect: vi.fn(),
  fail: (status: number, data: { message: string }) => ({
    failed: true,
    status,
    ...data,
  }),
};

/** Runs every call `rpnCall` received against a fake API and returns what each requested. */
const requested = async () => {
  const api = {
    get: vi.fn().mockResolvedValue([null, null]),
    patch: vi.fn().mockResolvedValue([null, null]),
  };
  for (const [, call] of vi.mocked(rpnCall).mock.calls)
    await call(api as unknown as Backend);
  return { get: api.get.mock.calls, patch: api.patch.mock.calls };
};

const input = (over: Record<string, string> = {}) =>
  planEditInput.parse({
    id: ID.toUpperCase(),
    name: "pro",
    updatedAt: AT,
    displayName: "Pro",
    displayNameEs: "",
    priceUsd: "59",
    appearanceWeight: "40",
    isActive: "on",
    ...over,
  });

beforeEach(() => {
  vi.mocked(siteRoleOf).mockReset();
  vi.mocked(rpnCall).mockReset();
});

describe("loadPlans", () => {
  it.each(["admin", "owner"])("%s gets GET /admin/plans", async (role) => {
    vi.mocked(siteRoleOf).mockReturnValue(role);
    vi.mocked(rpnCall).mockResolvedValue([null, { items: [{ id: ID }] }]);
    expect(await loadPlans(ev as unknown as LoadEv)).toEqual({
      items: [{ id: ID }],
      error: null,
    });
    expect((await requested()).get).toEqual([["/admin/plans"]]);
  });

  it.each(["moderator", null])(
    "%s gets nothing and the API is never called",
    async (role) => {
      vi.mocked(siteRoleOf).mockReturnValue(role);
      expect(await loadPlans(ev as unknown as LoadEv)).toEqual({
        items: [],
        error: null,
      });
      expect(rpnCall).not.toHaveBeenCalled();
    },
  );

  it("an API 403 admin_only (stale token after a demotion) is shown in place", async () => {
    vi.mocked(siteRoleOf).mockReturnValue("admin");
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 403, message: "admin_only" },
      null,
    ]);
    expect(await loadPlans(ev as unknown as LoadEv)).toEqual({
      items: [],
      error: RPN_ERROR_CODES.admin_only,
    });
  });
});

describe("updatePlan", () => {
  it("an admin PATCHes /admin/plans/:id (id lowercased) with integer cents", async () => {
    vi.mocked(siteRoleOf).mockReturnValue("admin");
    vi.mocked(rpnCall).mockResolvedValue([null, { displayName: "Pro" }]);
    const result = await updatePlan(ev as unknown as ActionEv, input());
    expect(result).toEqual({
      message:
        "Pro updated. Listing results and pricing refresh within a few minutes; area and listing pages within the hour.",
    });
    expect((await requested()).patch).toEqual([
      [
        `/admin/plans/${ID}`,
        {
          expectedUpdatedAt: AT,
          displayName: "Pro",
          displayNameEs: "",
          priceUsdCents: 5900,
          appearanceWeight: 40,
          landingPageSlot: false,
          mapPriority: false,
          listingBadge: false,
          analyticsEnabled: false,
          isActive: true,
        },
      ],
    ]);
  });

  it("a moderator fails 403 admin_only and the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue("moderator");
    expect(await updatePlan(ev as unknown as ActionEv, input())).toEqual({
      failed: true,
      status: 403,
      message: RPN_ERROR_CODES.admin_only,
    });
    expect(rpnCall).not.toHaveBeenCalled();
  });

  it.each([
    [409, "stale_plan"],
    [409, "plan_price_fixed"],
    [409, "price_managed_by_stripe"],
    [409, "plan_required"],
    [404, "plan_not_found"],
    [403, "admin_only"],
  ])("API %i %s keeps its status and sentence", async (status, message) => {
    vi.mocked(siteRoleOf).mockReturnValue("owner");
    vi.mocked(rpnCall).mockResolvedValue([{ status, message }, null]);
    expect(await updatePlan(ev as unknown as ActionEv, input())).toEqual({
      failed: true,
      status,
      message: RPN_ERROR_CODES[message],
    });
  });
});
