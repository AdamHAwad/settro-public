import { randomUUID } from "crypto";
import {
  buildStoredPromptEnvelope,
  DEFAULT_STUDIO_TEMPLATE_ID,
  normalizeStudioTemplateId,
} from "@/lib/studio-templates";
import {
  getActivationState,
  mergeActivationState,
} from "@/lib/onboarding-flow";
import { importProjectReferenceImage } from "@/lib/project-image-import";

export const DEFAULT_ONBOARDING_OVERLAY_STYLE = {
  position: "bottom-center",
  fontSize: 18,
  textColor: "#111111",
  backgroundColor: "#ffffff",
  backgroundOpacity: 0.96,
  maxWidthPercent: 46,
  paddingX: 22,
  paddingY: 14,
  bottomOffset: 128,
};

function normalizeString(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeOnboardingActivationImageUrl(value) {
  const trimmed = normalizeString(value);
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveActivationEntryImageSource(selectionMode) {
  return normalizeString(selectionMode).toLowerCase() === "user_upload"
    ? "studio_upload"
    : "website_import";
}

async function loadActivationProject(admin, restaurantId, projectId) {
  const normalizedProjectId = normalizeString(projectId);
  if (!normalizedProjectId) {
    return null;
  }

  const { data, error } = await admin
    .from("social_video_projects")
    .select("*")
    .eq("id", normalizedProjectId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}

async function loadLatestProjectGeneration(admin, project) {
  const lastGenerationId = normalizeString(project?.last_generation_id);
  let query = admin.from("social_video_generations").select("*");

  if (lastGenerationId) {
    const { data, error } = await query.eq("id", lastGenerationId).maybeSingle();
    if (error) {
      throw error;
    }
    return data || null;
  }

  const { data, error } = await query
    .eq("project_id", project.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}

async function persistActivationState({
  admin,
  restaurantId,
  scrapedBrandData,
  updates,
}) {
  const nextBrandData = mergeActivationState(scrapedBrandData, updates);
  const { error } = await admin
    .from("restaurants")
    .update({
      scraped_brand_data: nextBrandData,
      updated_at: new Date().toISOString(),
    })
    .eq("id", restaurantId);

  if (error) {
    throw error;
  }

  return nextBrandData;
}

export function deriveActivationVideoStatusFromProject({ project, lastGeneration }) {
  const generationStatus = normalizeString(lastGeneration?.status).toLowerCase();
  const hasPublishableVideo = Boolean(
    normalizeString(lastGeneration?.source_video_path) ||
      normalizeString(lastGeneration?.source_video_url)
  );

  if (hasPublishableVideo) {
    return "succeeded";
  }

  if (
    normalizeString(project?.status).toLowerCase() === "failed" ||
    generationStatus === "failed" ||
    generationStatus === "timed_out"
  ) {
    return "failed";
  }

  if (normalizeString(project?.id)) {
    return "queued";
  }

  return null;
}

export async function syncRestaurantActivationVideoStatus({
  admin,
  restaurant,
}) {
  const scrapedBrandData = (restaurant?.scraped_brand_data || null);
  const activation = getActivationState(scrapedBrandData);

  if (
    activation.video_status === "skipped" ||
    !activation.activation_studio_project_id
  ) {
    return {
      restaurant,
      activation,
      project: null,
      lastGeneration: null,
      didPersist: false,
    };
  }

  const project = await loadActivationProject(
    admin,
    restaurant.id,
    activation.activation_studio_project_id
  );

  if (!project) {
    return {
      restaurant,
      activation,
      project: null,
      lastGeneration: null,
      didPersist: false,
    };
  }

  const lastGeneration = await loadLatestProjectGeneration(admin, project);
  const nextVideoStatus = deriveActivationVideoStatusFromProject({
    project,
    lastGeneration,
  });

  if (!nextVideoStatus || nextVideoStatus === activation.video_status) {
    return {
      restaurant,
      activation,
      project,
      lastGeneration,
      didPersist: false,
    };
  }

  const nextBrandData = await persistActivationState({
    admin,
    restaurantId: restaurant.id,
    scrapedBrandData,
    updates: {
      activation_studio_project_id: project.id,
      video_status: nextVideoStatus,
      video_skip_reason: null,
      video_preview_acknowledged: nextVideoStatus === "succeeded"
        ? activation.video_preview_acknowledged
        : false,
    },
  });

  return {
    restaurant: {
      ...restaurant,
      scraped_brand_data: nextBrandData,
    },
    activation: getActivationState(nextBrandData),
    project,
    lastGeneration,
    didPersist: true,
  };
}

export async function startOnboardingActivationProject({
  admin,
  restaurantId,
  userId,
  scrapedBrandData,
  selectedImageUrl,
  templateId,
  userAgent = "SettroActivation/1.0",
}) {
  const activation = getActivationState(scrapedBrandData);
  const resolvedSelectedImageUrl =
    normalizeOnboardingActivationImageUrl(selectedImageUrl) ||
    normalizeOnboardingActivationImageUrl(activation.selected_image_url);

  if (!resolvedSelectedImageUrl) {
    const error = new Error("Selected image URL is required.");
    error.code = "image_required";
    error.status = 400;
    throw error;
  }

  const normalizedTemplateId =
    normalizeStudioTemplateId(templateId) || DEFAULT_STUDIO_TEMPLATE_ID;

  let project = await loadActivationProject(
    admin,
    restaurantId,
    activation.activation_studio_project_id
  );

  if (!project) {
    const projectId = randomUUID();
    const { data: createdProject, error: projectError } = await admin
      .from("social_video_projects")
      .insert({
        id: projectId,
        restaurant_id: restaurantId,
        created_by: userId,
        input_image_path: `${restaurantId}/${projectId}/input-pending.jpg`,
        prompt: buildStoredPromptEnvelope(normalizedTemplateId),
        caption: "",
        overlay_text: "",
        overlay_style: DEFAULT_ONBOARDING_OVERLAY_STYLE,
        selected_channels: ["instagram", "facebook"],
        status: "draft",
        entry_image_source: resolveActivationEntryImageSource(
          activation.selection_mode
        ),
      })
      .select("*")
      .single();

    if (projectError || !createdProject) {
      throw projectError || new Error("Failed to create activation Studio project.");
    }

    const importedPrimary = await importProjectReferenceImage({
      admin,
      restaurantId,
      projectId,
      imageUrl: resolvedSelectedImageUrl,
      target: "primary",
      userAgent,
    });

    const { data: updatedProject, error: projectUpdateError } = await admin
      .from("social_video_projects")
      .update({
        input_image_path: importedPrimary.path,
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId)
      .eq("restaurant_id", restaurantId)
      .select("*")
      .single();

    if (projectUpdateError || !updatedProject) {
      throw projectUpdateError || new Error("Failed to freeze activation project references.");
    }

    project = updatedProject;
  }

  const nextBrandData = await persistActivationState({
    admin,
    restaurantId,
    scrapedBrandData,
    updates: {
      selected_image_url: resolvedSelectedImageUrl,
      activation_studio_project_id: project.id,
      video_status: "queued",
      video_skip_reason: null,
      video_preview_acknowledged: false,
    },
  });

  return {
    project,
    activation: getActivationState(nextBrandData),
    scrapedBrandData: nextBrandData,
  };
}
