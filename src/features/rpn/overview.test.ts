import { describe, expect, it } from "vitest";
import type { AdminOverview } from "./contract";
import { oldestWaiting, overviewCards } from "./overview";

/** The plan's §2.2 example response. */
const overview: AdminOverview = {
  reviews: {
    open: 4,
    openPartners: 1,
    openListings: 3,
    oldestOpenAt: "2026-12-01T10:00:00.000Z",
  },
  escapia: { pending: 2, unclaimed: 1, linkFailed: 0 },
  listings: {
    byStatus: {
      draft: 10,
      pending_review: 3,
      approved: 21,
      rejected: 2,
      archived: 1,
    },
    liveByType: {
      property: 13,
      restaurant: 4,
      leisure: 2,
      event: 0,
      attraction: 0,
    },
    live: 19,
    publicNow: 0,
  },
  partners: {
    profile_incomplete: 5,
    in_review: 1,
    rejected: 0,
    approved: 12,
    archived: 0,
  },
  inquiries: { pending: 0, last30Days: 0 },
  generatedAt: "2026-12-08T18:00:00.000Z",
};

const cards = overviewCards(overview);
const stat = (id: string) =>
  [...cards.headline, ...cards.groups.flatMap((g) => g.stats)].find(
    (s) => s.id === id,
  );

describe("overviewCards: each count links to the list of the rows it counts", () => {
  it("headline numbers", () => {
    expect(cards.headline.map((s) => [s.id, s.count, s.href])).toEqual([
      ["open-reviews", 4, "/sites/rpn/reviews/"],
      ["escapia-pending", 2, "/sites/rpn/escapia/"],
      ["live-listings", 19, "/sites/rpn/listings/?visibility=live"],
      ["pending-inquiries", 0, "/sites/rpn/inquiries/?status=pending"],
    ]);
  });

  it("reviews and Escapia", () => {
    expect(stat("reviews-partners")).toMatchObject({
      count: 1,
      href: "/sites/rpn/reviews/?subject=partner",
    });
    expect(stat("reviews-listings")?.href).toBe(
      "/sites/rpn/reviews/?subject=listing",
    );
    expect(stat("escapia-unclaimed")?.href).toBe(
      "/sites/rpn/escapia/?assignee=unassigned",
    );
    expect(stat("escapia-link-failed")?.href).toBe(
      "/sites/rpn/listings/?escapia=link_failed",
    );
  });

  it("live per type uses visibility=live; public now uses visibility=public", () => {
    expect(stat("live-property")).toMatchObject({
      count: 13,
      href: "/sites/rpn/listings/?type=property&visibility=live",
    });
    expect(stat("live-leisure")?.label).toBe("Activities");
    expect(stat("public-now")).toMatchObject({
      count: 0,
      href: "/sites/rpn/listings/?visibility=public",
    });
  });

  it("partners per state, and all of them", () => {
    expect(stat("partners-approved")).toMatchObject({
      count: 12,
      href: "/sites/rpn/partners/?state=approved",
    });
    expect(stat("partners-all")).toMatchObject({
      count: 18,
      href: "/sites/rpn/partners/",
    });
  });

  it("last 30 days has no matching filter, so no link", () => {
    expect(stat("inquiries-30-days")?.href).toBeNull();
  });

  it("the live-but-not-public gap points at visibility=hidden", () => {
    expect(cards.gap).toEqual({
      count: 19,
      href: "/sites/rpn/listings/?visibility=hidden",
    });
    const none = overviewCards({
      ...overview,
      listings: { ...overview.listings, publicNow: 19 },
    });
    expect(none.gap).toBeNull();
  });

  it("tolerates a type or state the API doesn't send (counts as 0)", () => {
    const partial = overviewCards({
      ...overview,
      partners: { approved: 2 } as AdminOverview["partners"],
    });
    const all = partial.groups
      .find((g) => g.id === "partners")
      ?.stats.find((s) => s.id === "partners-all");
    expect(all?.count).toBe(2);
  });
});

describe("oldestWaiting", () => {
  it("measures at generatedAt", () => {
    expect(
      oldestWaiting(overview.reviews.oldestOpenAt, overview.generatedAt),
    ).toBe("Oldest waiting 7 days");
    expect(
      oldestWaiting("2026-12-07T17:00:00.000Z", overview.generatedAt),
    ).toBe("Oldest waiting 1 day");
    expect(
      oldestWaiting("2026-12-08T10:00:00.000Z", overview.generatedAt),
    ).toBe("Oldest waiting less than a day");
    expect(oldestWaiting(null, overview.generatedAt)).toBeUndefined();
    expect(oldestWaiting("nope", overview.generatedAt)).toBeUndefined();
  });

  it("is the reviews group's note", () => {
    expect(cards.groups.find((g) => g.id === "reviews")?.note).toBe(
      "Oldest waiting 7 days",
    );
  });
});
