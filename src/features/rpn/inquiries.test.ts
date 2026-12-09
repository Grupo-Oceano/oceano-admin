import { describe, expect, it } from "vitest";
import type { AdminInquiryListItem } from "./contract";
import {
  formatDay,
  inquiriesEmptyText,
  inquiriesFiltered,
  inquiryChipNames,
  inquiryStatusTone,
  inquiryStayLabel,
  nightsBetween,
  noInquiriesAtAll,
  partySizeLabel,
} from "./inquiries";
import { inquiriesQuery } from "./query";

const ID = "0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab";
const view = (params: Record<string, string> = {}) =>
  inquiriesQuery.parse(params);

const row: AdminInquiryListItem = {
  id: ID,
  status: "pending",
  createdAt: "2026-12-01T10:00:00.000Z",
  guestName: "Ana López",
  guestEmail: "ana@example.mx",
  checkinDate: "2027-01-10",
  checkoutDate: "2027-01-14",
  partySize: 4,
  listing: { id: ID, name: "Casa Sol", type: "property" },
  partner: { id: ID, companyName: "Casa Sol SA" },
};

describe("inquiryStatusTone", () => {
  it("pending warns, viewed informs, responded succeeds, the rest is muted", () => {
    expect(inquiryStatusTone("pending")).toBe("warning");
    expect(inquiryStatusTone("viewed")).toBe("info");
    expect(inquiryStatusTone("responded")).toBe("success");
    expect(inquiryStatusTone("closed")).toBe("muted");
    expect(inquiryStatusTone("something_new")).toBe("muted");
  });
});

describe("inquiriesEmptyText / inquiriesFiltered / noInquiriesAtAll", () => {
  it("names the search, then filters, then paging", () => {
    expect(inquiriesEmptyText(view({ q: "ana", status: "closed" }))).toBe(
      "No inquiries match “ana”.",
    );
    expect(inquiriesEmptyText(view({ listing: ID }))).toBe(
      "No inquiries match these filters.",
    );
    expect(inquiriesEmptyText(view({ cursor: ID }))).toBe("No more inquiries.");
    expect(inquiriesEmptyText(view())).toBe("No inquiries yet.");
  });

  it("the cursor alone is not a filter; the chips are", () => {
    expect(inquiriesFiltered(view({ cursor: ID }))).toBe(false);
    expect(inquiriesFiltered(view({ partner: ID }))).toBe(true);
    expect(inquiriesFiltered(view({ listing: ID }))).toBe(true);
    expect(inquiriesFiltered(view({ status: "viewed" }))).toBe(true);
  });

  it("the 'form may not be live' note only shows on the unfiltered, empty first page", () => {
    expect(noInquiriesAtAll(view(), [])).toBe(true);
    expect(noInquiriesAtAll(view(), [row])).toBe(false);
    expect(noInquiriesAtAll(view({ status: "pending" }), [])).toBe(false);
    expect(noInquiriesAtAll(view({ cursor: ID }), [])).toBe(false);
  });
});

describe("inquiryChipNames", () => {
  it("takes names from the first row, else generic words", () => {
    expect(inquiryChipNames([row])).toEqual({
      partner: "Casa Sol SA",
      listing: "Casa Sol",
    });
    expect(inquiryChipNames([])).toEqual({
      partner: "selected company",
      listing: "selected listing",
    });
  });
});

describe("dates", () => {
  it("formats a calendar date without a time zone shift", () => {
    expect(formatDay("2027-01-10")).toBe("Jan 10, 2027");
    expect(formatDay("2027-12-31")).toBe("Dec 31, 2027");
    expect(formatDay("soon")).toBe("soon");
  });

  it("counts nights", () => {
    expect(nightsBetween("2027-01-10", "2027-01-14")).toBe(4);
    // Across the March DST change in the US: still whole nights.
    expect(nightsBetween("2027-03-13", "2027-03-15")).toBe(2);
    expect(nightsBetween("x", "2027-01-14")).toBeNull();
  });

  it("describes the stay from whichever dates exist", () => {
    expect(inquiryStayLabel("2027-01-10", "2027-01-14")).toBe(
      "Jan 10, 2027 → Jan 14, 2027 (4 nights)",
    );
    expect(inquiryStayLabel("2027-01-10", "2027-01-11")).toBe(
      "Jan 10, 2027 → Jan 11, 2027 (1 night)",
    );
    expect(inquiryStayLabel("2027-01-10", "2027-01-10")).toBe(
      "Jan 10, 2027 → Jan 10, 2027",
    );
    expect(inquiryStayLabel("2027-01-10", null)).toBe("From Jan 10, 2027");
    expect(inquiryStayLabel(null, "2027-01-14")).toBe("Until Jan 14, 2027");
    expect(inquiryStayLabel(null, null)).toBeNull();
  });

  it("labels the party size", () => {
    expect(partySizeLabel(1)).toBe("1 guest");
    expect(partySizeLabel(4)).toBe("4 guests");
    expect(partySizeLabel(null)).toBeNull();
  });
});
