import { describe, expect, it } from "vitest";
import {
  approveRequestInput,
  linkEscapiaInput,
  rejectRequestInput,
} from "./contract";
import {
  escapiaQueueHref,
  escapiaQueueQuery,
  inquiriesApiQuery,
  inquiriesHref,
  inquiriesQuery,
  legacyReviewQueueRedirect,
  listingsApiQuery,
  listingsHref,
  listingsQuery,
  parseListingsView,
  partnersApiQuery,
  partnersHref,
  partnersQuery,
  reviewQueueApiQuery,
  reviewQueueHref,
  reviewQueueQuery,
} from "./query";
import { describeSnapshot, requestedStrategyOf } from "./snapshot";

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";

describe("review queue query", () => {
  it("defaults and drops unknown values", () => {
    expect(reviewQueueQuery.parse({})).toEqual({
      status: "open",
      subject: "",
      cursor: "",
    });
    expect(
      reviewQueueQuery.parse({ status: "x", subject: "y", cursor: "../evil" }),
    ).toEqual({
      status: "open",
      subject: "",
      cursor: "",
    });
  });

  it("keeps valid values and lowercases the cursor", () => {
    expect(
      reviewQueueQuery.parse({
        status: "approved",
        subject: "listing",
        cursor: ID.toUpperCase(),
      }),
    ).toEqual({ status: "approved", subject: "listing", cursor: ID });
  });

  it("builds canonical hrefs and the API query", () => {
    expect(reviewQueueHref({ status: "open" })).toBe("/sites/rpn/reviews/");
    expect(
      reviewQueueHref({ status: "rejected", subject: "partner", cursor: ID }),
    ).toBe(`/sites/rpn/reviews/?status=rejected&subject=partner&cursor=${ID}`);
    expect(
      reviewQueueApiQuery({ status: "open", subject: "", cursor: "" }),
    ).toEqual({
      status: "open",
      subject: undefined,
      cursor: undefined,
      limit: 25,
    });
  });
});

describe("legacy review queue links (plan D6)", () => {
  const at = (path: string) =>
    legacyReviewQueueRedirect(new URL(`http://x${path}`));

  it("sends old queue URLs to /sites/rpn/reviews/ with the same query", () => {
    expect(at("/sites/rpn/?status=approved")).toBe(
      "/sites/rpn/reviews/?status=approved",
    );
    expect(at(`/sites/rpn?subject=listing&cursor=${ID}`)).toBe(
      `/sites/rpn/reviews/?subject=listing&cursor=${ID}`,
    );
    expect(at("/sites/rpn/?status=rejected&qloaders=1&qaction=x")).toBe(
      "/sites/rpn/reviews/?status=rejected",
    );
  });

  it("leaves the overview and every page below it alone (no loop)", () => {
    expect(at("/sites/rpn/")).toBeNull();
    expect(at("/sites/rpn/?foo=1")).toBeNull();
    expect(at("/sites/rpn/reviews/?status=approved")).toBeNull();
    expect(at("/sites/rpn/escapia/?status=x")).toBeNull();
  });
});

describe("partners query", () => {
  it("defaults, drops unknown values, bounds q", () => {
    expect(partnersQuery.parse({})).toEqual({
      state: "",
      q: "",
      sort: "newest",
      cursor: "",
    });
    expect(
      partnersQuery.parse({
        state: "no_partner",
        q: " a ",
        sort: "x",
        cursor: "1",
      }),
    ).toEqual({ state: "", q: "", sort: "newest", cursor: "" });
    expect(partnersQuery.parse({ q: "x".repeat(101) }).q).toBe("");
    expect(partnersQuery.parse({ q: "  Casa Sol  " }).q).toBe("Casa Sol");
  });

  it("writes canonical hrefs and maps the API query", () => {
    expect(partnersHref({})).toBe("/sites/rpn/partners/");
    expect(
      partnersHref({ cursor: ID, sort: "name", q: "sol", state: "approved" }),
    ).toBe(`/sites/rpn/partners/?state=approved&q=sol&sort=name&cursor=${ID}`);
    expect(partnersHref({ sort: "newest" })).toBe("/sites/rpn/partners/");
    expect(partnersApiQuery(partnersQuery.parse({}))).toEqual({
      state: undefined,
      q: undefined,
      sort: "newest",
      cursor: undefined,
      limit: 25,
    });
  });
});

describe("listings query", () => {
  it("defaults and keeps valid values", () => {
    expect(listingsQuery.parse({})).toEqual({
      type: "",
      status: "",
      visibility: "",
      strategy: "",
      escapia: "",
      area: "",
      partner: "",
      q: "",
      sort: "newest",
      cursor: "",
    });
    const view = listingsQuery.parse({
      type: "property",
      status: "approved",
      visibility: "hidden",
      strategy: "oceano_managed",
      escapia: "link_failed",
      area: "Las-Conchas",
      partner: ID.toUpperCase(),
      q: "U-123",
      sort: "oldest",
      cursor: ID,
    });
    expect(view).toMatchObject({
      area: "las-conchas",
      partner: ID,
      visibility: "hidden",
      escapia: "link_failed",
    });
  });

  it("drops bad values: area alphabet, partner uuid, unknown enums", () => {
    expect(
      listingsQuery.parse({
        type: "hotel",
        visibility: "secret",
        area: "../x",
        partner: "casa-sol",
      }),
    ).toMatchObject({ type: "", visibility: "", area: "", partner: "" });
    expect(listingsQuery.parse({ area: "none" }).area).toBe("none");
  });

  it("strategy and escapia only apply to properties", () => {
    expect(
      parseListingsView({
        type: "restaurant",
        strategy: "self_managed",
        escapia: "linked",
      }),
    ).toMatchObject({ type: "restaurant", strategy: "", escapia: "" });
    expect(parseListingsView({ escapia: "linked" }).escapia).toBe("linked");
  });

  it("writes params in a fixed order and maps partner → partnerId", () => {
    expect(
      listingsHref({
        cursor: ID,
        sort: "name",
        q: "sol",
        partner: ID,
        area: "none",
        escapia: "pending",
        strategy: "oceano_managed",
        visibility: "live",
        status: "approved",
        type: "property",
      }),
    ).toBe(
      `/sites/rpn/listings/?type=property&status=approved&visibility=live&strategy=oceano_managed&escapia=pending&area=none&partner=${ID}&q=sol&sort=name&cursor=${ID}`,
    );
    expect(listingsHref({ visibility: "live", type: "event" })).toBe(
      "/sites/rpn/listings/?type=event&visibility=live",
    );
    const api = listingsApiQuery(
      listingsQuery.parse({ partner: ID, area: "none" }),
    );
    expect(api).toEqual({
      type: undefined,
      status: undefined,
      visibility: undefined,
      strategy: undefined,
      escapia: undefined,
      area: "none",
      partnerId: ID,
      q: undefined,
      sort: "newest",
      cursor: undefined,
      limit: 25,
    });
    expect(Object.keys(api)).not.toContain("partner");
  });
});

describe("inquiries query", () => {
  it("defaults, uuid filters, canonical href, API names", () => {
    expect(inquiriesQuery.parse({ status: "spam", listing: "x" })).toEqual({
      status: "",
      partner: "",
      listing: "",
      q: "",
      cursor: "",
    });
    const view = inquiriesQuery.parse({
      status: "pending",
      partner: ID,
      listing: ID.toUpperCase(),
      q: " ana@x.mx ",
    });
    expect(inquiriesHref({ ...view, cursor: ID })).toBe(
      `/sites/rpn/inquiries/?status=pending&partner=${ID}&listing=${ID}&q=ana%40x.mx&cursor=${ID}`,
    );
    expect(inquiriesApiQuery(view)).toEqual({
      status: "pending",
      partnerId: ID,
      listingId: ID,
      q: "ana@x.mx",
      cursor: undefined,
      limit: 25,
    });
  });
});

describe("escapia queue query", () => {
  it("accepts only the API's assignee filters", () => {
    expect(escapiaQueueQuery.parse({ assignee: "me" })).toEqual({
      assignee: "me",
    });
    expect(escapiaQueueQuery.parse({ assignee: "everyone" })).toEqual({
      assignee: "",
    });
    expect(escapiaQueueHref({ assignee: "unassigned" })).toBe(
      "/sites/rpn/escapia/?assignee=unassigned",
    );
    expect(escapiaQueueHref({})).toBe("/sites/rpn/escapia/");
  });
});

describe("decision inputs", () => {
  it("approve: notes and strategy are optional; blanks drop out", () => {
    expect(
      approveRequestInput.parse({ id: ID, reviewNotes: "  ", strategy: "" }),
    ).toEqual({
      id: ID,
      reviewNotes: undefined,
      strategy: undefined,
    });
    expect(
      approveRequestInput.parse({ id: ID, strategy: "oceano_managed" })
        .strategy,
    ).toBe("oceano_managed");
    expect(
      approveRequestInput.safeParse({ id: ID, strategy: "both" }).success,
    ).toBe(false);
  });

  it("reject: notes need 3+ characters after trimming", () => {
    expect(
      rejectRequestInput.safeParse({ id: ID, reviewNotes: " ab " }).success,
    ).toBe(false);
    expect(
      rejectRequestInput.parse({ id: ID, reviewNotes: " Fix photos " })
        .reviewNotes,
    ).toBe("Fix photos");
  });

  it("link-escapia: job-id-safe unit ids only", () => {
    expect(
      linkEscapiaInput.parse({ listingId: ID, escapiaUnitId: " U-123_a " })
        .escapiaUnitId,
    ).toBe("U-123_a");
    expect(
      linkEscapiaInput.safeParse({ listingId: ID, escapiaUnitId: "a:b" })
        .success,
    ).toBe(false);
    expect(
      linkEscapiaInput.safeParse({ listingId: "x", escapiaUnitId: "a" })
        .success,
    ).toBe(false);
  });
});

describe("snapshot", () => {
  it("lays out a company profile and falls back to raw JSON", () => {
    const company = {
      schemaVersion: 1,
      companyName: "Casa Sol",
      contactEmail: "a@b.mx",
    };
    expect(describeSnapshot("partner", company).kind).toBe("company");
    expect(
      describeSnapshot("partner", { ...company, schemaVersion: 2 }).kind,
    ).toBe("raw");
    expect(describeSnapshot("listing", company).kind).toBe("raw");
    expect(describeSnapshot("partner", null)).toEqual({
      kind: "raw",
      json: "null",
    });
    expect(requestedStrategyOf({ requestedStrategy: "self_managed" })).toBe(
      "self_managed",
    );
    expect(requestedStrategyOf({ requestedStrategy: "x" })).toBeUndefined();
  });
});
