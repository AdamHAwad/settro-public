import { SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";

type InvoiceMetricsEventType = "invoice.payment_succeeded" | "invoice.payment_failed";

const SUPPORTED_EVENT_TYPES = new Set<InvoiceMetricsEventType>([
  "invoice.payment_succeeded",
  "invoice.payment_failed",
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readStripeRefId(value: unknown): string | null {
  if (typeof value === "string") {
    return value;
  }
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    return asString(id);
  }
  return null;
}

function extractSubscriptionId(invoice: Stripe.Invoice): string | null {
  const subscriptionFromInvoice = readStripeRefId(
    (invoice as unknown as { subscription?: unknown }).subscription
  );

  if (subscriptionFromInvoice) {
    return subscriptionFromInvoice;
  }

  return asString(invoice.parent?.subscription_details?.subscription);
}

function getInvoiceOccurredAt(event: Stripe.Event, invoice: Stripe.Invoice): string {
  const fallback = new Date(event.created * 1000).toISOString();

  if (event.type === "invoice.payment_succeeded") {
    const paidAt = invoice.status_transitions?.paid_at;
    if (typeof paidAt === "number" && paidAt > 0) {
      return new Date(paidAt * 1000).toISOString();
    }
  }

  return fallback;
}

function buildInvoicePayload(event: Stripe.Event, invoice: Stripe.Invoice) {
  return {
    safe: {
      event_id: event.id,
      event_type: event.type,
      invoice_id: invoice.id,
      subscription_id: extractSubscriptionId(invoice),
      customer_id: readStripeRefId(invoice.customer),
      status: invoice.status,
      billing_reason: invoice.billing_reason,
      amount_paid: invoice.amount_paid,
      amount_due: invoice.amount_due,
      amount_remaining: invoice.amount_remaining,
      currency: invoice.currency || "usd",
      created: invoice.created,
      status_transitions: {
        finalized_at: invoice.status_transitions?.finalized_at ?? null,
        paid_at: invoice.status_transitions?.paid_at ?? null,
      },
    },
    raw: invoice,
  };
}

async function restaurantIdFromSubscriptionMetadata(
  subscriptionId: string | null
): Promise<string | null> {
  if (!subscriptionId) {
    return null;
  }

  try {
    const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
    if (!("metadata" in subscription)) {
      return null;
    }

    const candidate = asString(subscription.metadata?.restaurant_id);
    if (!candidate || !UUID_RE.test(candidate)) {
      return null;
    }

    return candidate;
  } catch {
    return null;
  }
}

async function restaurantIdFromStripeLookup(
  supabase: SupabaseClient,
  customerId: string | null,
  subscriptionId: string | null
): Promise<string | null> {
  if (customerId) {
    const { data: customerRow } = await supabase
      .from("restaurants")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle<{ id: string }>();

    if (customerRow?.id) {
      return customerRow.id;
    }
  }

  if (subscriptionId) {
    const { data: subscriptionRow } = await supabase
      .from("restaurants")
      .select("id")
      .eq("stripe_subscription_id", subscriptionId)
      .maybeSingle<{ id: string }>();

    if (subscriptionRow?.id) {
      return subscriptionRow.id;
    }
  }

  return null;
}

export interface PersistInvoiceMetricsResult {
  inserted: boolean;
  deduped: boolean;
  skipped: boolean;
}

export async function persistInvoiceMetricsEvent(
  supabase: SupabaseClient,
  event: Stripe.Event
): Promise<PersistInvoiceMetricsResult> {
  if (!SUPPORTED_EVENT_TYPES.has(event.type as InvoiceMetricsEventType)) {
    return { inserted: false, deduped: false, skipped: true };
  }

  const invoice = event.data.object as Stripe.Invoice;
  const subscriptionId = extractSubscriptionId(invoice);
  const customerId = readStripeRefId(invoice.customer);
  const restaurantIdFromMetadata = await restaurantIdFromSubscriptionMetadata(
    subscriptionId
  );
  const restaurantId =
    restaurantIdFromMetadata ||
    (await restaurantIdFromStripeLookup(supabase, customerId, subscriptionId));

  const payload = buildInvoicePayload(event, invoice);

  const { error } = await supabase.from("billing_invoice_events").insert({
    stripe_event_id: event.id,
    stripe_invoice_id: invoice.id,
    stripe_subscription_id: subscriptionId,
    stripe_customer_id: customerId,
    restaurant_id: restaurantId,
    event_type: event.type,
    invoice_status: invoice.status,
    billing_reason: invoice.billing_reason,
    amount_paid_cents: invoice.amount_paid || 0,
    amount_due_cents: invoice.amount_due || 0,
    amount_remaining_cents: invoice.amount_remaining || 0,
    currency: invoice.currency || "usd",
    occurred_at: getInvoiceOccurredAt(event, invoice),
    payload,
  });

  if (error) {
    if (error.code === "23505") {
      return { inserted: false, deduped: true, skipped: false };
    }

    throw new Error(`Failed to persist billing invoice event: ${error.message}`);
  }

  return { inserted: true, deduped: false, skipped: false };
}
