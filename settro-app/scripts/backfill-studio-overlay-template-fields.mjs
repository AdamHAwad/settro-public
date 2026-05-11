#!/usr/bin/env node

import { Pool } from "pg";

const FIXED_TEMPLATE_ID = "logo_item_name_promo_cta";
const BANNER_COLOR_PRESETS = [
  "lime_fresh",
  "tomato_red",
  "citrus_orange",
  "teal_ocean",
  "royal_blue",
  "charcoal_slate",
  "espresso_brown",
  "cream_sand",
];

function usage() {
  console.log(`Usage: node scripts/backfill-studio-overlay-template-fields.mjs [--dry-run]

Backfills Studio overlay template fields for legacy projects:
- Ensures valid overlay_template_id
- Seeds overlay_template_config when empty/null
`);
}

function parseArgs(argv) {
  const options = { dryRun: false };

  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function resolveSsl(connectionString) {
  return connectionString.includes("sslmode=require") ||
    connectionString.includes("supabase.co")
    ? { rejectUnauthorized: false }
    : undefined;
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DATABASE_URL");
  }

  const pool = new Pool({
    connectionString,
    ssl: resolveSsl(connectionString),
  });

  try {
    const { rows: previewRows } = await pool.query(
      `
        SELECT count(*)::int AS total
        FROM social_video_projects
        WHERE overlay_template_id IS NULL
          OR overlay_template_id <> $1
          OR overlay_template_config IS NULL
          OR overlay_template_config = '{}'::jsonb
          OR NOT (overlay_template_config ? 'headline_text')
          OR NOT (overlay_template_config ? 'supporting_text')
          OR NOT (overlay_template_config ? 'banner_color_preset')
          OR NOT (overlay_template_config ? 'logo_scale')
          OR NOT (overlay_template_config ? 'text_scale')
          OR overlay_template_config ? 'item_name'
          OR overlay_template_config ? 'promo_badge_text'
          OR overlay_template_config ? 'cta_text'
          OR overlay_template_config ? 'font_preset'
          OR overlay_template_config ? 'logo_placement'
      `,
      [FIXED_TEMPLATE_ID]
    );

    const candidates = Number(previewRows?.[0]?.total || 0);
    console.log(`[studio-backfill] candidate rows: ${candidates}`);

    if (candidates === 0) {
      console.log("[studio-backfill] nothing to backfill");
      return;
    }

    if (dryRun) {
      console.log("[studio-backfill] dry run enabled, no writes performed");
      return;
    }

    await pool.query("BEGIN");

    const { rowCount: templateIdUpdated } = await pool.query(
      `
        UPDATE social_video_projects
        SET overlay_template_id = $1
        WHERE overlay_template_id IS NULL
          OR overlay_template_id <> $1
      `,
      [FIXED_TEMPLATE_ID]
    );

    const { rowCount: configUpdated } = await pool.query(
      `
        WITH normalized AS (
          SELECT
            id,
            COALESCE(
              NULLIF(
                left(
                  btrim(
                    coalesce(
                      overlay_template_config ->> 'headline_text',
                      overlay_template_config ->> 'item_name',
                      overlay_template_config ->> 'cta_text',
                      overlay_text,
                      caption,
                      ''
                    )
                  ),
                  48
                ),
                ''
              ),
              'DM us to order'
            ) AS headline_text,
            NULLIF(
              left(
                btrim(coalesce(overlay_template_config ->> 'supporting_text', '')),
                42
              ),
              ''
            ) AS explicit_supporting_text,
            NULLIF(
              left(
                btrim(coalesce(overlay_template_config ->> 'cta_text', '')),
                42
              ),
              ''
            ) AS legacy_cta_text,
            CASE
              WHEN overlay_template_config ->> 'banner_color_preset' IN (${BANNER_COLOR_PRESETS.map((_, idx) => `$${idx + 1}`).join(", ")})
                THEN overlay_template_config ->> 'banner_color_preset'
              ELSE 'lime_fresh'
            END AS banner_color_preset,
            CASE
              WHEN (overlay_template_config ->> 'logo_scale') ~ '^-?[0-9]+(\\.[0-9]+)?$'
                THEN LEAST(
                  3.0,
                  GREATEST(0.7, ROUND((overlay_template_config ->> 'logo_scale')::numeric, 2))
                )
              ELSE 1.6
            END AS logo_scale,
            CASE
              WHEN (overlay_template_config ->> 'text_scale') ~ '^-?[0-9]+(\\.[0-9]+)?$'
                THEN LEAST(
                  0.64,
                  GREATEST(0.18, ROUND((overlay_template_config ->> 'text_scale')::numeric, 2))
                )
              ELSE 0.35
            END AS text_scale
          FROM social_video_projects
        )
        UPDATE social_video_projects
        SET
          overlay_template_config = jsonb_build_object(
            'headline_text', normalized.headline_text,
            'supporting_text',
              CASE
                WHEN normalized.explicit_supporting_text IS NOT NULL
                  THEN normalized.explicit_supporting_text
                WHEN normalized.legacy_cta_text IS NOT NULL
                  AND lower(normalized.legacy_cta_text) <> lower(normalized.headline_text)
                  THEN normalized.legacy_cta_text
                ELSE ''
              END,
            'banner_color_preset', normalized.banner_color_preset,
            'logo_scale', normalized.logo_scale,
            'text_scale', normalized.text_scale
          ),
          overlay_text = COALESCE(NULLIF(left(btrim(coalesce(overlay_text, '')), 100), ''), normalized.headline_text)
        FROM normalized
        WHERE social_video_projects.id = normalized.id
          AND (
            social_video_projects.overlay_template_config IS NULL
            OR social_video_projects.overlay_template_config = '{}'::jsonb
            OR NOT (social_video_projects.overlay_template_config ? 'headline_text')
            OR NOT (social_video_projects.overlay_template_config ? 'supporting_text')
            OR NOT (social_video_projects.overlay_template_config ? 'banner_color_preset')
            OR NOT (social_video_projects.overlay_template_config ? 'logo_scale')
            OR NOT (social_video_projects.overlay_template_config ? 'text_scale')
            OR social_video_projects.overlay_template_config ? 'item_name'
            OR social_video_projects.overlay_template_config ? 'promo_badge_text'
            OR social_video_projects.overlay_template_config ? 'cta_text'
            OR social_video_projects.overlay_template_config ? 'font_preset'
            OR social_video_projects.overlay_template_config ? 'logo_placement'
          )
      `,
      BANNER_COLOR_PRESETS
    );

    await pool.query("COMMIT");

    console.log(
      `[studio-backfill] updated overlay_template_id rows: ${templateIdUpdated || 0}`
    );
    console.log(
      `[studio-backfill] updated overlay_template_config rows: ${configUpdated || 0}`
    );
  } catch (error) {
    await pool.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("[studio-backfill] failed:", error?.message || error);
  process.exit(1);
});
