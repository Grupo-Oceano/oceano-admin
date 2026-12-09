// why: unique visualization: the RPN detail pages' label/value pairs, with a muted dash for empty values.
import { component$, Slot } from "@qwik.dev/core";

interface Props {
  term: string;
  /** Printed as is; empty (null, undefined, "") shows a dash. Ignored when children are passed. */
  value?: string | number | null;
  class?: string;
  testId?: string;
}

/**
 * One `<dt>`/`<dd>` pair inside a `<dl>`. Pass `value`, or children for a link or a badge.
 * ```tsx
 * <dl class="grid gap-4 sm:grid-cols-2"><Fact term="RFC" value={partner.taxId} /></dl>
 * ```
 */
const Fact = component$<Props>(({ term, value, class: cls, testId }) => (
  <div class={["min-w-0", cls]}>
    <dt class="text-sm text-gray-500 dark:text-gray-400">{term}</dt>
    <dd
      class="font-medium break-words text-gray-900 dark:text-white"
      data-testid={testId}
    >
      {value === undefined ? (
        <Slot />
      ) : value === null || value === "" ? (
        <span class="text-gray-400 dark:text-gray-500">—</span>
      ) : (
        value
      )}
    </dd>
  </div>
));

export default Fact;
