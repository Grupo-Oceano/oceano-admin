import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteRoleOf } from "~/lib/auth/guard.server";
import { rpnCall } from "~/lib/backends/rpn.server";
import { rpnAdminWrite, rpnWrite } from "./actions.server";
import { RPN_ERROR_CODES, rpnErrorMessage } from "./errors";
import { rpnIsAdmin } from "./roles";

vi.mock("~/lib/auth/guard.server", () => ({ siteRoleOf: vi.fn() }));
vi.mock("~/lib/backends/rpn.server", () => ({ rpnCall: vi.fn() }));

type Ev = Parameters<typeof rpnWrite>[0];
const ev = {
  fail: (status: number, data: { message: string }) => ({
    failed: true,
    status,
    ...data,
  }),
} as unknown as Ev;

const call = vi.fn();

beforeEach(() => {
  vi.mocked(siteRoleOf).mockReset();
  vi.mocked(rpnCall).mockReset();
});

describe("rpnIsAdmin", () => {
  it("admin and owner are admins; moderator and no grant are not", () => {
    expect(rpnIsAdmin("admin")).toBe(true);
    expect(rpnIsAdmin("owner")).toBe(true);
    expect(rpnIsAdmin("moderator")).toBe(false);
    expect(rpnIsAdmin(null)).toBe(false);
    expect(rpnIsAdmin(undefined)).toBe(false);
  });
});

describe("rpnAdminWrite", () => {
  it("a moderator fails 403 admin_only and the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue("moderator");
    expect(await rpnAdminWrite(ev, call, "Saved.")).toEqual({
      failed: true,
      status: 403,
      message: RPN_ERROR_CODES.admin_only,
    });
    expect(rpnCall).not.toHaveBeenCalled();
  });

  it("no rpn grant fails 403 no_site_access without calling the API", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    expect(await rpnAdminWrite(ev, call, "Saved.")).toEqual({
      failed: true,
      status: 403,
      message: RPN_ERROR_CODES.no_site_access,
    });
    expect(rpnCall).not.toHaveBeenCalled();
  });

  it.each(["admin", "owner"])("%s reaches the API", async (role) => {
    vi.mocked(siteRoleOf).mockReturnValue(role);
    vi.mocked(rpnCall).mockResolvedValue([null, { displayName: "Pro" }]);
    expect(
      await rpnAdminWrite(
        ev,
        call,
        (plan: { displayName: string }) => `${plan.displayName} updated.`,
      ),
    ).toEqual({ message: "Pro updated." });
    expect(rpnCall).toHaveBeenCalledWith(ev, call);
  });

  it("keeps the API's status and maps its code", async () => {
    vi.mocked(siteRoleOf).mockReturnValue("admin");
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 409, message: "stale_plan" },
      null,
    ]);
    expect(await rpnAdminWrite(ev, call, "Saved.")).toEqual({
      failed: true,
      status: 409,
      message: "Someone else changed this plan. Reload and try again.",
    });
  });
});

describe("rpnWrite", () => {
  it("any rpn role may write; the RPN API decides the rest", async () => {
    vi.mocked(siteRoleOf).mockReturnValue("moderator");
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 403, message: "admin_only" },
      null,
    ]);
    expect(await rpnWrite(ev, call, "Done.")).toEqual({
      failed: true,
      status: 403,
      message: "Only RockyPoint.net admins can do this.",
    });
  });
});

describe("rpnErrorMessage: phase A codes", () => {
  it.each([
    [404, "partner_not_found", "This company doesn't exist."],
    [404, "listing_not_found", "This listing doesn't exist."],
    [404, "inquiry_not_found", "This inquiry doesn't exist."],
    [404, "plan_not_found", "This plan no longer exists."],
    [409, "plan_price_fixed", "Trial and Basic are always free."],
    [
      409,
      "price_managed_by_stripe",
      "This plan's price is set in Stripe. Change it there (billing setup).",
    ],
    [
      409,
      "plan_required",
      "Trial and Basic must stay active: every new listing is put on one of them.",
    ],
    [
      400,
      "invalid_cursor",
      "That page link is no longer valid. Start from the first page.",
    ],
    [
      400,
      "validation_failed",
      "Some values weren't accepted. Check them and try again.",
    ],
  ])("%i %s", (status, message, sentence) => {
    expect(rpnErrorMessage({ status, message })).toBe(sentence);
  });

  it("falls back by status for codes it doesn't know (e.g. Nest's uuid message)", () => {
    expect(
      rpnErrorMessage({
        status: 400,
        message: "Validation failed (uuid v 4 is expected)",
      }),
    ).toBe("Some values weren't accepted. Check them and try again.");
    expect(rpnErrorMessage({ status: 404, message: "Not Found" })).toBe(
      "This item no longer exists.",
    );
  });
});
