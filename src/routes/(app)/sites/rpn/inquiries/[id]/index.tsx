import { component$ } from "@qwik.dev/core";
import { Link, routeLoader$, type DocumentHead } from "@qwik.dev/router";
import Fact from "~/components/modules/rpn/Fact";
import { Alert, Badge, card, heading } from "~/components/ui";
import {
  inquiryStatusTone,
  inquiryStayLabel,
  partySizeLabel,
} from "~/features/rpn/inquiries";
import { loadInquiry } from "~/features/rpn/inquiries.server";
import {
  INQUIRY_STATUS,
  labelOf,
  LISTING_TYPE_SINGULAR,
} from "~/features/rpn/labels";
import { formatDateTime } from "~/lib/utils/format";

/** One guest inquiry, read-only (plan §1.7): guest contact, stay, message, and the listing it is about. */
export const useInquiry = routeLoader$((ev) => loadInquiry(ev));

const label =
  "text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400";
const link =
  "font-medium text-sky-700 hover:underline dark:text-sky-300 break-all";
const sectionCard = card({ class: "flex flex-col gap-4 p-5" });

const dateOrNull = (iso: string | null | undefined) =>
  iso ? formatDateTime(iso) : null;

export default component$(() => {
  const page = useInquiry();
  const { inquiry, error } = page.value;
  const back = (
    <Link
      href="/sites/rpn/inquiries/"
      class="inline-flex items-center gap-1 self-start px-1 text-sm font-medium text-gray-600 hover:text-sky-700 dark:text-gray-300 dark:hover:text-sky-300 pointer-coarse:min-h-11"
    >
      <span class="material-symbols-rounded text-base" aria-hidden="true">
        chevron_left
      </span>
      All inquiries
    </Link>
  );

  if (!inquiry) {
    return (
      <div class="flex flex-col gap-4">
        {back}
        {error && (
          <Alert tone="danger" icon="error" role="alert" testId="inquiry-error">
            {error}
          </Alert>
        )}
      </div>
    );
  }

  return (
    <div class="flex flex-col gap-6" data-testid="inquiry-detail">
      {back}
      <header class="flex flex-col gap-3 px-1 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <p class="text-xs font-semibold tracking-wide text-sky-700 uppercase dark:text-sky-300">
            Inquiry
          </p>
          <h2 class={heading({ level: "page", class: "mt-1 break-words" })}>
            {inquiry.guestName}
          </h2>
          <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Received {formatDateTime(inquiry.createdAt)}
          </p>
        </div>
        <span class="flex flex-wrap gap-1 sm:justify-end">
          <Badge
            tone={inquiryStatusTone(inquiry.status)}
            testId="inquiry-status"
          >
            {labelOf(INQUIRY_STATUS, inquiry.status)}
          </Badge>
          {inquiry.registeredGuest && (
            <Badge tone="info" icon="verified_user">
              Registered guest
            </Badge>
          )}
        </span>
      </header>

      <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
        <section
          class={sectionCard}
          aria-labelledby="inquiry-guest"
          data-testid="inquiry-guest"
        >
          <h3 id="inquiry-guest" class={label}>
            Guest
          </h3>
          <dl class="grid gap-4 sm:grid-cols-2">
            <Fact term="Name" value={inquiry.guestName} />
            <Fact term="Email">
              <a href={`mailto:${inquiry.guestEmail}`} class={link}>
                {inquiry.guestEmail}
              </a>
            </Fact>
            <Fact term="Phone">
              {inquiry.guestPhone ? (
                <a href={`tel:${inquiry.guestPhone}`} class={link}>
                  {inquiry.guestPhone}
                </a>
              ) : (
                <span class="text-gray-400 dark:text-gray-500">—</span>
              )}
            </Fact>
            <Fact
              term="Has a RockyPoint.net account"
              value={inquiry.registeredGuest ? "Yes" : "No"}
              testId="inquiry-registered"
            />
          </dl>
        </section>

        <section
          class={sectionCard}
          aria-labelledby="inquiry-stay"
          data-testid="inquiry-stay"
        >
          <h3 id="inquiry-stay" class={label}>
            Stay and status
          </h3>
          <dl class="grid gap-4 sm:grid-cols-2">
            <Fact
              term="Dates"
              value={inquiryStayLabel(
                inquiry.checkinDate,
                inquiry.checkoutDate,
              )}
              class="sm:col-span-2"
            />
            <Fact term="Party size" value={partySizeLabel(inquiry.partySize)} />
            <Fact
              term="Status"
              value={labelOf(INQUIRY_STATUS, inquiry.status)}
            />
            <Fact term="Responded" value={dateOrNull(inquiry.respondedAt)} />
            <Fact term="Updated" value={dateOrNull(inquiry.updatedAt)} />
          </dl>
        </section>
      </div>

      <section
        class={sectionCard}
        aria-labelledby="inquiry-listing"
        data-testid="inquiry-listing"
      >
        <h3 id="inquiry-listing" class={label}>
          About
        </h3>
        <dl class="grid gap-4 sm:grid-cols-2">
          <Fact term={labelOf(LISTING_TYPE_SINGULAR, inquiry.listing.type)}>
            <Link
              href={`/sites/rpn/listings/${inquiry.listing.id}/`}
              class={link}
              data-testid="inquiry-listing-link"
            >
              {inquiry.listing.name}
            </Link>
          </Fact>
          <Fact term="Company">
            <Link
              href={`/sites/rpn/partners/${inquiry.partner.id}/`}
              class={link}
              data-testid="inquiry-company-link"
            >
              {inquiry.partner.companyName}
            </Link>
          </Fact>
        </dl>
      </section>

      <section
        class={sectionCard}
        aria-labelledby="inquiry-message"
        data-testid="inquiry-message"
      >
        <h3 id="inquiry-message" class={label}>
          Message
        </h3>
        {inquiry.message ? (
          // Plain text from a public form: rendered as text (escaped), never as HTML.
          <p class="text-sm break-words whitespace-pre-wrap">
            {inquiry.message}
          </p>
        ) : (
          <p class="text-sm text-gray-500 dark:text-gray-400">
            The guest didn't write a message.
          </p>
        )}
      </section>

      <p class="px-1 text-sm text-gray-500 dark:text-gray-400">
        Staff can't change an inquiry's status: the partner answers it from
        their inbox.
      </p>
    </div>
  );
});

// The title stays generic: it lands in browser history, and the guest's name is PII.
export const head: DocumentHead = {
  title: "Inquiry - RockyPoint.net - Oceano Admin",
};
