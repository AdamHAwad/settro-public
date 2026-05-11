import { Pool } from "pg";

function normalizeUsForwardNumber(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? { rejectUnauthorized: false }
        : undefined,
  });

  try {
    const result = await pool.query(
      `SELECT id, name, subscription_plan, onboarding_completed, primary_forward_number, updated_at
         FROM restaurants
        WHERE onboarding_completed IS TRUE
          AND COALESCE(subscription_plan, '') IN ('growth', 'scale')
        ORDER BY updated_at DESC`
    );

    const impacted = result.rows.filter((row) => {
      const raw = String(row.primary_forward_number || "").trim();
      return !raw || !normalizeUsForwardNumber(raw);
    });

    const report = impacted.map((row) => ({
      id: row.id,
      name: row.name,
      subscription_plan: row.subscription_plan,
      onboarding_completed: row.onboarding_completed,
      primary_forward_number: row.primary_forward_number || null,
      normalized_forward_number: normalizeUsForwardNumber(row.primary_forward_number),
      updated_at: row.updated_at,
      action: "Update forwarding number in dashboard/admin, then enqueue regenerate.",
    }));

    console.log(
      JSON.stringify(
        {
          generated_at: new Date().toISOString(),
          impacted_count: report.length,
          rows: report,
        },
        null,
        2
      )
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        error: error?.message || "Failed to generate missing forward-number report",
      },
      null,
      2
    )
  );
  process.exit(1);
});

