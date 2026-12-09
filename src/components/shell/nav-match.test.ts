import { describe, expect, it } from "vitest";
import { isNavActive } from "./nav-match";

describe("isNavActive", () => {
  it("exact: only the href itself, trailing slash or not", () => {
    expect(isNavActive("/sites/rpn/", "/sites/rpn/")).toBe(true);
    expect(isNavActive("/sites/rpn", "/sites/rpn/")).toBe(true);
    expect(isNavActive("/sites/rpn/partners/", "/sites/rpn/")).toBe(false);
  });

  it("prefix: the section and its detail pages, not look-alike siblings", () => {
    const partners = "/sites/rpn/partners/";
    expect(isNavActive("/sites/rpn/partners/", partners, "prefix")).toBe(true);
    expect(
      isNavActive(
        "/sites/rpn/partners/0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab/",
        partners,
        "prefix",
      ),
    ).toBe(true);
    expect(isNavActive("/sites/rpn/partners-old/", partners, "prefix")).toBe(
      false,
    );
    expect(isNavActive("/sites/rpn/", partners, "prefix")).toBe(false);
  });

  it("alsoMatch: request detail pages count as Reviews", () => {
    const reviews = (path: string) =>
      isNavActive(path, "/sites/rpn/reviews/", "prefix", [
        "/sites/rpn/requests/",
      ]);
    expect(reviews("/sites/rpn/reviews/")).toBe(true);
    expect(
      reviews("/sites/rpn/requests/0b9a3c3e-1f2a-4c1d-9e1f-1234567890ab/"),
    ).toBe(true);
    expect(reviews("/sites/rpn/escapia/")).toBe(false);
  });

  it("the root href with prefix matches everything below it", () => {
    expect(isNavActive("/access/", "/", "prefix")).toBe(true);
    expect(isNavActive("/access/", "/")).toBe(false);
  });
});
