#!/usr/bin/env node

import { Pool } from "pg";

function parseArgs(argv) {
  let dryRun = false;
  let since = null;

  for (const arg of argv) {
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg.startsWith("--since=")) {
      since = arg.slice("--since=".length);
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) {
    throw new Error("--since must be in YYYY-MM-DD format");
  }

  return { dryRun, since };
}

function printUsage() {
  console.log(`Usage: node scripts/backfill-billing-invoice-events.mjs [--dry-run] [--since=YYYY-MM-DD]

Options:
  --dry-run            Preview actions without writing rows.
  --since=YYYY-MM-DD  Backfill only invoices created on/after this date.
`);
}

function getStripeHeaders() {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY in environment");
  }

  return {
    Authorization: `Bearer ${stripeSecretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
}

async function listInvoicesForCustomer(customerId, sinceUnix) {
  const headers = getStripeHeaders();
  const invoices = [];
  let startingAfter = null;

  while (true) {
    const params = new URLSearchParams();
    params.set("customer", customerId);
    params.set("limit", "100");

    if (startingAfter) {
      params.set("starting_after", startingAfter);
    }

    if (sinceUnix !== null) {
      params.set("created[gte]", String(sinceUnix));
    }

    const response = await fetch(`https://api.stripe.com/v1/invoices?${params.toString()}`, {
      method: "GET",
      headers,
    });

    const payload = await response.json();
    if (!response.ok) {
      const message = payload?.error?.message || `Stripe request failed: HTTP ${response.status}`;
      throw new Error(message);
    }

    const data = Array.isArray(payload.data) ? payload.data : [];
    invoices.push(...data);

    if (!payload.has_more || data.length === 0) {
      break;
    }

    startingAfter = data[data.length - 1].id;
  }

  return invoices;
}

function asString(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function invoiceSubscriptionId(invoice) {
  const direct = asString(invoice.subscription);
  if (direct) {
    return direct;
  }
  return asString(invoice?.parent?.subscription_details?.subscription);
}

function buildBackfillRow(invoice, restaurantId, stripeCustomerId) {
  const amountPaid = Number(invoice.amount_paid || 0);
  const amountDue = Number(invoice.amount_due || 0);
  const amountRemaining = Number(invoice.amount_remaining || 0);
  const paid = invoice.paid === true || amountPaid > 0;
  const failed = !paid && Number(invoice.attempt_count || 0) > 0 && invoice.status !== "draft";

  if (!paid && !failed) {
    return null;
  }

  const eventType = paid ? "invoice.payment_succeeded" : "invoice.payment_failed";
  const occurredAtUnix = paid
    ? Number(invoice?.status_transitions?.paid_at || invoice.created)
    : Number(invoice?.status_transitions?.finalized_at || invoice.created);

  const occurredAt = Number.isFinite(occurredAtUnix)
    ? new Date(occurredAtUnix * 1000).toISOString()
    : new Date().toISOString();

  return {
    stripe_event_id: `backfill_invoice_${invoice.id}`,
    stripe_invoice_id: invoice.id,
    stripe_subscription_id: invoiceSubscriptionId(invoice),
    stripe_customer_id: asString(invoice.customer) || stripeCustomerId,
    restaurant_id: restaurantId,
    event_type: eventType,
    invoice_status: asString(invoice.status),
    billing_reason: asString(invoice.billing_reason),
    amount_paid_cents: Number.isFinite(amountPaid) ? amountPaid : 0,
    amount_due_cents: Number.isFinite(amountDue) ? amountDue : 0,
    amount_remaining_cents: Number.isFinite(amountRemaining) ? amountRemaining : 0,
    currency: asString(invoice.currency) || "usd",
    occurred_at: occurredAt,
    payload: {
      safe: {
        source: "stripe_backfill",
        invoice_id: invoice.id,
        customer_id: asString(invoice.customer) || stripeCustomerId,
        subscription_id: invoiceSubscriptionId(invoice),
        status: asString(invoice.status),
        paid,
        amount_paid: amountPaid,
        amount_due: amountDue,
        amount_remaining: amountRemaining,
        created: invoice.created,
      },
      raw: invoice,
    },
  };
}

async function insertBackfillRow(pool, row) {
  const query = `
    INSERT INTO billing_invoice_events (
      stripe_event_id,
      stripe_invoice_id,
      stripe_subscription_id,
      stripe_customer_id,
      restaurant_id,
      event_type,
      invoice_status,
      billing_reason,
      amount_paid_cents,
      amount_due_cents,
      amount_remaining_cents,
      currency,
      occurred_at,
      payload
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb
    )
    ON CONFLICT (stripe_event_id) DO NOTHING
  `;

  const values = [
    row.stripe_event_id,
    row.stripe_invoice_id,
    row.stripe_subscription_id,
    row.stripe_customer_id,
    row.restaurant_id,
    row.event_type,
    row.invoice_status,
    row.billing_reason,
    row.amount_paid_cents,
    row.amount_due_cents,
    row.amount_remaining_cents,
    row.currency,
    row.occurred_at,
    JSON.stringify(row.payload),
  ];

  const result = await pool.query(query, values);
  return result.rowCount || 0;
}

async function main() {
  const { dryRun, since } = parseArgs(process.argv.slice(2));

  if (!process.env.DATABASE_URL) {
    throw new Error("Missing DATABASE_URL in environment");
  }

  const sinceUnix = since
    ? Math.floor(new Date(`${since}T00:00:00Z`).getTime() / 1000)
    : null;

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl:
      process.env.DATABASE_URL.includes("sslmode=require") ||
      process.env.DATABASE_URL.includes("supabase.co")
        ? { rejectUnauthorized: false }
        : undefined,
  });

  try {
    const { rows: restaurants } = await pool.query(
      `
      SELECT id::text AS id, stripe_customer_id
      FROM restaurants
      WHERE stripe_customer_id IS NOT NULL
        AND stripe_customer_id <> ''
      ORDER BY created_at ASC
      `
    );

    let customersProcessed = 0;
    let invoicesScanned = 0;
    let rowsPrepared = 0;
    let rowsInserted = 0;
    let rowsDeduped = 0;

    for (const restaurant of restaurants) {
      customersProcessed += 1;
      const customerId = restaurant.stripe_customer_id;

      const invoices = await listInvoicesForCustomer(customerId, sinceUnix);
      invoicesScanned += invoices.length;

      for (const invoice of invoices) {
        const row = buildBackfillRow(invoice, restaurant.id, customerId);
        if (!row) {
          continue;
        }

        rowsPrepared += 1;

        if (dryRun) {
          continue;
        }

        const inserted = await insertBackfillRow(pool, row);
        if (inserted > 0) {
          rowsInserted += inserted;
        } else {
          rowsDeduped += 1;
        }
      }
    }

    console.log("Backfill complete");
    console.log(`customers_processed=${customersProcessed}`);
    console.log(`invoices_scanned=${invoicesScanned}`);
    console.log(`rows_prepared=${rowsPrepared}`);
    if (dryRun) {
      console.log("mode=dry_run");
    } else {
      console.log(`rows_inserted=${rowsInserted}`);
      console.log(`rows_deduped=${rowsDeduped}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Backfill failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
