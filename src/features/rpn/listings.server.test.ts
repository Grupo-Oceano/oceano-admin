import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteRoleOf } from "~/lib/auth/guard.server";
import type { Backend } from "~/lib/backends/client.server";
import { rpnCall } from "~/lib/backends/rpn.server";
import { RPN_ERROR_CODES } from "./errors";
import { loadListing, loadListings } from "./listings.server";

vi.mock("~/lib/auth/guard.server", () => ({ siteRoleOf: vi.fn() }));
vi.mock("~/lib/backends/rpn.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/backends/rpn.server")>()),
  rpnCall: vi.fn(),
}));

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const NEXT = "1c9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const PARTNER = "2c9a3c3e-1f2a-4c1d-9e1f-1234567890ab";

type Ev = Parameters<typeof loadListings>[0];
const evFor = (path: string, params: Record<string, string> = {}) =>
  ({
    url: new URL(`https://admin.test${path}`),
    params,
    env: { get: () => undefined },
    sharedMap: new Map(),
    redirect: vi.fn(),
  }) as unknown as Ev;

/** Runs every call `rpnCall` received against a fake API and returns what each requested. */
const requested = async () => {
  const get = vi.fn().mockResolvedValue([null, null]);
  for (const [, call] of vi.mocked(rpnCall).mock.calls)
    await call({ get } as unknown as Backend);
  return get.mock.calls;
};

const listingRow = {
  id: ID,
  name: "Casa Sol",
  slug: "casa-sol",
  type: "property",
  status: "approved",
  lifecycle: "pending_escapia_onboarding",
  property: {
    strategy: "oceano_managed",
    escapiaStatus: "pending",
    linkFailed: false,
  },
  partner: { id: PARTNER, companyName: "Casa Sol SA" },
  area: { slug: "las-conchas", name: "Las Conchas" },
  publishedAt: "2026-12-01T10:00:00.000Z",
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: null,
};
const areaRow = {
  id: "a1",
  slug: "las-conchas",
  name: "Las Conchas",
  city: "Puerto Peñasco",
  isActive: true,
  sortOrder: 1,
  listingCount: 3,
};

/** `GET /admin/listings` answers `page`, `GET /admin/areas` answers `areas`. */
const mockApi = (page: unknown, areas: unknown) =>
  vi.mocked(rpnCall).mockImplementation(
    async (_ev, call) =>
      (await call({
        get: async (path: string) => (path === "/admin/areas" ? areas : page),
      } as unknown as Backend)) as never,
  );

beforeEach(() => {
  vi.mocked(siteRoleOf).mockReset().mockReturnValue("moderator");
  vi.mocked(rpnCall).mockReset();
});

describe("loadListings", () => {
  it("maps the URL to GET /admin/listings (+ areas) and builds canonical pager links", async () => {
    mockApi(
      [null, { items: [listingRow], nextCursor: NEXT }],
      [null, { items: [areaRow] }],
    );
    const page = await loadListings(
      evFor(
        `/sites/rpn/listings/?sort=name&q=%20sol%20&area=Las-Conchas&escapia=link_failed&strategy=oceano_managed&visibility=hidden&status=approved&type=property&partner=${PARTNER.toUpperCase()}&cursor=${ID}&junk=1`,
      ),
    );
    vi.mocked(rpnCall).mockResolvedValue([null, null]);
    const calls = await requested();
    expect(calls).toContainEqual([
      "/admin/listings",
      {
        type: "property",
        status: "approved",
        visibility: "hidden",
        strategy: "oceano_managed",
        escapia: "link_failed",
        area: "las-conchas",
        partnerId: PARTNER,
        q: "sol",
        sort: "name",
        cursor: ID,
        limit: 25,
      },
    ]);
    expect(calls).toContainEqual(["/admin/areas"]);
    expect(page.items).toEqual([listingRow]);
    expect(page.areas).toEqual([areaRow]);
    const base = `/sites/rpn/listings/?type=property&status=approved&visibility=hidden&strategy=oceano_managed&escapia=link_failed&area=las-conchas&partner=${PARTNER}&q=sol&sort=name`;
    expect(page.firstHref).toBe(base);
    expect(page.nextHref).toBe(`${base}&cursor=${NEXT}`);
    expect(page.error).toBeNull();
  });

  it("strategy and Escapia drop out for non-property types; defaults stay out of the query", async () => {
    mockApi([null, { items: [], nextCursor: null }], [null, { items: [] }]);
    const page = await loadListings(
      evFor(
        "/sites/rpn/listings/?type=restaurant&strategy=self_managed&escapia=linked&visibility=nope&q=x",
      ),
    );
    expect(page.view).toMatchObject({
      type: "restaurant",
      strategy: "",
      escapia: "",
      visibility: "",
      q: "",
    });
    vi.mocked(rpnCall).mockResolvedValue([null, null]);
    expect(await requested()).toContainEqual([
      "/admin/listings",
      {
        type: "restaurant",
        status: undefined,
        visibility: undefined,
        strategy: undefined,
        escapia: undefined,
        area: undefined,
        partnerId: undefined,
        q: undefined,
        sort: "newest",
        cursor: undefined,
        limit: 25,
      },
    ]);
    expect(page.firstHref).toBeNull();
    expect(page.nextHref).toBeNull();
  });

  it("an API error is shown in place; a failed area list only empties the select", async () => {
    mockApi(
      [{ status: 400, message: "invalid_cursor" }, null],
      [{ status: 503, message: "x" }, null],
    );
    const page = await loadListings(evFor(`/sites/rpn/listings/?cursor=${ID}`));
    expect(page.items).toEqual([]);
    expect(page.areas).toEqual([]);
    expect(page.error).toBe(RPN_ERROR_CODES.invalid_cursor);
    expect(page.nextHref).toBeNull();
  });

  it("the table loads even when the area list fails", async () => {
    mockApi(
      [null, { items: [listingRow], nextCursor: null }],
      [{ status: 502, message: "down" }, null],
    );
    const page = await loadListings(evFor("/sites/rpn/listings/"));
    expect(page.items).toEqual([listingRow]);
    expect(page.areas).toEqual([]);
    expect(page.error).toBeNull();
  });

  it("without an rpn grant the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    const page = await loadListings(evFor("/sites/rpn/listings/"));
    expect(rpnCall).not.toHaveBeenCalled();
    expect(page).toMatchObject({ items: [], areas: [], error: null });
  });
});

describe("loadListing", () => {
  it("fetches GET /admin/listings/:id with the id lowercased", async () => {
    vi.mocked(rpnCall).mockResolvedValue([null, { id: ID }]);
    const page = await loadListing(
      evFor(`/sites/rpn/listings/${ID}/`, { id: ID.toUpperCase() }),
    );
    expect(await requested()).toEqual([[`/admin/listings/${ID}`]]);
    expect(page).toEqual({ listing: { id: ID }, error: null });
  });

  it("a param that isn't a uuid never reaches the API", async () => {
    const page = await loadListing(
      evFor("/sites/rpn/listings/nope/", { id: "nope" }),
    );
    expect(rpnCall).not.toHaveBeenCalled();
    expect(page).toEqual({
      listing: null,
      error: RPN_ERROR_CODES.listing_not_found,
    });
  });

  it.each([
    [404, "listing_not_found"],
    [400, "Validation failed (uuid v4 is expected)"],
  ])('API %s reads as "doesn\'t exist"', async (status, message) => {
    vi.mocked(rpnCall).mockResolvedValue([{ status, message }, null]);
    const page = await loadListing(evFor("/x/", { id: ID }));
    expect(page).toEqual({
      listing: null,
      error: RPN_ERROR_CODES.listing_not_found,
    });
  });

  it("other failures keep their own sentence", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 503, message: "staff_auth_unconfigured" },
      null,
    ]);
    const page = await loadListing(evFor("/x/", { id: ID }));
    expect(page.error).toBe(RPN_ERROR_CODES.staff_auth_unconfigured);
  });

  it("without an rpn grant the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    expect(await loadListing(evFor("/x/", { id: ID }))).toEqual({
      listing: null,
      error: null,
    });
    expect(rpnCall).not.toHaveBeenCalled();
  });
});
