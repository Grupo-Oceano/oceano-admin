import { component$, Slot } from "@qwik.dev/core";
import { Link, useLocation, type LinkProps } from "@qwik.dev/router";
import { isNavActive, type NavMatch } from "./nav-match";

type NavLinkProps = LinkProps & {
  activeClass?: string;
  /** `exact` (default): active only on `href`. `prefix`: also on every page below it. */
  match?: NavMatch;
  /** More sections (prefix-matched) that count as this link, e.g. `/sites/rpn/requests/` for Reviews. */
  alsoMatch?: string[];
};

/** A `Link` that adds `activeClass` (and `aria-current`) when its `href` is the current page. */
export default component$<NavLinkProps>(
  ({ activeClass, match, alsoMatch, ...props }) => {
    const location = useLocation();
    const active = isNavActive(
      location.url.pathname,
      props.href ?? "",
      match,
      alsoMatch,
    );
    return (
      <Link
        {...props}
        aria-current={active ? "page" : undefined}
        class={[props.class, active && activeClass]}
      >
        <Slot />
      </Link>
    );
  },
);
