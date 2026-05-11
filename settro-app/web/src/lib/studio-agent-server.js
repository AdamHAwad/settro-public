import { createAdminClient } from "@/lib/supabase/admin";
import { resolveStudioResponseGeneration } from "@/lib/studio-preview.mjs";
import { extractStoredPromptProjectTitle } from "@/lib/studio-templates";
import {
  buildStudioProjectResponse,
  getStudioChannelConnections,
  getStudioProjectForRestaurant,
  getStudioWebsiteImportState,
  loadGenerationProgressByGenerationId,
  loadProjectAgentMessages,
  loadProjectRelations,
} from "@/app/api/studio/_shared";

function parseLooseJson(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  if (typeof value !== "string") return null;

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeRestaurantMenuCacheRow(rows, restaurant) {
  const cacheRows = Array.isArray(rows) ? rows : [];
  if (cacheRows.length === 0) return null;

  const preferredType = String(restaurant?.ordering_site_type || "")
    .trim()
    .toLowerCase();
  if (preferredType) {
    const match = cacheRows.find(
      (row) =>
        String(row?.pos_type || "")
          .trim()
          .toLowerCase() === preferredType
    );
    if (match) return match;
  }

  return cacheRows[0] || null;
}

function normalizeHistoryGeneration(generation) {
  if (!generation) return null;
  return {
    status: String(generation?.status || "").trim() || "unknown",
    completed_at: String(generation?.completed_at || "").trim() || null,
  };
}

function buildProjectHistory(projectRows, relations) {
  return (Array.isArray(projectRows) ? projectRows : []).map((project) => {
    const creativePackage = parseLooseJson(project?.creative_package) || {};
    const publications = relations.publicationsByProject.get(project.id) || [];
    const lastGeneration = normalizeHistoryGeneration(
      (relations.generationsByProject.get(project.id) || [])[0]
    );
    const selectedConcept =
      creativePackage?.selected_concept &&
      typeof creativePackage.selected_concept === "object"
        ? creativePackage.selected_concept
        : null;
    const promptTitle = extractStoredPromptProjectTitle(project?.prompt);

    return {
      project_id: String(project?.id || "").trim(),
      title:
        String(project?.title_override || "").trim() ||
        String(creativePackage?.concept_summary || "").trim() ||
        promptTitle ||
        "Untitled Studio project",
      prompt_title: promptTitle || null,
      concept_summary: String(creativePackage?.concept_summary || "").trim(),
      selected_concept_id:
        String(selectedConcept?.id || "").trim() || null,
      selected_concept_label:
        String(selectedConcept?.label || "").trim() || null,
      selected_creative_mode:
        String(
          creativePackage?.selected_creative_mode ||
            creativePackage?.selected_creative_mode_id ||
            ""
        ).trim() || null,
      status: String(project?.status || "").trim() || "unknown",
      updated_at: String(project?.updated_at || "").trim() || null,
      last_generation_status: lastGeneration?.status || null,
      last_generation_completed_at: lastGeneration?.completed_at || null,
      publication_outcomes: publications.map((publication) => ({
        channel: String(publication?.channel || "").trim() || "unknown",
        status: String(publication?.status || "").trim() || "unknown",
        permalink: String(publication?.platform_permalink || "").trim() || null,
      })),
    };
  });
}

function buildPerformancePriorsFromHistory(projectHistory) {
  const history = Array.isArray(projectHistory) ? projectHistory : [];
  const priorMap = new Map();

  for (const project of history) {
    const projectId = String(project?.project_id || "").trim();
    if (!projectId) continue;

    const succeededPublications = Array.isArray(project?.publication_outcomes)
      ? project.publication_outcomes.filter(
          (outcome) => String(outcome?.status || "").trim() === "succeeded"
        )
      : [];
    const conceptSummary = String(project?.concept_summary || "").trim();
    const selectedConceptLabel = String(project?.selected_concept_label || "").trim();

    if (succeededPublications.length > 0 && conceptSummary) {
      const kind =
        succeededPublications.length > 1
          ? "cross_channel_success"
          : "published_winner";
      const key = `${kind}:${conceptSummary.toLowerCase()}`;
      const current = priorMap.get(key) || {
        kind,
        signal:
          succeededPublications.length > 1
            ? `This concept already published successfully across ${succeededPublications
                .map((outcome) => String(outcome.channel || "").trim() || "unknown")
                .join(" + ")}: ${conceptSummary}`
            : `A recent published winner leaned into: ${conceptSummary}`,
        confidence: succeededPublications.length > 1 ? "high" : "medium",
        source_project_ids: [],
      };
      current.source_project_ids = Array.from(
        new Set([...current.source_project_ids, projectId])
      );
      priorMap.set(key, current);
    }

    if (
      ["failed", "timed_out"].includes(
        String(project?.last_generation_status || "").trim()
      )
    ) {
      const label = selectedConceptLabel || conceptSummary || String(project?.title || "").trim();
      const key = `generation_failure:${label.toLowerCase()}`;
      const current = priorMap.get(key) || {
        kind: "generation_failure",
        signal: `A recent generation attempt failed before publish around: ${label}`,
        confidence: "low",
        source_project_ids: [],
      };
      current.source_project_ids = Array.from(
        new Set([...current.source_project_ids, projectId])
      );
      priorMap.set(key, current);
    }
  }

  return Array.from(priorMap.values()).slice(0, 4);
}

function loadMetaPerformancePriors(restaurant) {
  const hasConnectedTokens = Boolean(
    String(restaurant?.facebook_page_id || "").trim() &&
      String(restaurant?.facebook_page_access_token || "").trim()
  );

  if (!hasConnectedTokens) {
    return {
      priors: [],
      metaInsightsAvailable: false,
      capabilityNotes: [
        "Meta performance enrichment is unavailable because this restaurant does not have a stored Facebook Page insights token.",
      ],
    };
  }

  return {
    priors: [],
    metaInsightsAvailable: false,
    capabilityNotes: [
      "Meta performance enrichment is not enabled in the current Studio Director backend, so project history is the only performance evidence source.",
    ],
  };
}

async function loadStudioAgentResponseData({
  projectId,
  restaurantId,
  project,
}) {
  const [relations, agentMessagesByProject, channelConnections, websiteImport] =
    await Promise.all([
      loadProjectRelations([projectId]),
      loadProjectAgentMessages([projectId]),
      getStudioChannelConnections(restaurantId),
      getStudioWebsiteImportState(restaurantId),
    ]);

  const lastGeneration = resolveStudioResponseGeneration(
    project,
    relations.generationsByProject.get(projectId) || []
  );

  return {
    lastGeneration,
    publications: relations.publicationsByProject.get(projectId) || [],
    agentMessages: agentMessagesByProject.get(projectId) || [],
    channelConnections,
    websiteImport,
  };
}

export async function loadStudioAgentResponseBundle({
  projectId,
  restaurantId,
}) {
  const admin = createAdminClient();
  const project = await getStudioProjectForRestaurant(projectId, restaurantId);

  if (!project) {
    return null;
  }

  return {
    admin,
    project,
    ...(await loadStudioAgentResponseData({
      projectId,
      restaurantId,
      project,
    })),
  };
}

export async function loadStudioAgentProjectBundle({
  projectId,
  restaurantId,
}) {
  const admin = createAdminClient();
  const project = await getStudioProjectForRestaurant(projectId, restaurantId);

  if (!project) {
    return null;
  }

  const [
    { data: restaurant, error: restaurantError },
    { data: menuCacheRows, error: menuCacheError },
    responseData,
    { data: historyProjects, error: historyProjectsError },
  ] = await Promise.all([
    admin
      .from("restaurants")
      .select(
        [
          "id",
          "name",
          "existing_website_url",
          "website_slug",
          "ordering_site_type",
          "scraped_brand_data",
          "brand_logo_status",
          "brand_logo_path",
          "brand_logo_source_url",
          "brand_logo_error",
          "facebook_page_id",
          "facebook_page_access_token",
          "instagram_account_id",
          "instagram_access_token",
        ].join(", ")
      )
      .eq("id", restaurantId)
      .maybeSingle(),
    admin
      .from("restaurant_menu_cache")
      .select("restaurant_id, pos_type, menu_data, item_count, category_count, last_synced_at")
      .eq("restaurant_id", restaurantId)
      .order("last_synced_at", { ascending: false })
      .limit(3),
    loadStudioAgentResponseData({
      projectId,
      restaurantId,
      project,
    }),
    admin
      .from("social_video_projects")
      .select("id, title_override, prompt, creative_package, status, updated_at")
      .eq("restaurant_id", restaurantId)
      .neq("id", projectId)
      .order("updated_at", { ascending: false })
      .limit(10),
  ]);

  if (restaurantError || !restaurant) {
    throw new Error("Failed to load restaurant context for Studio agent");
  }

  if (menuCacheError) {
    throw new Error("Failed to load menu context for Studio agent");
  }

  if (historyProjectsError) {
    throw new Error("Failed to load Studio project history");
  }

  const historyProjectIds = (historyProjects || []).map((row) => row.id).filter(Boolean);
  const historyRelations = await loadProjectRelations(historyProjectIds);
  const projectHistory = buildProjectHistory(historyProjects || [], historyRelations);
  const metaPerformance = loadMetaPerformancePriors(restaurant);
  const performancePriors = [
    ...buildPerformancePriorsFromHistory(projectHistory),
    ...metaPerformance.priors,
  ];

  return {
    admin,
    project,
    restaurant,
    menuCache: normalizeRestaurantMenuCacheRow(menuCacheRows, restaurant),
    lastGeneration: responseData.lastGeneration,
    publications: responseData.publications,
    agentMessages: responseData.agentMessages,
    channelConnections: responseData.channelConnections,
    websiteImport: responseData.websiteImport,
    projectHistory,
    performancePriors,
    metaInsightsAvailable: metaPerformance.metaInsightsAvailable,
    capabilityNotes: metaPerformance.capabilityNotes,
  };
}

export async function enrichStudioAgentProjectResponse(bundle) {
  const generationProgressByGenerationId = await loadGenerationProgressByGenerationId([
    bundle.lastGeneration,
  ]);

  return buildStudioProjectResponse({
    project: bundle.project,
    lastGeneration: bundle.lastGeneration,
    generationProgress:
      generationProgressByGenerationId.get(bundle.lastGeneration?.id || "") ?? null,
    publications: bundle.publications,
    agentMessages: bundle.agentMessages,
    channelConnections: bundle.channelConnections,
    websiteImport: bundle.websiteImport,
  });
}

export async function appendStudioAgentMessages({
  admin,
  messages,
}) {
  const rows = Array.isArray(messages)
    ? messages.filter((message) => message && message.content)
    : [];
  if (rows.length === 0) return;

  const { error } = await admin
    .from("social_video_project_messages")
    .insert(rows);

  if (error) {
    throw new Error(`Failed to append Studio agent messages: ${error.message}`);
  }
}

export async function replaceStudioAgentMessages({
  admin,
  projectId,
  messages,
}) {
  const { error: deleteError } = await admin
    .from("social_video_project_messages")
    .delete()
    .eq("project_id", projectId);

  if (deleteError) {
    throw new Error(`Failed to reset Studio agent transcript: ${deleteError.message}`);
  }

  await appendStudioAgentMessages({
    admin,
    messages,
  });
}

/**
 * @param {{
 *   admin: any;
 *   projectId: string;
 *   restaurantId: string;
 *   updates: Record<string, unknown>;
 *   expectedUpdatedAt?: string | null;
 * }} params
 */
export async function updateStudioAgentProject({
  admin,
  projectId,
  restaurantId,
  updates,
  expectedUpdatedAt = null,
}) {
  let query = admin
    .from("social_video_projects")
    .update(updates)
    .eq("id", projectId)
    .eq("restaurant_id", restaurantId);

  if (expectedUpdatedAt) {
    query = query.eq("updated_at", expectedUpdatedAt);
  }

  const { data, error } = await query.select("*").maybeSingle();

  if (error) {
    throw new Error("Failed to update Studio agent project state");
  }

  if (!data) {
    if (expectedUpdatedAt) {
      return null;
    }
    throw new Error("Failed to update Studio agent project state");
  }

  return data;
}

export function logStudioDirectorLifecycle(eventName, payload = {}) {
  const summary = {
    event: String(eventName || "").trim() || "unknown",
    project_id: String(payload?.projectId || "").trim() || null,
    route: String(payload?.route || "").trim() || null,
    schema_version:
      String(payload?.creativePackage?.schema_version || "").trim() || null,
    selected_concept_id:
      String(payload?.assistantMetadata?.selected_concept_id || "").trim() ||
      String(payload?.creativePackage?.selected_concept?.id || "").trim() ||
      null,
    needs_clarification: Boolean(payload?.assistantMetadata?.needs_clarification),
    history_used: Boolean(payload?.assistantMetadata?.history_used),
    research_used: Boolean(payload?.assistantMetadata?.research_used),
  };

  console.info("Studio Director lifecycle", summary);
}
