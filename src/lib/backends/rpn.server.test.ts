import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  inquiriesApiQuery,
  inquiriesQuery,
  listingsApiQuery,
  listingsQuery,
  partnersApiQuery,
  partnersQuery,
} from "~/features/rpn/query";
import { rpnApi, rpnCall } from "./rpn.server";
import { dropSiteToken, getSiteToken } from "./site-token.server";

vi.mock("./site-token.server", () => ({
  getSiteToken: vi.fn(),
  dropSiteToken: vi.fn(),
}));

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const BASE = "https://api.rpn.test/api/v1";

const ev = {
  env: { get: (name: string) => (name === "RPN_API_URL" ? BASE : undefined) },
  sharedMap: new Map(),
} as unknown as Parameters<typeof rpnCall>[0];

const token = (value: string) =>
  [null, { token: value, expiresAt: "2099-01-01T00:00:00.000Z" }] as const;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

let fetchMock: ReturnType<typeof vi.fn>;

/** The calls fetch received: method, URL, auth header, parsed body. */
const sent = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    method: (init as RequestInit).method,
    url: String(url),
    auth: ((init as RequestInit).headers as Record<string, string>)
      .authorization,
    body: (init as RequestInit).body
      ? JSON.parse(String((init as RequestInit).body))
      : undefined,
  }));

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(getSiteToken).mockReset();
  vi.mocked(dropSiteToken).mockReset();
  vi.mocked(getSiteToken).mockResolvedValue(token("t1") as never);
});

afterEach(() => vi.unstubAllGlobals());

describe("rpnApi: paths and query serialization", () => {
  it("overview, areas, plans: plain GETs with the site token", async () => {
    fetchMock.mockImplementation(async () => json(200, { items: [] }));
    await rpnCall(ev, rpnApi.overview());
    await rpnCall(ev, rpnApi.areas());
    await rpnCall(ev, rpnApi.plans());
    expect(sent()).toEqual([
      {
        method: "GET",
        url: `${BASE}/admin/overview`,
        auth: "Bearer t1",
        body: undefined,
      },
      {
        method: "GET",
        url: `${BASE}/admin/areas`,
        auth: "Bearer t1",
        body: undefined,
      },
      {
        method: "GET",
        url: `${BASE}/admin/plans`,
        auth: "Bearer t1",
        body: undefined,
      },
    ]);
  });

  it("partners: defaults send only sort and limit", async () => {
    fetchMock.mockResolvedValue(json(200, { items: [], nextCursor: null }));
    await rpnCall(
      ev,
      rpnApi.partners(partnersApiQuery(partnersQuery.parse({}))),
    );
    expect(sent()[0].url).toBe(`${BASE}/admin/partners?sort=newest&limit=25`);
  });

  it("listings: every filter, with the API's names", async () => {
    fetchMock.mockResolvedValue(json(200, { items: [], nextCursor: null }));
    const view = listingsQuery.parse({
      type: "property",
      visibility: "live",
      escapia: "link_failed",
      area: "las-conchas",
      partner: ID,
      q: "casa sol",
      cursor: ID,
    });
    await rpnCall(ev, rpnApi.listings(listingsApiQuery(view)));
    const url = new URL(sent()[0].url);
    expect(url.pathname).toBe("/api/v1/admin/listings");
    expect([...url.searchParams]).toEqual([
      ["type", "property"],
      ["visibility", "live"],
      ["escapia", "link_failed"],
      ["area", "las-conchas"],
      ["partnerId", ID],
      ["q", "casa sol"],
      ["sort", "newest"],
      ["cursor", ID],
      ["limit", "25"],
    ]);
  });

  it("inquiries: partner/listing become partnerId/listingId", async () => {
    fetchMock.mockResolvedValue(json(200, { items: [], nextCursor: null }));
    const view = inquiriesQuery.parse({ status: "pending", listing: ID });
    await rpnCall(ev, rpnApi.inquiries(inquiriesApiQuery(view)));
    expect(sent()[0].url).toBe(
      `${BASE}/admin/inquiries?status=pending&listingId=${ID}&limit=25`,
    );
  });

  it("details encode the id as one path segment", async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await rpnCall(ev, rpnApi.partner(ID));
    await rpnCall(ev, rpnApi.listing(ID));
    await rpnCall(ev, rpnApi.inquiry("../plans"));
    expect(sent().map((c) => c.url)).toEqual([
      `${BASE}/admin/partners/${ID}`,
      `${BASE}/admin/listings/${ID}`,
      `${BASE}/admin/inquiries/..%2Fplans`,
    ]);
  });

  it("updatePlan PATCHes the body as given", async () => {
    fetchMock.mockResolvedValue(json(200, { id: ID }));
    const body = {
      expectedUpdatedAt: "2026-12-08T18:00:00.000Z",
      displayName: "Pro",
      isActive: true,
    };
    const [error, plan] = await rpnCall(ev, rpnApi.updatePlan(ID, body));
    expect(error).toBeNull();
    expect(plan).toEqual({ id: ID });
    expect(sent()[0]).toMatchObject({
      method: "PATCH",
      url: `${BASE}/admin/plans/${ID}`,
      body,
    });
  });
});

describe("rpnCall: errors and token refresh", () => {
  it("returns the API's error code and status (Nest body)", async () => {
    fetchMock.mockResolvedValue(
      json(404, {
        statusCode: 404,
        message: "listing_not_found",
        error: "Not Found",
      }),
    );
    expect(await rpnCall(ev, rpnApi.listing(ID))).toEqual([
      { status: 404, message: "listing_not_found" },
      null,
    ]);
    expect(dropSiteToken).not.toHaveBeenCalled();
  });

  it("a 401 drops the token and retries once with a fresh one", async () => {
    vi.mocked(getSiteToken)
      .mockResolvedValueOnce(token("old") as never)
      .mockResolvedValueOnce(token("new") as never);
    fetchMock
      .mockResolvedValueOnce(json(401, { message: "invalid_token" }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    expect(await rpnCall(ev, rpnApi.overview())).toEqual([null, { ok: true }]);
    expect(dropSiteToken).toHaveBeenCalledTimes(1);
    expect(sent().map((c) => c.auth)).toEqual(["Bearer old", "Bearer new"]);
  });

  it("a 403 admin_only also retries once (token minted before a promotion)", async () => {
    vi.mocked(getSiteToken)
      .mockResolvedValueOnce(token("moderator") as never)
      .mockResolvedValueOnce(token("admin") as never);
    fetchMock
      .mockResolvedValueOnce(json(403, { message: "admin_only" }))
      .mockResolvedValueOnce(json(200, { items: [] }));
    expect(await rpnCall(ev, rpnApi.plans())).toEqual([null, { items: [] }]);
    expect(dropSiteToken).toHaveBeenCalledTimes(1);
  });

  it("a second admin_only is final; other 403s never retry", async () => {
    fetchMock.mockImplementation(async () =>
      json(403, { message: "admin_only" }),
    );
    expect(await rpnCall(ev, rpnApi.plans())).toEqual([
      { status: 403, message: "admin_only" },
      null,
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    vi.mocked(dropSiteToken).mockReset();
    fetchMock.mockResolvedValue(json(403, { message: "staff_email_conflict" }));
    await rpnCall(ev, rpnApi.overview());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(dropSiteToken).not.toHaveBeenCalled();
  });

  it("a site-token failure never reaches the RPN API", async () => {
    vi.mocked(getSiteToken).mockResolvedValue([
      { status: 403, message: "no_site_access" },
      null,
    ] as never);
    expect(await rpnCall(ev, rpnApi.overview())).toEqual([
      { status: 403, message: "no_site_access" },
      null,
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validation errors keep their code", async () => {
    fetchMock.mockResolvedValue(
      json(400, {
        message: "validation_failed",
        issues: [{ path: ["limit"], code: "too_big" }],
      }),
    );
    expect(
      await rpnCall(
        ev,
        rpnApi.partners(partnersApiQuery(partnersQuery.parse({}))),
      ),
    ).toEqual([{ status: 400, message: "validation_failed" }, null]);
  });
});
