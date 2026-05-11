import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("settings ordering UI supports POS reconnect and provider switching", async () => {
  const source = await fs.readFile(
    "web/src/app/(dashboard)/settings/SettingsClient.tsx",
    "utf8"
  );

  assert.ok(source.includes('fetch("/api/pos/switch/start"'));
  assert.ok(source.includes('fetch("/api/pos/switch/status"'));
  assert.ok(source.includes('fetch("/api/pos/switch/cancel"'));
  assert.ok(source.includes('flow=reconnect'));
  assert.ok(source.includes("Cancel switch"));
  assert.ok(source.includes("POS switch in progress"));
  assert.ok(source.includes('redirectToOrderingState("switch_completed"'));
  assert.ok(source.includes('redirectToOrderingState("switch_cancelled"'));
  assert.ok(source.includes("Failed to load existing POS switch"));
});

test("square callback and Clover callback wiring preserve distinct onboarding, reconnect, and switch flows", async () => {
  const [squareSource, cloverCallbackSource, cloverHelperSource] = await Promise.all([
    fs.readFile("web/src/app/api/square/callback/route.ts", "utf8"),
    fs.readFile("web/src/app/api/clover/callback/route.ts", "utf8"),
    fs.readFile("web/src/lib/clover-oauth.ts", "utf8"),
  ]);

  assert.ok(squareSource.includes("parsePosConnectState"));
  assert.ok(cloverCallbackSource.includes("parsePosConnectState"));
  assert.ok(squareSource.includes('status: "syncing_target_menu"'));
  assert.ok(cloverHelperSource.includes('status: "syncing_target_menu"'));
  assert.ok(squareSource.includes('requireActiveProvider: false'));
  assert.ok(cloverHelperSource.includes('requireActiveProvider: false'));
  assert.ok(squareSource.includes('targetUrl.searchParams.set("ordering", "pos_reconnected")'));
  assert.ok(
    cloverCallbackSource.includes(
      'targetUrl.searchParams.set("ordering", "pos_reconnected")'
    )
  );
  assert.ok(squareSource.includes("extractOnboardingStepFromReturnTo"));
  assert.ok(cloverHelperSource.includes("extractOnboardingStepFromReturnTo"));
  assert.ok(squareSource.includes('"/onboarding?step=5"'));
  assert.ok(cloverCallbackSource.includes('"/onboarding?step=5"'));
});

test("POS switch server code degrades cleanly when the database rollout is missing", async () => {
  const [serverSource, startRouteSource] = await Promise.all([
    fs.readFile("web/src/lib/pos-switch-server.ts", "utf8"),
    fs.readFile("web/src/app/api/pos/switch/start/route.ts", "utf8"),
  ]);

  assert.ok(serverSource.includes("PosSwitchSchemaNotReadyError"));
  assert.ok(serverSource.includes("POS switching is not enabled in this environment yet."));
  assert.ok(serverSource.includes('from("restaurant_pos_switches")'));
  assert.ok(startRouteSource.includes("PosSwitchSchemaNotReadyError"));
  assert.ok(startRouteSource.includes("{ status: 503 }"));
});

test("POS switch start resumes an abandoned same-target switch instead of blocking retry", async () => {
  const source = await fs.readFile(
    "web/src/app/api/pos/switch/start/route.ts",
    "utf8"
  );

  assert.ok(source.includes('from("restaurant_pos_switches")'));
  assert.ok(source.includes("isNonTerminalPosSwitchStatus"));
  assert.ok(source.includes('existingSwitch.to_provider === targetProvider'));
  assert.ok(source.includes('&flow=switch&switch_id='));
  assert.ok(source.includes('ordering=switch_pending'));
});

test("POS switch finalize migration keeps fulfillment modes as text[]", async () => {
  const [baseMigration, repairMigration, blockerRepairMigration] = await Promise.all([
    fs.readFile(
      "supabase/migrations/20260307130000_add_restaurant_pos_switches.sql",
      "utf8"
    ),
    fs.readFile(
      "supabase/migrations/20260307143000_fix_pos_switch_fulfillment_modes_type.sql",
      "utf8"
    ),
    fs.readFile(
      "supabase/migrations/20260307152000_fix_pos_switch_blocker_jsonb_type.sql",
      "utf8"
    ),
  ]);

  assert.ok(baseMigration.includes("p_fulfillment_modes TEXT[] DEFAULT NULL"));
  assert.equal(baseMigration.includes("p_fulfillment_modes JSONB DEFAULT NULL"), false);
  assert.ok(repairMigration.includes("DROP FUNCTION IF EXISTS public.finalize_restaurant_pos_switch(UUID, JSONB, JSONB);"));
  assert.ok(repairMigration.includes("p_fulfillment_modes TEXT[] DEFAULT NULL"));
  assert.ok(repairMigration.includes("v_blockers JSONB"));
  assert.ok(repairMigration.includes("jsonb_array_elements_text(v_blockers->'reasons')"));
  assert.ok(blockerRepairMigration.includes("DROP FUNCTION IF EXISTS public.finalize_restaurant_pos_switch(UUID, TEXT[], JSONB);"));
  assert.ok(blockerRepairMigration.includes("v_blockers JSONB"));
  assert.ok(blockerRepairMigration.includes("jsonb_array_elements_text(v_blockers->'reasons')"));
});

test("latest POS switch finalize migration lets target provider hours replace stale manual hours", async () => {
  const source = await fs.readFile(
    "supabase/migrations/20260309202000_fix_pos_switch_open_hours_override.sql",
    "utf8"
  );

  assert.ok(source.includes("v_apply_provider_hours BOOLEAN := FALSE;"));
  assert.ok(source.includes("v_switch.from_provider IS DISTINCT FROM v_switch.to_provider"));
  assert.ok(source.includes("public.jsonb_without_keys(v_new_cfg, ARRAY['open_hours_manual_updated_at'])"));
  assert.ok(source.includes("jsonb_set(v_new_cfg, '{open_hours_source}', to_jsonb(v_switch.to_provider), TRUE)"));
  assert.ok(source.includes("WHEN v_apply_provider_hours THEN p_open_hours"));
});

test("onboarding POS options read from the shared enabled-provider list", async () => {
  const source = await fs.readFile(
    "web/src/components/onboarding/NewStep1Operations.tsx",
    "utf8"
  );

  assert.ok(source.includes("getEnabledPosTypes()"));
  assert.ok(source.includes("enabledPosOptions.map"));
  assert.equal(source.includes("const squareConnectHref"), false);
  assert.equal(source.includes("const cloverConnectHref"), false);
});

test("POS connect state uses URL-safe encoding and tolerates plus-to-space callback mangling", async () => {
  const source = await fs.readFile(
    "web/src/lib/pos-connect-state.ts",
    "utf8"
  );

  assert.ok(source.includes('replace(/\\+/g, "-")'));
  assert.ok(source.includes('replace(/\\//g, "_")'));
  assert.ok(source.includes('replace(/ /g, "+")'));
  assert.ok(source.includes("normalizeBase64Padding"));
  assert.ok(source.includes("decodeBase64Url(parts[0])"));
  assert.ok(source.includes("normalizeOnboardingReturnTo"));
});
