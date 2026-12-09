import { component$ } from "@qwik.dev/core";
import {
  Link,
  routeLoader$,
  type DocumentHead,
  type RequestHandler,
} from "@qwik.dev/router";
import { Alert, card, heading } from "~/components/ui";
import { rpnLoaderOptions } from "~/features/rpn/actions.server";
import {
  overviewCards,
  type OverviewCards,
  type OverviewStat,
} from "~/features/rpn/overview";
import { legacyReviewQueueRedirect } from "~/features/rpn/query";
import { RPN_SITE } from "~/features/rpn/roles";
import { siteRoleOf } from "~/lib/auth/guard.server";
import { rpnApi, rpnCall } from "~/lib/backends/rpn.server";
import { loaderResult } from "~/lib/backends/unwrap.server";
import { formatDateTime } from "~/lib/utils/format";

/**
 * Plan D6: the review queue moved to `/sites/rpn/reviews/`; old queue links (`?status=`, `?subject=`,
 * `?cursor=`) land there with the same query. Only `/sites/rpn/` itself ever matches, so the pages below it
 * are never redirected.
 */
export const onGet: RequestHandler = async (ev) => {
  const target = legacyReviewQueueRedirect(ev.url);
  if (target) throw ev.redirect(301, target);
};

/** Module home: counts from `GET /admin/overview` (cached 30 s by the API). No URL state. */
export const useOverview = routeLoader$(async (ev) => {
  if (!siteRoleOf(ev, RPN_SITE))
    return {
      cards: null as OverviewCards | null,
      generatedAt: null,
      error: null,
    };
  const { data, error } = loaderResult(
    ev,
    await rpnCall(ev, rpnApi.overview()),
    rpnLoaderOptions,
  );
  return {
    cards: data ? overviewCards(data) : null,
    generatedAt: data?.generatedAt ?? null,
    error,
  };
});

const count = (n: number) => n.toLocaleString("en-US");

const statRow =
  "flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm pointer-coarse:min-h-11";

/** A breakdown row: a link when a list shows exactly these rows, plain text otherwise. */
const StatRow = component$<{ stat: OverviewStat }>(({ stat }) => {
  const body = (
    <>
      <span class="min-w-0 truncate">{stat.label}</span>
      <span class="font-semibold text-gray-900 tabular-nums dark:text-white">
        {count(stat.count)}
      </span>
    </>
  );
  return (
    <li>
      {stat.href ? (
        <Link
          href={stat.href}
          class={[
            statRow,
            "hover:bg-surface-2 text-gray-700 hover:text-sky-700 dark:text-gray-200 dark:hover:text-sky-300",
          ]}
          data-testid={`overview-${stat.id}`}
        >
          {body}
        </Link>
      ) : (
        <div
          class={[statRow, "text-gray-500 dark:text-gray-400"]}
          data-testid={`overview-${stat.id}`}
        >
          {body}
        </div>
      )}
    </li>
  );
});

export default component$(() => {
  const overview = useOverview();
  const { cards, generatedAt, error } = overview.value;

  if (!cards)
    return error ? (
      <Alert tone="danger" icon="error" role="alert" testId="overview-error">
        {error}
      </Alert>
    ) : null;

  return (
    <div class="flex flex-col gap-4" data-testid="rpn-overview">
      {cards.gap && (
        <Alert
          tone="warning"
          icon="visibility_off"
          title={`${count(cards.gap.count)} live ${cards.gap.count === 1 ? "listing isn't" : "listings aren't"} public`}
          testId="overview-gap"
        >
          They have no active subscription row yet, so the public site doesn't
          show them. Billing setup fixes this.{" "}
          <Link
            href={cards.gap.href}
            class="font-semibold text-sky-700 hover:underline dark:text-sky-300"
          >
            See them
          </Link>
        </Alert>
      )}

      <section
        aria-label="Headline numbers"
        class="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {cards.headline.map((stat) => (
          <Link
            key={stat.id}
            href={stat.href ?? undefined}
            class={card({
              class:
                "flex min-w-0 flex-col gap-1 p-4 ring-sky-500 transition hover:ring-2 focus-visible:ring-2",
            })}
            data-testid={`overview-${stat.id}`}
          >
            <span class="flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400">
              <span class="material-symbols-rounded text-lg" aria-hidden="true">
                {stat.icon}
              </span>
              <span class="truncate">{stat.label}</span>
            </span>
            <span class="text-3xl font-bold text-gray-900 tabular-nums dark:text-white">
              {count(stat.count)}
            </span>
          </Link>
        ))}
      </section>

      <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {cards.groups.map((group) => (
          <section
            key={group.id}
            class={card({ class: "flex flex-col gap-2 p-4" })}
            aria-labelledby={`overview-group-${group.id}`}
            data-testid={`overview-group-${group.id}`}
          >
            <h2
              id={`overview-group-${group.id}`}
              class={heading({ class: "flex items-center gap-2 text-base" })}
            >
              <span
                class="material-symbols-rounded text-xl text-gray-400 dark:text-gray-500"
                aria-hidden="true"
              >
                {group.icon}
              </span>
              {group.title}
            </h2>
            <ul class="flex flex-col">
              {group.stats.map((stat) => (
                <StatRow key={stat.id} stat={stat} />
              ))}
            </ul>
            {group.note && (
              <p class="px-2 text-sm text-gray-500 dark:text-gray-400">
                {group.note}
              </p>
            )}
          </section>
        ))}
      </div>

      {generatedAt && (
        <p class="px-1 text-xs text-gray-500 dark:text-gray-400">
          Counted {formatDateTime(generatedAt)} (refreshes every 30 seconds).
        </p>
      )}
    </div>
  );
});

export const head: DocumentHead = {
  title: "Overview - RockyPoint.net - Oceano Admin",
};
