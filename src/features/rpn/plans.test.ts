import { describe, expect, it } from "vitest";
import type { AdminPlan } from "./contract";
import {
  planEditInput,
  planFeatures,
  planLimits,
  planPriceLabel,
  planPriceLock,
  planUpdateBody,
  priceInputValue,
} from "./plans";

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const AT = "2026-12-01T10:00:00.123Z";

// Fixture copied from plan §2.9.
const pro: AdminPlan = {
  id: ID,
  name: "pro",
  billingCycle: "monthly",
  displayName: "Pro",
  displayNameEs: "Pro",
  priceUsdCents: 4900,
  stripePriceAttached: false,
  appearanceWeight: 40,
  landingPageSlot: false,
  mapPriority: true,
  listingBadge: true,
  analyticsEnabled: true,
  maxSlotsPerCategory: null,
  trialDays: 30,
  maxListings: null,
  isActive: true,
  subscriptionCount: 0,
  updatedAt: AT,
};

/** What the dialog posts for `pro` (checkboxes: "on" when checked, absent when not). */
const form = (over: Record<string, string | undefined> = {}) => {
  const base: Record<string, string | undefined> = {
    id: ID,
    name: "pro",
    updatedAt: AT,
    displayName: " Pro ",
    displayNameEs: "Pro",
    priceUsd: "49.00",
    appearanceWeight: "40",
    mapPriority: "on",
    listingBadge: "on",
    analyticsEnabled: "on",
    isActive: "on",
    ...over,
  };
  return Object.fromEntries(
    Object.entries(base).filter(([, v]) => v !== undefined),
  );
};

const parse = (over?: Record<string, string | undefined>) =>
  planEditInput.safeParse(form(over));
const errorsOf = (over: Record<string, string | undefined>) => {
  const r = parse(over);
  return r.success ? {} : r.error.flatten().fieldErrors;
};

describe("planEditInput → planUpdateBody", () => {
  it("maps the posted form to the full PATCH body", () => {
    const r = parse();
    expect(r.success).toBe(true);
    expect(planUpdateBody(r.data!)).toEqual({
      expectedUpdatedAt: AT,
      displayName: "Pro",
      displayNameEs: "Pro",
      priceUsdCents: 4900,
      appearanceWeight: 40,
      landingPageSlot: false,
      mapPriority: true,
      listingBadge: true,
      analyticsEnabled: true,
      isActive: true,
    });
  });

  it.each([
    ["12.5", 1250],
    ["0", 0],
    ["19.99", 1999],
    ["1000000", 100_000_000],
    ["0.07", 7],
  ])("dollars %s become %i cents, server side", (priceUsd, cents) => {
    expect(planUpdateBody(parse({ priceUsd }).data!).priceUsdCents).toBe(cents);
  });

  it.each(["12.345", "-1", "1000000.01", "abc", "1e3", "12,50"])(
    "rejects the price %s as a field error",
    (priceUsd) => {
      expect(errorsOf({ priceUsd }).priceUsd?.[0]).toMatch(/dollars/);
    },
  );

  it("a disabled (absent) or blank price is left out of the body", () => {
    expect(
      "priceUsdCents" in planUpdateBody(parse({ priceUsd: undefined }).data!),
    ).toBe(false);
    expect(
      "priceUsdCents" in planUpdateBody(parse({ priceUsd: "" }).data!),
    ).toBe(false);
  });

  it("unchecked boxes (absent) read as false", () => {
    const body = planUpdateBody(
      parse({
        mapPriority: undefined,
        listingBadge: undefined,
        analyticsEnabled: undefined,
        isActive: undefined,
      }).data!,
    );
    expect(body).toMatchObject({
      landingPageSlot: false,
      mapPriority: false,
      listingBadge: false,
      analyticsEnabled: false,
      isActive: false,
    });
  });

  it("a blank Spanish name is sent as '' (removes it); absent too", () => {
    expect(planUpdateBody(parse({ displayNameEs: "  " }).data!)).toMatchObject({
      displayNameEs: "",
    });
    expect(
      planUpdateBody(parse({ displayNameEs: undefined }).data!),
    ).toMatchObject({ displayNameEs: "" });
  });

  it("an unchanged Spanish name is left out, so the API keeps its provenance", () => {
    // Machine or stale names stay as they are on an unrelated save, and an English rename can mark
    // a human Spanish name stale (the API only does that when displayNameEs is absent).
    for (const [displayNameEs, displayNameEsOriginal] of [
      ["Pro", "Pro"],
      [" Pro ", "Pro"],
      ["", ""],
      [undefined, ""],
    ]) {
      const body = planUpdateBody(
        parse({ displayNameEs, displayNameEsOriginal }).data!,
      );
      expect("displayNameEs" in body).toBe(false);
    }
    expect(
      "displayNameEs" in
        planUpdateBody(
          parse({ displayName: "Professional", displayNameEsOriginal: "Pro" })
            .data!,
        ),
    ).toBe(false);
  });

  it("a changed Spanish name is sent, and clearing one sends ''", () => {
    expect(
      planUpdateBody(
        parse({ displayNameEs: "Profesional", displayNameEsOriginal: "Pro" })
          .data!,
      ),
    ).toMatchObject({ displayNameEs: "Profesional" });
    expect(
      planUpdateBody(
        parse({ displayNameEs: "", displayNameEsOriginal: "Pro" }).data!,
      ),
    ).toMatchObject({ displayNameEs: "" });
    expect(
      planUpdateBody(
        parse({ displayNameEs: "Pro", displayNameEsOriginal: "" }).data!,
      ),
    ).toMatchObject({ displayNameEs: "Pro" });
  });

  it("a never-updated plan sends expectedUpdatedAt null", () => {
    expect(planUpdateBody(parse({ updatedAt: "" }).data!)).toMatchObject({
      expectedUpdatedAt: null,
    });
    expect(errorsOf({ updatedAt: "yesterday" }).updatedAt).toBeDefined();
  });

  it.each(["trial", "basic"])(
    "%s: price and active flag are never sent (they're locked and not posted)",
    (name) => {
      const body = planUpdateBody(
        parse({ name, priceUsd: undefined, isActive: undefined }).data!,
      );
      expect("priceUsdCents" in body).toBe(false);
      expect("isActive" in body).toBe(false);
      // Even a forged value doesn't get through.
      const forged = planUpdateBody(parse({ name, priceUsd: "5" }).data!);
      expect("priceUsdCents" in forged).toBe(false);
    },
  );

  it("never sends maxSlotsPerCategory or other unknown keys", () => {
    const r = planEditInput.safeParse({
      ...form(),
      maxSlotsPerCategory: "1",
      trialDays: "60",
      stripePriceId: "price_x",
    });
    const body = planUpdateBody(r.data!);
    expect(Object.keys(body).sort()).toEqual(
      [
        "analyticsEnabled",
        "appearanceWeight",
        "displayName",
        "displayNameEs",
        "expectedUpdatedAt",
        "isActive",
        "landingPageSlot",
        "listingBadge",
        "mapPriority",
        "priceUsdCents",
      ].sort(),
    );
  });

  it("validates the name, weight and id", () => {
    expect(errorsOf({ displayName: "  " }).displayName).toEqual([
      "Enter a name.",
    ]);
    expect(errorsOf({ displayName: "x".repeat(61) }).displayName).toBeDefined();
    expect(
      errorsOf({ displayNameEs: "x".repeat(61) }).displayNameEs,
    ).toBeDefined();
    for (const appearanceWeight of ["-1", "101", "4.5", "x"])
      expect(errorsOf({ appearanceWeight }).appearanceWeight).toBeDefined();
    expect(errorsOf({ id: "nope" }).id).toBeDefined();
  });
});

describe("display helpers", () => {
  it("prices: Free at 0, otherwise amount per cycle", () => {
    expect(planPriceLabel(pro)).toBe("$49.00 / month");
    expect(
      planPriceLabel({ priceUsdCents: 49000, billingCycle: "yearly" }),
    ).toBe("$490.00 / year");
    expect(planPriceLabel({ priceUsdCents: 0, billingCycle: "monthly" })).toBe(
      "Free",
    );
    expect(priceInputValue(4900)).toBe("49.00");
    expect(priceInputValue(1250)).toBe("12.50");
  });

  it("price lock: free plans, Stripe-linked plans, editable paid plans", () => {
    expect(
      planPriceLock({ name: "trial", stripePriceAttached: false }),
    ).toEqual({ locked: true, hint: "Always free." });
    expect(
      planPriceLock({ name: "basic", stripePriceAttached: false }).locked,
    ).toBe(true);
    expect(planPriceLock({ name: "pro", stripePriceAttached: true })).toEqual({
      locked: true,
      hint: "Price is set in Stripe for this plan.",
    });
    expect(planPriceLock(pro).locked).toBe(false);
  });

  it("features and limits", () => {
    expect(planFeatures(pro)).toEqual([
      "Weight 40",
      "Map priority",
      "Badge",
      "Analytics",
    ]);
    expect(
      planLimits({ ...pro, maxSlotsPerCategory: 3, maxListings: 5 }),
    ).toEqual([
      { label: "Max listings per partner", value: "5" },
      { label: "Trial", value: "30 days" },
      { label: "Elite slots per category", value: "3" },
    ]);
    expect(planLimits({ ...pro, trialDays: 0 }).map((l) => l.value)).toEqual([
      "No limit",
      "None",
      "No limit",
    ]);
  });
});
