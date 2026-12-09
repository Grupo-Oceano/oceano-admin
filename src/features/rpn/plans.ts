import { z } from "@qwik.dev/router";
import {
  isFreePlanName,
  isUuid,
  type AdminPlan,
  type AdminPlanUpdateBody,
} from "./contract";
import { formatPriceFrom } from "./snapshot";

/**
 * Pure parts of the subscription plans editor (plan §1.8, §2.9; admin role only), kept out of the route so
 * they are unit-tested. Plans are never created or deleted here; identity, Stripe linkage and the caps
 * (`trialDays`, `maxListings`, `maxSlotsPerCategory`) are read-only in phase A.
 */

/** 1,000,000.00 USD (the API's `MAX_PLAN_PRICE_CENTS`). */
export const MAX_PLAN_PRICE_USD = 1_000_000;

const DOLLARS = /^\d{1,7}(\.\d{1,2})?$/;

/** A checkbox posts "on" when checked and nothing when not. */
const checkbox = z
  .enum(["on", "true"])
  .optional()
  .transform((v) => v !== undefined);

/**
 * The edit form, as posted. Every value arrives as a string; dollars become integer cents here, server side.
 * Unknown keys (e.g. `maxSlotsPerCategory`) are stripped, so they never reach the API.
 */
export const planEditInput = z.object({
  id: z.string().refine(isUuid, "Unknown plan."),
  /** The plan's `name` (`trial`, `pro`, …): only decides which locked fields to leave out. */
  name: z.string().trim().max(60),
  /** The `updatedAt` the form was opened with ("" when never updated): optimistic concurrency. */
  updatedAt: z
    .string()
    .trim()
    .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Reload the page.")
    .transform((v) => (v === "" ? null : v)),
  displayName: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(60, "Names can be at most 60 characters."),
  /** Blank removes the human Spanish name. */
  displayNameEs: z
    .string()
    .trim()
    .max(60, "Names can be at most 60 characters.")
    .optional()
    .transform((v) => v ?? ""),
  /**
   * The Spanish name the form was opened with ("" when none). The API treats a present `displayNameEs` as a
   * human edit (it turns a machine translation into a human one, and un-stales a stale human one), and only
   * marks the Spanish name stale on an English rename when `displayNameEs` is left out. So it is sent only
   * when the admin changed it. Absent (an older form) means "unknown": the value is sent as before.
   */
  displayNameEsOriginal: z.string().trim().max(200).optional(),
  /**
   * Decimal dollars. Absent (a disabled field: free plans, Stripe-linked plans) or blank means "unchanged".
   */
  priceUsd: z
    .string()
    .trim()
    .optional()
    .superRefine((v, ctx) => {
      if (!v) return;
      if (!DOLLARS.test(v) || Number(v) > MAX_PLAN_PRICE_USD)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Enter an amount in dollars between 0 and 1,000,000, at most 2 decimals (e.g. 49 or 49.99).",
        });
    })
    .transform((v) => (v ? Math.round(Number(v) * 100) : undefined)),
  appearanceWeight: z.coerce
    .number({ invalid_type_error: "Enter a whole number from 0 to 100." })
    .int("Enter a whole number from 0 to 100.")
    .min(0, "Enter a whole number from 0 to 100.")
    .max(100, "Enter a whole number from 0 to 100."),
  landingPageSlot: checkbox,
  mapPriority: checkbox,
  listingBadge: checkbox,
  analyticsEnabled: checkbox,
  isActive: checkbox,
});
export type PlanEditInput = z.infer<typeof planEditInput>;

/**
 * The PATCH body for a validated form. Every editable field is sent (the API ignores unchanged values),
 * except:
 * - the ones a free plan (`trial`, `basic`) locks: its price and its active flag are disabled in the form,
 *   so they aren't posted and must not read as "0" or "inactive";
 * - the Spanish name when it is unchanged, so the API keeps its translation provenance (machine vs human,
 *   stale) instead of reading it as a human edit.
 */
export function planUpdateBody(input: PlanEditInput): AdminPlanUpdateBody {
  const free = isFreePlanName(input.name);
  const esChanged = input.displayNameEs !== input.displayNameEsOriginal;
  return {
    expectedUpdatedAt: input.updatedAt,
    displayName: input.displayName,
    ...(esChanged ? { displayNameEs: input.displayNameEs } : {}),
    ...(!free && input.priceUsd !== undefined
      ? { priceUsdCents: input.priceUsd }
      : {}),
    appearanceWeight: input.appearanceWeight,
    landingPageSlot: input.landingPageSlot,
    mapPriority: input.mapPriority,
    listingBadge: input.listingBadge,
    analyticsEnabled: input.analyticsEnabled,
    ...(free ? {} : { isActive: input.isActive }),
  };
}

/** The toast after a save (§2.9: `plans` + module tags revalidate now; area/listing pages on the hourly net). */
export const planSavedMessage = (plan: Pick<AdminPlan, "displayName">) =>
  `${plan.displayName} updated. Listing results and pricing refresh within a few minutes; area and listing pages within the hour.`;

const CYCLE: Record<AdminPlan["billingCycle"], string> = {
  monthly: "month",
  yearly: "year",
};

/** "Free", or "$49.00 / month". */
export const planPriceLabel = (
  plan: Pick<AdminPlan, "priceUsdCents" | "billingCycle">,
): string =>
  plan.priceUsdCents === 0
    ? "Free"
    : `${formatPriceFrom(plan.priceUsdCents, "USD")} / ${CYCLE[plan.billingCycle] ?? plan.billingCycle}`;

/** The price input's starting value: "49.00", "0.00". */
export const priceInputValue = (cents: number): string =>
  (cents / 100).toFixed(2);

/** Whether the price can be edited, and why not. */
export function planPriceLock(
  plan: Pick<AdminPlan, "name" | "stripePriceAttached">,
): { locked: boolean; hint: string } {
  if (isFreePlanName(plan.name)) return { locked: true, hint: "Always free." };
  if (plan.stripePriceAttached)
    return { locked: true, hint: "Price is set in Stripe for this plan." };
  return {
    locked: false,
    hint: "Must match the Stripe price you create for this plan.",
  };
}

/** The presentation flags as short labels, in table order. */
export function planFeatures(
  plan: Pick<
    AdminPlan,
    | "appearanceWeight"
    | "landingPageSlot"
    | "mapPriority"
    | "listingBadge"
    | "analyticsEnabled"
  >,
): string[] {
  return [
    `Weight ${plan.appearanceWeight}`,
    plan.landingPageSlot && "Landing slot",
    plan.mapPriority && "Map priority",
    plan.listingBadge && "Badge",
    plan.analyticsEnabled && "Analytics",
  ].filter((f): f is string => !!f);
}

/** The read-only caps, as "label: value" pairs. */
export function planLimits(
  plan: Pick<AdminPlan, "maxListings" | "trialDays" | "maxSlotsPerCategory">,
): { label: string; value: string }[] {
  return [
    {
      label: "Max listings per partner",
      value: plan.maxListings === null ? "No limit" : String(plan.maxListings),
    },
    {
      label: "Trial",
      value: plan.trialDays > 0 ? `${plan.trialDays} days` : "None",
    },
    {
      label: "Elite slots per category",
      value:
        plan.maxSlotsPerCategory === null
          ? "No limit"
          : String(plan.maxSlotsPerCategory),
    },
  ];
}
