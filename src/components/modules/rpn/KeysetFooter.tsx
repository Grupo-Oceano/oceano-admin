// why: keyset pager (the lib Paginator is offset/total); the RPN lists only know "first page" and "next".
import { component$ } from "@qwik.dev/core";
import { Link } from "@qwik.dev/router";
import { button } from "~/components/ui";

interface Props {
  /** The list without a cursor; null on the first page. */
  firstHref: string | null;
  /** The list after the last row; null on the last page. */
  nextHref: string | null;
  /** `<testId>-next` on the next link. */
  testId: string;
}

/**
 * "Back to first page" / "Next page" links for a cursor-paged RPN list. Real links, so paging works without
 * JS and back/forward walk the pages. Renders nothing when there is a single page.
 * ```tsx
 * <KeysetFooter q:slot="footer" firstHref={view.cursor ? href({ ...view, cursor: "" }) : null} nextHref={…} testId="partners" />
 * ```
 */
const KeysetFooter = component$<Props>(({ firstHref, nextHref, testId }) => {
  if (!firstHref && !nextHref) return null;
  return (
    <nav
      aria-label="Pages"
      class="flex items-center justify-between gap-4 border-t border-gray-200 p-3 dark:border-gray-700"
    >
      {firstHref ? (
        <Link
          href={firstHref}
          class={button({ intent: "secondary", size: "sm" })}
          data-testid={`${testId}-first`}
        >
          Back to first page
        </Link>
      ) : (
        <span />
      )}
      {nextHref && (
        <Link
          href={nextHref}
          rel="next"
          class={button({ intent: "secondary", size: "sm" })}
          data-testid={`${testId}-next`}
        >
          Next page
          <span class="material-symbols-rounded" aria-hidden="true">
            chevron_right
          </span>
        </Link>
      )}
    </nav>
  );
});

export default KeysetFooter;
