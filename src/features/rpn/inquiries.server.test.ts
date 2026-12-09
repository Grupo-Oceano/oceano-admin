import { beforeEach, describe, expect, it, vi } from "vitest";
import { siteRoleOf } from "~/lib/auth/guard.server";
import type { Backend } from "~/lib/backends/client.server";
import { rpnCall } from "~/lib/backends/rpn.server";
import { RPN_ERROR_CODES } from "./errors";
import { loadInquiries, loadInquiry } from "./inquiries.server";

vi.mock("~/lib/auth/guard.server", () => ({ siteRoleOf: vi.fn() }));
vi.mock("~/lib/backends/rpn.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/lib/backends/rpn.server")>()),
  rpnCall: vi.fn(),
}));

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const NEXT = "1c9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const PARTNER = "2c9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const LISTING = "3c9a3c3e-1f2a-4c1d-9e1f-1234567890ab";

type Ev = Parameters<typeof loadInquiries>[0];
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

// Fixture copied from plan §2.8.
const inquiryRow = {
  id: ID,
  status: "pending",
  createdAt: "2026-12-01T10:00:00.000Z",
  guestName: "Ana López",
  guestEmail: "ana@example.mx",
  checkinDate: "2027-01-10",
  checkoutDate: "2027-01-14",
  partySize: 4,
  listing: { id: LISTING, name: "Casa Sol", type: "property" },
  partner: { id: PARTNER, companyName: "Casa Sol SA" },
};

beforeEach(() => {
  vi.mocked(siteRoleOf).mockReset().mockReturnValue("moderator");
  vi.mocked(rpnCall).mockReset();
});

describe("loadInquiries", () => {
  it("maps the URL to GET /admin/inquiries and builds canonical pager links", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      null,
      { items: [inquiryRow], nextCursor: NEXT },
    ]);
    const page = await loadInquiries(
      evFor(
        `/sites/rpn/inquiries/?q=%20ana%40x.mx%20&listing=${LISTING.toUpperCase()}&partner=${PARTNER}&status=pending&cursor=${ID}&sort=oldest&junk=1`,
      ),
    );
    expect(await requested()).toEqual([
      [
        "/admin/inquiries",
        {
          status: "pending",
          partnerId: PARTNER,
          listingId: LISTING,
          q: "ana@x.mx",
          cursor: ID,
          limit: 25,
        },
      ],
    ]);
    expect(page.items).toEqual([inquiryRow]);
    const base = `/sites/rpn/inquiries/?status=pending&partner=${PARTNER}&listing=${LISTING}&q=ana%40x.mx`;
    expect(page.firstHref).toBe(base);
    expect(page.nextHref).toBe(`${base}&cursor=${NEXT}`);
    expect(page.error).toBeNull();
  });

  it("unknown values drop out; defaults stay out of the query", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      null,
      { items: [], nextCursor: null },
    ]);
    const page = await loadInquiries(
      evFor("/sites/rpn/inquiries/?status=spam&partner=acme&listing=1&q=a"),
    );
    expect(page.view).toEqual({
      status: "",
      partner: "",
      listing: "",
      q: "",
      cursor: "",
    });
    expect(await requested()).toEqual([
      [
        "/admin/inquiries",
        {
          status: undefined,
          partnerId: undefined,
          listingId: undefined,
          q: undefined,
          cursor: undefined,
          limit: 25,
        },
      ],
    ]);
    expect(page.firstHref).toBeNull();
    expect(page.nextHref).toBeNull();
  });

  it("an API error is shown in place, with its sentence", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 400, message: "invalid_cursor" },
      null,
    ]);
    const page = await loadInquiries(
      evFor(`/sites/rpn/inquiries/?cursor=${ID}`),
    );
    expect(page.items).toEqual([]);
    expect(page.error).toBe(RPN_ERROR_CODES.invalid_cursor);
    expect(page.nextHref).toBeNull();
    // The way back to the first page stays, so a stale cursor isn't a dead end.
    expect(page.firstHref).toBe("/sites/rpn/inquiries/");
  });

  it("without an rpn grant the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    const page = await loadInquiries(evFor("/sites/rpn/inquiries/"));
    expect(rpnCall).not.toHaveBeenCalled();
    expect(page).toMatchObject({ items: [], error: null, nextHref: null });
  });
});

describe("loadInquiry", () => {
  it("fetches GET /admin/inquiries/:id with the id lowercased", async () => {
    vi.mocked(rpnCall).mockResolvedValue([null, { id: ID }]);
    const page = await loadInquiry(
      evFor(`/sites/rpn/inquiries/${ID}/`, { id: ID.toUpperCase() }),
    );
    expect(await requested()).toEqual([[`/admin/inquiries/${ID}`]]);
    expect(page).toEqual({ inquiry: { id: ID }, error: null });
  });

  it("a param that isn't a uuid never reaches the API", async () => {
    const page = await loadInquiry(
      evFor("/sites/rpn/inquiries/nope/", { id: "nope" }),
    );
    expect(rpnCall).not.toHaveBeenCalled();
    expect(page).toEqual({
      inquiry: null,
      error: RPN_ERROR_CODES.inquiry_not_found,
    });
  });

  it.each([
    [404, "inquiry_not_found"],
    [400, "Validation failed (uuid v4 is expected)"],
  ])('API %s reads as "doesn\'t exist"', async (status, message) => {
    vi.mocked(rpnCall).mockResolvedValue([{ status, message }, null]);
    const page = await loadInquiry(evFor("/x/", { id: ID }));
    expect(page).toEqual({
      inquiry: null,
      error: RPN_ERROR_CODES.inquiry_not_found,
    });
  });

  it("other failures keep their own sentence", async () => {
    vi.mocked(rpnCall).mockResolvedValue([
      { status: 503, message: "staff_auth_unconfigured" },
      null,
    ]);
    const page = await loadInquiry(evFor("/x/", { id: ID }));
    expect(page.error).toBe(RPN_ERROR_CODES.staff_auth_unconfigured);
  });

  it("without an rpn grant the API is never called", async () => {
    vi.mocked(siteRoleOf).mockReturnValue(null);
    expect(await loadInquiry(evFor("/x/", { id: ID }))).toEqual({
      inquiry: null,
      error: null,
    });
    expect(rpnCall).not.toHaveBeenCalled();
  });
});
