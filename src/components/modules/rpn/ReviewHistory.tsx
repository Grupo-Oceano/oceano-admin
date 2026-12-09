// why: custom workflow: a company's or a listing's status requests, each linking to its request page.
import { component$ } from "@qwik.dev/core";
import { Link } from "@qwik.dev/router";
import { Badge } from "~/components/ui";
import type { AdminReviewHistoryItem } from "~/features/rpn/contract";
import { labelOf, REQUEST_STATUS, requestTone } from "~/features/rpn/labels";
import { formatDateTime } from "~/lib/utils/format";

interface Props {
  items: AdminReviewHistoryItem[];
  /** Each row gets `<testId>-<request id>`. */
  testId: string;
}

/** Newest first, as the API sends them: sent date (links to the request), status, decision and notes. */
const ReviewHistory = component$<Props>(({ items, testId }) => (
  <ol class="flex flex-col divide-y divide-gray-200 dark:divide-gray-700">
    {items.map((item) => (
      <li
        key={item.id}
        class="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
        data-testid={`${testId}-${item.id}`}
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={`/sites/rpn/requests/${item.id}/`}
            class="text-sm font-medium text-sky-700 hover:underline dark:text-sky-300"
          >
            Sent {formatDateTime(item.createdAt)}
          </Link>
          <Badge tone={requestTone(item.status)}>
            {labelOf(REQUEST_STATUS, item.status)}
          </Badge>
        </div>
        {item.reviewedAt && (
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Decided {formatDateTime(item.reviewedAt)}
            {item.reviewer &&
              ` by ${item.reviewer.name || item.reviewer.email}`}
          </p>
        )}
        {item.reviewNotes && (
          <p class="text-sm whitespace-pre-line">{item.reviewNotes}</p>
        )}
      </li>
    ))}
  </ol>
));

export default ReviewHistory;
