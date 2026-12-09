import { component$, Slot } from "@qwik.dev/core";
import { routeLoader$ } from "@qwik.dev/router";
import Forbidden from "~/components/shell/Forbidden";
import NavLink from "~/components/shell/NavLink";
import type { NavMatch } from "~/components/shell/nav-match";
import { Badge, heading } from "~/components/ui";
import { RPN_SITE, rpnIsAdmin } from "~/features/rpn/roles";
import {
  accessDeniedOf,
  requireSite,
  siteRoleOf,
} from "~/lib/auth/guard.server";

/** RockyPoint.net: staff with an rpn grant (owners have every site). No grant → 403 page. */
export const onRequest = requireSite(RPN_SITE);

export const useRpnAccess = routeLoader$((ev) => {
  const role = siteRoleOf(ev, RPN_SITE);
  return { denied: accessDeniedOf(ev), role, isAdmin: rpnIsAdmin(role) };
});

type Section = {
  label: string;
  href: string;
  match: NavMatch;
  alsoMatch?: string[];
  adminOnly?: boolean;
};

/** The module's sections, in order (plan §1 "Module nav"). Plans only renders for admins (RPN 10). */
const SECTIONS: Section[] = [
  { label: "Overview", href: "/sites/rpn/", match: "exact" },
  {
    label: "Reviews",
    href: "/sites/rpn/reviews/",
    match: "prefix",
    alsoMatch: ["/sites/rpn/requests/"],
  },
  { label: "Escapia", href: "/sites/rpn/escapia/", match: "prefix" },
  { label: "Partners", href: "/sites/rpn/partners/", match: "prefix" },
  { label: "Listings", href: "/sites/rpn/listings/", match: "prefix" },
  { label: "Inquiries", href: "/sites/rpn/inquiries/", match: "prefix" },
  {
    label: "Plans",
    href: "/sites/rpn/plans/",
    match: "prefix",
    adminOnly: true,
  },
];

const tab =
  "shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold whitespace-nowrap text-gray-600 hover:text-gray-900 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center dark:text-gray-300 dark:hover:text-white";
const activeTab = "bg-surface text-gray-900 shadow-sm dark:text-white";

export default component$(() => {
  const access = useRpnAccess();
  if (access.value.denied)
    return <Forbidden denied={access.value.denied} siteName="RockyPoint.net" />;
  const sections = SECTIONS.filter((s) => !s.adminOnly || access.value.isAdmin);
  return (
    <div class="flex min-w-0 flex-col gap-4">
      <header class="flex min-w-0 flex-col gap-3 px-1">
        <div>
          <h1
            class={heading({
              level: "page",
              class: "flex flex-wrap items-center gap-2",
            })}
          >
            RockyPoint.net
            {access.value.role && (
              <Badge tone="info">{access.value.role}</Badge>
            )}
          </h1>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Partner companies, listings and inquiries on RockyPoint.net.
          </p>
        </div>
        {/* why overflow-x-auto: seven pills don't fit a phone; the nav scrolls, the page never does. */}
        <nav
          aria-label="RockyPoint.net sections"
          class="bg-surface-3 flex max-w-full gap-1 self-start overflow-x-auto rounded-full p-1"
          data-testid="rpn-nav"
        >
          {sections.map((s) => (
            <NavLink
              key={s.href}
              href={s.href}
              match={s.match}
              alsoMatch={s.alsoMatch}
              class={tab}
              activeClass={activeTab}
              data-testid={`rpn-nav-${s.label.toLowerCase()}`}
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <Slot />
    </div>
  );
});
