import { describe, expect, it } from "vitest";
import type { AdminArea, AdminListingDetail } from "./contract";
import {
  areaOptions,
  escapiaBadge,
  isPlaceholderSlug,
  listingPrice,
  listingRating,
  listingsEmptyText,
  listingsFiltered,
  partnerChipName,
  visibilityChecks,
  visibilitySummary,
} from "./listings";
import { listingsQuery } from "./query";
import { describeHouseRules } from "./snapshot";

const view = (params: Record<string, string> = {}) =>
  listingsQuery.parse(params);

type Visibility = AdminListingDetail["visibility"];
const visible: Visibility = {
  public: true,
  live: true,
  listingApproved: true,
  partnerActive: true,
  partnerNotArchived: true,
  propertyVisible: true,
  subscription: "ok",
};

const area = (slug: string, name: string, isActive = true): AdminArea => ({
  id: slug,
  slug,
  name,
  city: "Puerto Peñasco",
  isActive,
  sortOrder: 0,
  listingCount: 1,
});

describe("listingsEmptyText / listingsFiltered", () => {
  it("names the search, then filters, then paging", () => {
    expect(listingsEmptyText(view({ q: "sol", type: "event" }))).toBe(
      "No listings match “sol”.",
    );
    expect(listingsEmptyText(view({ area: "none" }))).toBe(
      "No listings match these filters.",
    );
    expect(
      listingsEmptyText(
        view({ cursor: "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab" }),
      ),
    ).toBe("No more listings.");
    expect(listingsEmptyText(view())).toBe("No listings yet.");
  });

  it("sort and cursor alone are not filters; the partner chip is", () => {
    expect(listingsFiltered(view({ sort: "name" }))).toBe(false);
    expect(
      listingsFiltered(
        view({ partner: "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab" }),
      ),
    ).toBe(true);
  });
});

describe("isPlaceholderSlug", () => {
  it("flags intake drafts' draft-<uuid> slugs only", () => {
    expect(isPlaceholderSlug("draft-0b9a3c3e")).toBe(true);
    expect(isPlaceholderSlug("casa-sol")).toBe(false);
    expect(isPlaceholderSlug("casa-draft-sol")).toBe(false);
  });
});

describe("escapiaBadge", () => {
  it("only Oceano-managed properties get one", () => {
    expect(escapiaBadge(null)).toBeNull();
    expect(
      escapiaBadge({
        strategy: "self_managed",
        escapiaStatus: "not_applicable",
        linkFailed: false,
      }),
    ).toBeNull();
  });

  it("link failed beats pending; linked is success", () => {
    const managed = {
      strategy: "oceano_managed" as const,
      escapiaStatus: "pending" as const,
    };
    expect(escapiaBadge({ ...managed, linkFailed: true })).toEqual({
      label: "Escapia: link failed",
      tone: "danger",
    });
    expect(escapiaBadge({ ...managed, linkFailed: false })).toEqual({
      label: "Escapia: waiting for keying",
      tone: "warning",
    });
    expect(
      escapiaBadge({ ...managed, escapiaStatus: "linked", linkFailed: false }),
    ).toEqual({ label: "Escapia: linked", tone: "success" });
  });
});

describe("areaOptions", () => {
  it("keeps the API order, marks inactive areas and ends with No area", () => {
    expect(
      areaOptions(
        [area("las-conchas", "Las Conchas"), area("old", "Old", false)],
        "",
      ),
    ).toEqual([
      { value: "las-conchas", label: "Las Conchas" },
      { value: "old", label: "Old (inactive)" },
      { value: "none", label: "No area" },
    ]);
  });

  it("keeps an unknown slug from the URL selectable", () => {
    expect(areaOptions([], "gone")).toEqual([
      { value: "gone", label: "gone" },
      { value: "none", label: "No area" },
    ]);
    expect(areaOptions([], "none")).toHaveLength(1);
  });
});

describe("partnerChipName", () => {
  it("reads the company from the first row", () => {
    expect(
      partnerChipName([
        { partner: { id: "p", companyName: "Casa Sol" } },
      ] as never),
    ).toBe("Casa Sol");
    expect(partnerChipName([])).toBe("selected company");
  });
});

describe("visibility checklist (D10)", () => {
  it("one row per view condition; properties' row is n/a for other types", () => {
    const rows = visibilityChecks({
      ...visible,
      public: false,
      live: false,
      partnerActive: false,
      propertyVisible: null,
      subscription: "missing",
    });
    expect(rows.map((r) => r.state)).toEqual([
      "pass",
      "fail",
      "pass",
      "na",
      "fail",
    ]);
    expect(rows[4].detail).toMatch(/No subscription row/);
  });

  it("summary: public, live but not public, not live", () => {
    expect(visibilitySummary(visible).label).toBe("Public now");
    const hidden = visibilitySummary({
      ...visible,
      public: false,
      subscription: "missing",
    });
    expect(hidden.label).toBe("Live, not public");
    expect(hidden.detail).toMatch(/no active subscription/);
    expect(
      visibilitySummary({ ...visible, public: false, live: false }).label,
    ).toBe("Not live");
  });

  it("past due with the grace period over: the subscription row fails and says why", () => {
    const v = {
      ...visible,
      public: false,
      subscription: "past_due_expired" as const,
    };
    const rows = visibilityChecks(v);
    expect(rows[4].state).toBe("fail");
    expect(rows[4].detail).toMatch(/grace period has ended/);
    const summary = visibilitySummary(v);
    expect(summary.label).toBe("Live, not public");
    expect(summary.detail).toMatch(/past due/);
  });

  it("every row passes but the view leaves it out: says another reason", () => {
    expect(visibilitySummary({ ...visible, public: false }).detail).toMatch(
      /another reason/,
    );
  });
});

describe("listingPrice / listingRating", () => {
  it("formats cents with unit, a band, or nothing", () => {
    expect(
      listingPrice({
        fromCents: 12000,
        currency: "USD",
        unit: "night",
        band: null,
      }),
    ).toBe("From $120.00 per night");
    expect(
      listingPrice({ fromCents: 0, currency: "USD", unit: null, band: null }),
    ).toBe("From $0.00");
    expect(
      listingPrice({ fromCents: null, currency: "USD", unit: null, band: 2 }),
    ).toBe("$$ (price band 2 of 4)");
    expect(
      listingPrice({
        fromCents: null,
        currency: "USD",
        unit: null,
        band: null,
      }),
    ).toBeNull();
  });

  it("rating needs reviews", () => {
    expect(listingRating({ avg: 4.5, count: 12 })).toBe("4.5 from 12 reviews");
    expect(listingRating({ avg: 5, count: 1 })).toBe("5.0 from 1 review");
    expect(listingRating({ avg: null, count: 0 })).toBeNull();
  });
});

describe("describeHouseRules", () => {
  it("lays out HouseRulesV1 like the request page", () => {
    const rows = describeHouseRules({
      schemaVersion: 1,
      checkInTime: "15:00",
      checkOutTime: "11:00",
      petsAllowed: true,
      smokingAllowed: false,
      eventsAllowed: false,
      quietHours: { from: "22:00", to: "08:00" },
    });
    expect(rows?.find((r) => r.label === "Pets allowed")?.value).toBe("Yes");
    expect(rows?.find((r) => r.label === "Quiet hours")?.value).toBe(
      "22:00 to 08:00",
    );
  });

  it("an unknown shape is null (shown as raw JSON)", () => {
    expect(describeHouseRules({ schemaVersion: 2 })).toBeNull();
  });
});
