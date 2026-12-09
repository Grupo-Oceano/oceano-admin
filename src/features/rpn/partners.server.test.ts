import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteRoleOf } from "~/lib/auth/guard.server";
import type { Backend } from "~/lib/backends/client.server";
import { rpnCall } from "~/lib/backends/rpn.server";
import { RPN_ERROR_CODES } from "./errors";
import { loadPartner, loadPartners } from "./partners.server";

vi.mock("~/lib/auth/guard.server", () => ({ siteRoleOf: vi.fn() }));
vi.mock("~/lib/backends/rpn.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/backends/rpn.server")>()),
  rpnCall: vi.fn(),
}));

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const NEXT = "1c9a3c3e-1f2a-4c1d-9e1f-1234567890ab";

type Ev = Parameters<typeof loadPartners>[0];
const evFor = (path: string, params: Record<string, string> = {}) =>
  ({
    url: new URL(`https://admin.test${path}`),
    params,
    env: { get: () => undefined },
    sharedMap: new Map(),
    redirect: vi.fn(),
  }) as unknown as Ev;

/** Runs the call `rpnCall` received against a fake API and returns what it requested. */
const requested = async () => {
  const get = vi.fn().mockResolvedValue([null, null]);
  const call = vi.mocked(rpnCall).mock.calls[0][1];
  await call({ get } as unknown as Backend);
  return get.mock.calls[0];
};

const partnerRow = {
  id: ID,
  companyName: "Casa Sol",
  legalName: "Casa Sol SA de CV",
  contactEmail: "a@b.mx",
  state: "approved",
  listingCounts: { total: 5, live: 3, public: 2, inReview: 1 },
  createdAt: "2026-12-01T10:00:00.000Z",
  profileCompletedAt: "2026-12-01T11:00:00.000Z",
  archivedAt: null,
};

beforeEach(() => {
  vi.mocked(siteRoleOf).mockReset().mockReturnValue("moderator");
  vi.mocked(rpnCall).mockReset();
});

describe("loadPartners", () => {
  it("maps the URL to GET /admin/partners and builds canonical pager links", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      null,
      { items: [partnerRow], nextCursor: NEXT },
    ]);
    const page = await loadPartners(
      evFor(
        `/sites/rpn/partners/?sort=name&q=%20sol%20&state=approved&cursor=${ID.toUpperCase()}&junk=1`,
      ),
    );
    expect(await requested()).toEqual([
      "/admin/partners",
      { state: "approved", q: "sol", sort: "name", cursor: ID, limit: 25 },
    ]);
    expect(page.view).toEqual({
      state: "approved",
      q: "sol",
      sort: "name",
      cursor: ID,
    });
    expect(page.items).toEqual([partnerRow]);
    expect(page.firstHref).toBe(
      "/sites/rpn/partners/?state=approved&q=sol&sort=name",
    );
    expect(page.nextHref).toBe(
      `/sites/rpn/partners/?state=approved&q=sol&sort=name&cursor=${NEXT}`,
    );
    expect(page.error).toBeNull();
  });

  it("first and last page: no pager links; defaults stay out of the API query", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      null,
      { items: [], nextCursor: null },
    ]);
    const page = await loadPartners(
      evFor("/sites/rpn/partners/?state=nope&q=x"),
    );
    expect(await requested()).toEqual([
      "/admin/partners",
      {
        state: undefined,
        q: undefined,
        sort: "newest",
        cursor: undefined,
        limit: 25,
      },
    ]);
    expect(page.firstHref).toBeNull();
    expect(page.nextHref).toBeNull();
  });

  it("an API error is shown in place as a sentence", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 400, message: "invalid_cursor" },
      null,
    ]);
    const page = await loadPartners(evFor(`/sites/rpn/partners/?cursor=${ID}`));
    expect(page.items).toEqual([]);
    expect(page.error).toBe(RPN_ERROR_CODES.invalid_cursor);
    expect(page.nextHref).toBeNull();
  });

  it("without an rpn grant the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    const page = await loadPartners(evFor("/sites/rpn/partners/"));
    expect(rpnCall).not.toHaveBeenCalled();
    expect(page).toMatchObject({ items: [], error: null });
  });
});

describe("loadPartner", () => {
  it("fetches GET /admin/partners/:id with the id lowercased", async () => {
    vi.mocked(rpnCall).mockResolvedValue([null, { id: ID }]);
    const page = await loadPartner(
      evFor(`/sites/rpn/partners/${ID}/`, { id: ID.toUpperCase() }),
    );
    expect(await requested()).toEqual([`/admin/partners/${ID}`]);
    expect(page).toEqual({ partner: { id: ID }, error: null });
  });

  it("a param that isn't a uuid never reaches the API", async () => {
    const page = await loadPartner(
      evFor("/sites/rpn/partners/nope/", { id: "nope" }),
    );
    expect(rpnCall).not.toHaveBeenCalled();
    expect(page).toEqual({
      partner: null,
      error: RPN_ERROR_CODES.partner_not_found,
    });
  });

  it.each([
    [404, "partner_not_found"],
    [400, "Validation failed (uuid v4 is expected)"],
  ])('API %s reads as "doesn\'t exist"', async (status, message) => {
    vi.mocked(rpnCall).mockResolvedValue([{ status, message }, null]);
    const page = await loadPartner(evFor("/x/", { id: ID }));
    expect(page).toEqual({
      partner: null,
      error: RPN_ERROR_CODES.partner_not_found,
    });
  });

  it("other failures keep their own sentence", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 503, message: "staff_auth_unconfigured" },
      null,
    ]);
    const page = await loadPartner(evFor("/x/", { id: ID }));
    expect(page.error).toBe(RPN_ERROR_CODES.staff_auth_unconfigured);
  });

  it("without an rpn grant the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    expect(await loadPartner(evFor("/x/", { id: ID }))).toEqual({
      partner: null,
      error: null,
    });
    expect(rpnCall).not.toHaveBeenCalled();
  });
});
