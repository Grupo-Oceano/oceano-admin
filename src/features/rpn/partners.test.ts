import { describe, expect, it } from "vitest";
import type { AdminReviewHistoryItem } from "./contract";
import {
  externalHref,
  listingCountsSummary,
  listingStateBadge,
  openRequestOf,
  partnersEmptyText,
} from "./partners";
import { partnersQuery } from "./query";

const view = (params: Record<string, string> = {}) =>
  partnersQuery.parse(params);

describe("listingCountsSummary", () => {
  it("lists the non-zero buckets and always the total", () => {
    expect(
      listingCountsSummary({ total: 5, live: 3, public: 2, inReview: 1 }),
    ).toBe("3 live · 2 public · 1 in review · 5 total");
    expect(
      listingCountsSummary({ total: 2, live: 0, public: 0, inReview: 0 }),
    ).toBe("2 total");
    expect(
      listingCountsSummary({ total: 0, live: 0, public: 0, inReview: 0 }),
    ).toBe("No listings");
  });
});

describe("partnersEmptyText", () => {
  it("names the search, then the state, then paging", () => {
    expect(partnersEmptyText(view({ q: "sol", state: "approved" }))).toBe(
      "No companies match “sol”.",
    );
    expect(partnersEmptyText(view({ state: "in_review" }))).toBe(
      "No companies are in review.",
    );
    expect(
      partnersEmptyText(
        view({ cursor: "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab" }),
      ),
    ).toBe("No more companies.");
    expect(partnersEmptyText(view())).toBe("No companies have signed up yet.");
  });
});

describe("openRequestOf", () => {
  const item = (id: string, status: string) =>
    ({ id, status }) as AdminReviewHistoryItem;
  it("the newest pending or under-review request, else null", () => {
    expect(
      openRequestOf([
        item("a", "rejected"),
        item("b", "under_review"),
        item("c", "pending"),
      ])?.id,
    ).toBe("b");
    expect(openRequestOf([item("a", "approved")])).toBeNull();
    expect(openRequestOf([])).toBeNull();
  });
});

describe("listingStateBadge", () => {
  it("uses the lifecycle for properties and the status otherwise", () => {
    expect(
      listingStateBadge({ status: "approved", lifecycle: "live_self_managed" }),
    ).toEqual({ label: "Live (self-managed)", tone: "success" });
    expect(
      listingStateBadge({
        status: "approved",
        lifecycle: "pending_escapia_onboarding",
      }),
    ).toEqual({
      label: "Approved, waiting for Escapia keying",
      tone: "warning",
    });
    expect(listingStateBadge({ status: "approved", lifecycle: null })).toEqual({
      label: "Approved",
      tone: "success",
    });
    expect(
      listingStateBadge({ status: "rejected", lifecycle: null }).tone,
    ).toBe("danger");
    expect(listingStateBadge({ status: "draft", lifecycle: null }).tone).toBe(
      "muted",
    );
    expect(
      listingStateBadge({ status: "pending_review", lifecycle: null }).tone,
    ).toBe("warning");
  });
});

describe("externalHref", () => {
  it("keeps http(s), adds https to a bare host", () => {
    expect(externalHref("https://casasol.mx/a")).toBe("https://casasol.mx/a");
    expect(externalHref("http://casasol.mx")).toBe("http://casasol.mx/");
    expect(externalHref(" casasol.mx ")).toBe("https://casasol.mx/");
    expect(externalHref("www.casasol.mx:8080/x")).toBe(
      "https://www.casasol.mx:8080/x",
    );
  });

  it("refuses other schemes and non-hosts", () => {
    expect(externalHref("javascript:alert(1)")).toBeNull();
    expect(externalHref("javascript://%0aalert(1)")).toBeNull();
    expect(externalHref("mailto:a@b.mx")).toBeNull();
    expect(externalHref("ftp://casasol.mx")).toBeNull();
    expect(externalHref("casa sol")).toBeNull();
    expect(externalHref("")).toBeNull();
    expect(externalHref(null)).toBeNull();
  });
});
