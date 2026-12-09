import { describe, expect, it, vi } from "vitest";
import { accessDeniedOf, requireSite, requireSiteAdmin } from "./guard.server";
import { SESSION, type SessionView } from "./session";

type Ev = Parameters<ReturnType<typeof requireSiteAdmin>>[0];

const evWith = (role: string | null, internalRequest = false) => {
  const session: SessionView = {
    staff: {
      id: "s1",
      email: "a@gooceano.com",
      name: "A",
      isOwner: role === "owner",
      status: "active",
    },
    sites: role ? [{ key: "rpn", name: "RockyPoint.net", role }] : [],
    permissions: [],
    canManageAccess: { all: false, sites: [] },
  };
  return {
    sharedMap: new Map<string, unknown>([[SESSION, session]]),
    internalRequest,
    status: vi.fn(),
  } as unknown as Ev & { status: ReturnType<typeof vi.fn> };
};

describe("requireSiteAdmin", () => {
  it.each(["admin", "owner"])("%s passes", async (role) => {
    const ev = evWith(role);
    await requireSiteAdmin("rpn")(ev);
    expect(accessDeniedOf(ev)).toBeNull();
    expect(ev.status).not.toHaveBeenCalled();
  });

  it("a moderator is denied with site_admin_only and a 403", async () => {
    const ev = evWith("moderator");
    await requireSiteAdmin("rpn")(ev);
    expect(accessDeniedOf(ev)).toEqual({
      reason: "site_admin_only",
      site: "rpn",
    });
    expect(ev.status).toHaveBeenCalledWith(403);
  });

  it("the router's own data requests keep their status", async () => {
    const ev = evWith("moderator", true);
    await requireSiteAdmin("rpn")(ev);
    expect(accessDeniedOf(ev)?.reason).toBe("site_admin_only");
    expect(ev.status).not.toHaveBeenCalled();
  });

  it("no grant keeps the module layout's no_site_access reason", async () => {
    const ev = evWith(null);
    await requireSite("rpn")(ev);
    await requireSiteAdmin("rpn")(ev);
    expect(accessDeniedOf(ev)?.reason).toBe("no_site_access");
  });
});
