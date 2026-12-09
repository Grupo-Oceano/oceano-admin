import {
  component$,
  createContextId,
  useContext,
  useContextProvider,
  useStore,
  useTask$,
} from "@qwik.dev/core";
import {
  Form,
  routeAction$,
  routeLoader$,
  zod$,
  type DocumentHead,
} from "@qwik.dev/router";
import {
  Alert,
  Badge,
  Button,
  button,
  CloseButton,
  DataTable,
  Description,
  Dialog,
  dialog,
  Field,
  Input,
  Label,
  type Column,
} from "~/components/ui";
import { isFreePlanName, type AdminPlan } from "~/features/rpn/contract";
import {
  planEditInput,
  planFeatures,
  planLimits,
  planPriceLabel,
  planPriceLock,
  priceInputValue,
} from "~/features/rpn/plans";
import { loadPlans, updatePlan } from "~/features/rpn/plans.server";
import { RPN_SITE } from "~/features/rpn/roles";
import { requireSiteAdmin } from "~/lib/auth/guard.server";
import { useActionToast } from "~/lib/crud/use-action-toast";

/** Admins and owners only (RPN 10): moderators get the 403 view and never see the Plans pill. */
export const onRequest = requireSiteAdmin(RPN_SITE);

/** Every subscription plan row the API returns, inactive ones included (plan §1.8). */
export const usePlans = routeLoader$((ev) => loadPlans(ev));

/** PATCH /admin/plans/:id; `rpnAdminWrite` re-checks the admin role before the API does. */
export const useUpdatePlan = routeAction$(
  (input, ev) => updatePlan(ev, input),
  zod$(planEditInput),
);

/** Which plan the edit dialog shows (by id; the row itself comes from the loader). */
type PlansPage = {
  editId: string | null;
  openKey: number;
  /** The `openKey` whose save failed: a reopened dialog doesn't show an old error. */
  failedKey: number;
};
const PlansPageCtx = createContextId<PlansPage>("rpn.plans-page");

const muted = "text-xs text-gray-500 dark:text-gray-400";

const PlanName = component$<{ row: AdminPlan }>(({ row }) => (
  <span class="flex min-w-0 flex-col">
    <span class="font-medium text-gray-900 dark:text-white">
      {row.displayName}
    </span>
    <span class={muted}>
      {row.name} · {row.billingCycle}
    </span>
  </span>
));

const Price = component$<{ row: AdminPlan }>(({ row }) => (
  <span class="whitespace-nowrap">{planPriceLabel(row)}</span>
));

const Features = component$<{ row: AdminPlan }>(({ row }) => (
  <span class="flex max-w-64 flex-wrap gap-1">
    {planFeatures(row).map((f) => (
      <Badge key={f} tone="muted">
        {f}
      </Badge>
    ))}
  </span>
));

const Limits = component$<{ row: AdminPlan }>(({ row }) => (
  <dl class="grid grid-cols-[auto_auto] gap-x-2 text-xs">
    {planLimits(row).map((l) => (
      <div key={l.label} class="contents">
        <dt class="text-gray-500 dark:text-gray-400">{l.label}</dt>
        <dd class="text-gray-700 dark:text-gray-200">{l.value}</dd>
      </div>
    ))}
  </dl>
));

const Stripe = component$<{ row: AdminPlan }>(({ row }) =>
  row.stripePriceAttached ? (
    <Badge tone="info">Attached</Badge>
  ) : (
    <span class="text-sm text-gray-500 dark:text-gray-400">Not attached</span>
  ),
);

const Active = component$<{ row: AdminPlan }>(({ row }) => (
  <Badge tone={row.isActive ? "success" : "muted"}>
    {row.isActive ? "Active" : "Inactive"}
  </Badge>
));

const EditCell = component$<{ row: AdminPlan }>(({ row }) => {
  const page = useContext(PlansPageCtx);
  const id = row.id;
  return (
    <Button
      size="sm"
      intent="secondary"
      icon="edit"
      onClick$={() => {
        page.openKey++;
        page.editId = id;
      }}
      testId={`plan-edit-${id}`}
    >
      Edit
    </Button>
  );
});

const columns: Column<AdminPlan>[] = [
  { key: "displayName", header: "Plan", cell: PlanName },
  { key: "priceUsdCents", header: "Price", cell: Price },
  {
    key: "appearanceWeight",
    header: "Features",
    cell: Features,
    hideBelow: "lg",
  },
  { key: "maxListings", header: "Limits", cell: Limits, hideBelow: "lg" },
  {
    key: "stripePriceAttached",
    header: "Stripe",
    cell: Stripe,
    hideBelow: "sm",
  },
  { key: "isActive", header: "Active", cell: Active },
  {
    key: "subscriptionCount",
    header: "Subscriptions",
    hideBelow: "md",
    align: "end",
  },
  { key: "id", header: "", cell: EditCell, align: "end" },
];

const FLAGS = [
  [
    "landingPageSlot",
    "Landing page slot",
    "Eligible for the landing page's featured slots.",
  ],
  ["mapPriority", "Map priority", "Given priority on the map."],
  ["listingBadge", "Listing badge", "The plan's badge on listing cards."],
  [
    "analyticsEnabled",
    "Analytics",
    "Partners on this plan get listing analytics.",
  ],
] as const;

const checkboxRow =
  "flex items-start gap-3 rounded-lg p-2 hover:bg-surface-2 pointer-coarse:min-h-11";
const checkboxControl =
  "mt-1 size-5 shrink-0 accent-sky-600 disabled:cursor-not-allowed dark:accent-sky-400";

/** The edit form, keyed on the plan id and an open counter so reopening drops stale values. */
const EditPlanDialog = component$<{ plan: AdminPlan | null }>(({ plan }) => {
  const page = useContext(PlansPageCtx);
  const update = useUpdatePlan();
  // Each `useXxx()` call is its own action store: toast the one the form submits.
  useActionToast(update);
  useTask$(({ track }) => {
    const value = track(() => update.value);
    if (!value) return;
    if (value.failed) page.failedKey = page.openKey;
    else page.editId = null;
  });
  // The action store outlives a cancel and reopen: only show its last failure (field errors and message)
  // in the dialog session that submitted it, never on the next plan opened.
  const current = page.failedKey === page.openKey;
  const errors = current ? update.value?.fieldErrors : undefined;
  // A failed save stays visible in the dialog (e.g. stale_plan: reload and try again), besides the toast.
  const failure =
    update.value?.failed && current
      ? (update.value as { message?: string }).message
      : undefined;
  const price = plan ? planPriceLock(plan) : null;
  const free = plan ? isFreePlanName(plan.name) : false;
  return (
    <Dialog
      open={!!plan}
      closable
      title={plan ? `Edit ${plan.displayName}` : "Edit plan"}
      size="md"
      onClose$={() => (page.editId = null)}
      testId="plan-edit"
    >
      {plan && price && (
        <Form
          action={update}
          class="flex flex-col gap-4"
          key={`${plan.id}:${page.openKey}`}
        >
          <input type="hidden" name="id" value={plan.id} />
          <input type="hidden" name="name" value={plan.name} />
          <input type="hidden" name="updatedAt" value={plan.updatedAt ?? ""} />
          <input
            type="hidden"
            name="displayNameEsOriginal"
            value={plan.displayNameEs ?? ""}
          />
          <p class="text-sm text-gray-500 dark:text-gray-400">
            {plan.name} · {plan.billingCycle}. Plan identity, Stripe price and
            limits can't be changed here.
          </p>
          <Field invalid={!!errors?.displayName}>
            <Label required>Display name</Label>
            <Input
              name="displayName"
              value={plan.displayName}
              required
              maxLength={60}
              autocomplete="off"
              testId="plan-display-name"
            />
            {errors?.displayName && (
              <Description>{errors.displayName}</Description>
            )}
          </Field>
          <Field invalid={!!errors?.displayNameEs}>
            <Label>Spanish display name</Label>
            <Input
              name="displayNameEs"
              value={plan.displayNameEs ?? ""}
              maxLength={60}
              autocomplete="off"
              lang="es"
              testId="plan-display-name-es"
            />
            <Description>
              {errors?.displayNameEs ??
                "Used by the partner billing pages (coming). The public pricing page shows the English name today. Leave blank to remove it."}
            </Description>
          </Field>
          <Field invalid={!!errors?.priceUsd} disabled={price.locked}>
            <Label required={!price.locked}>Price (USD)</Label>
            <Input
              name="priceUsd"
              icon="attach_money"
              value={priceInputValue(plan.priceUsdCents)}
              inputMode="decimal"
              pattern="\d{1,7}(\.\d{1,2})?"
              required={!price.locked}
              autocomplete="off"
              testId="plan-price"
            />
            <Description>{errors?.priceUsd ?? price.hint}</Description>
          </Field>
          <Field invalid={!!errors?.appearanceWeight}>
            <Label required>Appearance weight</Label>
            <Input
              name="appearanceWeight"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={1}
              value={String(plan.appearanceWeight)}
              required
              testId="plan-weight"
            />
            <Description>
              {errors?.appearanceWeight ??
                "0 to 100. How often listings on this plan come up in results (a weighted random pick, not a fixed rank)."}
            </Description>
          </Field>
          <fieldset class="flex flex-col gap-1">
            <legend class="mb-1 font-medium text-gray-600 lg:text-lg dark:text-gray-200">
              Features
            </legend>
            {FLAGS.map(([name, label, hint]) => (
              <label key={name} class={checkboxRow}>
                <input
                  type="checkbox"
                  name={name}
                  checked={plan[name]}
                  class={checkboxControl}
                  data-testid={`plan-${name}`}
                />
                <span class="flex flex-col">
                  <span class="text-gray-900 dark:text-white">{label}</span>
                  <span class="text-sm text-gray-500 dark:text-gray-400">
                    {hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <label class={checkboxRow}>
            <input
              type="checkbox"
              name="isActive"
              checked={plan.isActive}
              disabled={free}
              class={checkboxControl}
              data-testid="plan-isActive"
            />
            <span class="flex flex-col">
              <span class="text-gray-900 dark:text-white">Active</span>
              <span class="text-sm text-gray-500 dark:text-gray-400">
                {free
                  ? "Trial and Basic always stay active: every new listing is put on one of them."
                  : "Inactive plans aren't listed on the public pricing page."}
              </span>
            </span>
          </label>
          {failure && (
            <Alert tone="danger" icon="error" role="alert" testId="plan-error">
              {failure}
            </Alert>
          )}
          <footer class={dialog().footer()}>
            <CloseButton class={button({ intent: "secondary" })}>
              Cancel
            </CloseButton>
            <Button
              type="submit"
              icon="save"
              loading={update.isRunning}
              testId="plan-save"
            >
              Save
            </Button>
          </footer>
        </Form>
      )}
    </Dialog>
  );
});

export default component$(() => {
  const plans = usePlans();
  const page = useStore<PlansPage>({
    editId: null,
    openKey: 0,
    failedKey: -1,
  });
  useContextProvider(PlansPageCtx, page);
  const { items, error } = plans.value;
  const editing = items.find((p) => p.id === page.editId) ?? null;
  return (
    <div class="flex flex-col gap-3">
      <p class="px-1 text-sm text-gray-500 dark:text-gray-400">
        Subscription plans partners can pick on RockyPoint.net. Admins can
        rename them, set prices that Stripe doesn't manage yet, and change what
        each plan includes. Plans are never created or deleted here.
      </p>
      <DataTable
        columns={columns}
        rows={items}
        error={error}
        rowKey="id"
        emptyText="No subscription plans."
        testId="plans"
      />
      <EditPlanDialog plan={editing} />
    </div>
  );
});

export const head: DocumentHead = {
  title: "Plans - RockyPoint.net - Oceano Admin",
};
