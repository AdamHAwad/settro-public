import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkStudioAccess } from "@/lib/plan-gate";
import {
  buildStudioWebsiteCandidates,
  getStudioWebsiteScanSummary,
} from "@/lib/studio-website-import";
import { buildStudioAgentOwnerFacingErrorMessage } from "@/lib/studio-agent-start";
import {
  normalizeStudioAgentMessage,
  normalizeStudioAgentStatus,
} from "@/lib/studio-agent";
import { loadStudioGenerationProgressByGenerationId } from "@/lib/studio-generation-progress";
import { extractStudioTemplateId } from "@/lib/studio-templates";
import type {
  StudioAgentMessage,
  StudioCreativePackage,
  StudioGeneration,
  StudioGenerationProgress,
  StudioProject,
  StudioPublication,
  StudioWebsiteCandidate,
} from "@/lib/studio-types";

interface StudioContext {
  userId: string;
  restaurantId: string;
  plan: string | null | undefined;
  quota: {
    weeklyCap: number;
    used: number;
    remaining: number;
    resetAt: string;
  };
}

export interface StudioChannelConnections {
  instagram: boolean;
  facebook: boolean;
}

export interface StudioWebsiteImportState {
  website_url: string | null;
  website_candidates: StudioWebsiteCandidate[];
  website_scan_summary: Record<string, unknown> | null;
  scraped_brand_data?: Record<string, unknown> | null;
}

function parseBool(value: string | undefined, fallback = false): boolean {
  if (value == null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(normalized);
}

function parseLooseJson(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object") {
    return value as Record<string, unknown>;
  }
  if (typeof value !== "string") {
    return null;
  }

  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function toOptionalString(value: unknown): string | null {
  const normalized = String(value ?? "").trim();
  return normalized.length > 0 ? normalized : null;
}

export function buildStudioAgentOwnerFacingError(
  error: unknown,
  fallbackMessage: string
): string {
  return buildStudioAgentOwnerFacingErrorMessage(error, fallbackMessage);
}

function normalizeStudioCreativePackage(input: unknown): StudioCreativePackage | null {
  const parsed = parseLooseJson(input);
  return parsed ? (parsed as unknown as StudioCreativePackage) : null;
}

export function isStudioEnabled(): boolean {
  return parseBool(process.env.STUDIO_ENABLED, true);
}

export async function getStudioContext(): Promise<
  { context: StudioContext; supabase: Awaited<ReturnType<typeof createClient>> } |
  { response: NextResponse }
> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      response: NextResponse.json(
        { error: "Unauthorized", code: "unauthorized" },
        { status: 401 }
      ),
    };
  }

  const access = await checkStudioAccess(supabase, user.id);

  if (!access.allowed || !access.restaurantId) {
    return {
      response: NextResponse.json(
        { error: "Restaurant not found", code: "unauthorized" },
        { status: 404 }
      ),
    };
  }

  return {
    supabase,
    context: {
      userId: user.id,
      restaurantId: access.restaurantId,
      plan: access.plan,
      quota: {
        weeklyCap: access.weeklyCap,
        used: access.used,
        remaining: access.remaining,
        resetAt: access.resetAt,
      },
    },
  };
}

export async function getStudioProjectForRestaurant(
  projectId: string,
  restaurantId: string
): Promise<StudioProject | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("social_video_projects")
    .select("*")
    .eq("id", projectId)
    .eq("restaurant_id", restaurantId)
    .single();

  if (error || !data) {
    return null;
  }

  return data as unknown as StudioProject;
}

export async function signStoragePath(
  bucket: "studio-inputs" | "studio-outputs" | "brand-assets",
  path: string | null | undefined,
  expiresSeconds = 60 * 60
): Promise<string | null> {
  if (!path) return null;

  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, expiresSeconds);
  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

export async function loadProjectRelations(projectIds: string[]): Promise<{
  generationsByProject: Map<string, StudioGeneration[]>;
  publicationsByProject: Map<string, StudioPublication[]>;
}> {
  if (projectIds.length === 0) {
    return {
      generationsByProject: new Map<string, StudioGeneration[]>(),
      publicationsByProject: new Map<string, StudioPublication[]>(),
    };
  }

  const admin = createAdminClient();
  const [{ data: generations }, { data: publications }] = await Promise.all([
    admin
      .from("social_video_generations")
      .select("*")
      .in("project_id", projectIds)
      .order("created_at", { ascending: false }),
    admin
      .from("social_video_publications")
      .select("*")
      .in("project_id", projectIds)
      .order("created_at", { ascending: false }),
  ]);

  const generationsByProject = new Map<string, StudioGeneration[]>();
  for (const generation of (generations || []) as unknown as StudioGeneration[]) {
    const current = generationsByProject.get(generation.project_id) || [];
    current.push(generation);
    generationsByProject.set(generation.project_id, current);
  }

  const publicationsByProject = new Map<string, StudioPublication[]>();
  for (const publication of (publications || []) as unknown as StudioPublication[]) {
    const current = publicationsByProject.get(publication.project_id) || [];
    current.push(publication);
    publicationsByProject.set(publication.project_id, current);
  }

  return {
    generationsByProject,
    publicationsByProject,
  };
}

export async function loadProjectAgentMessages(
  projectIds: string[]
): Promise<Map<string, StudioAgentMessage[]>> {
  if (projectIds.length === 0) {
    return new Map<string, StudioAgentMessage[]>();
  }

  const admin = createAdminClient();
  const { data } = await admin
    .from("social_video_project_messages")
    .select("*")
    .in("project_id", projectIds)
    .order("created_at", { ascending: true });

  const messagesByProject = new Map<string, StudioAgentMessage[]>();

  for (const row of (data || []) as Array<Record<string, unknown>>) {
    const message = normalizeStudioAgentMessage(row);
    const current = messagesByProject.get(message.project_id) || [];
    current.push({
      id: String(message.id),
      project_id: String(message.project_id),
      restaurant_id: String(message.restaurant_id),
      role: message.role as StudioAgentMessage["role"],
      message_type: message.message_type as StudioAgentMessage["message_type"],
      content: String(message.content),
      chips: Array.isArray(message.chips) ? message.chips : null,
      question_id: message.question_id || null,
      action_id: message.action_id || null,
      action_label: message.action_label || null,
      metadata:
        message.metadata && typeof message.metadata === "object"
          ? message.metadata
          : null,
      created_at: String(message.created_at),
    });
    messagesByProject.set(message.project_id, current);
  }

  return messagesByProject;
}

export async function getStudioWebsiteImportState(
  restaurantId: string
): Promise<StudioWebsiteImportState> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("restaurants")
    .select("existing_website_url, scraped_brand_data")
    .eq("id", restaurantId)
    .maybeSingle();

  const scrapedBrandData = parseLooseJson(data?.scraped_brand_data) || null;

  return {
    website_url: toOptionalString(data?.existing_website_url),
    website_candidates: buildStudioWebsiteCandidates(scrapedBrandData),
    website_scan_summary: getStudioWebsiteScanSummary(scrapedBrandData),
    scraped_brand_data: scrapedBrandData,
  };
}

export async function ensureStudioProjectWebsiteDefaults(
  project: StudioProject,
  websiteImport: StudioWebsiteImportState | null | undefined
): Promise<StudioProject> {
  return project;
}

export async function buildStudioProjectResponse(input: {
  project: StudioProject;
  lastGeneration?: StudioGeneration | null;
  generationProgress?: StudioGenerationProgress | null;
  publications?: StudioPublication[];
  agentMessages?: StudioAgentMessage[];
  channelConnections: StudioChannelConnections;
  websiteImport?: StudioWebsiteImportState;
}) {
  const {
    interior_image_path: _legacyInteriorImagePath,
    interior_image_source: _legacyInteriorImageSource,
    interior_image_origin_url: _legacyInteriorImageOriginUrl,
    ...project
  } = input.project as StudioProject & Record<string, unknown>;
  const effectiveGeneration = input.lastGeneration || null;

  const inputImageUrl = await signStoragePath(
    "studio-inputs",
    project.input_image_path,
    15 * 60
  );
  const previewVideoUrl = await signStoragePath(
    "studio-outputs",
    effectiveGeneration?.source_video_path || null,
    15 * 60
  );
  const generationStatus = String(effectiveGeneration?.status || "").trim().toLowerCase();
  const includeGenerationProgress =
    project.status === "generating" &&
    ["submitted", "processing"].includes(generationStatus);

  return {
    ...project,
    template_id: extractStudioTemplateId(project.prompt),
    agent_status: normalizeStudioAgentStatus(
      (project as { agent_status?: unknown }).agent_status
    ),
    agent_error_code: toOptionalString(
      (project as { agent_error_code?: unknown }).agent_error_code
    ),
    agent_error_message: toOptionalString(
      (project as { agent_error_message?: unknown }).agent_error_message
    ),
    agent_error_retryable:
      (project as { agent_error_retryable?: unknown }).agent_error_retryable == null
        ? null
        : Boolean(
            (project as { agent_error_retryable?: unknown }).agent_error_retryable
          ),
    agent_status_updated_at: toOptionalString(
      (project as { agent_status_updated_at?: unknown }).agent_status_updated_at
    ),
    creative_package: normalizeStudioCreativePackage(
      (project as { creative_package?: unknown }).creative_package
    ),
    source_context_snapshot:
      parseLooseJson(
        (project as { source_context_snapshot?: unknown }).source_context_snapshot
      ) || null,
    entry_image_source: toOptionalString(
      (project as { entry_image_source?: unknown }).entry_image_source
    ),
    agent_messages: Array.isArray(input.agentMessages) ? input.agentMessages : [],
    last_generation: effectiveGeneration,
    ...(includeGenerationProgress
      ? { generation_progress: input.generationProgress ?? null }
      : {}),
    publications: input.publications || [],
    input_image_url: inputImageUrl,
    preview_video_url: previewVideoUrl,
    website_url: input.websiteImport?.website_url || null,
    website_candidates: input.websiteImport?.website_candidates || [],
    website_scan_summary: input.websiteImport?.website_scan_summary || null,
    channel_connections: input.channelConnections,
  };
}

export async function loadGenerationProgressByGenerationId(
  generations: Array<StudioGeneration | null | undefined>
): Promise<Map<string, StudioGenerationProgress | null>> {
  return loadStudioGenerationProgressByGenerationId(
    generations.filter(Boolean) as StudioGeneration[]
  );
}

export function resolveStudioChannelConnections(input: {
  facebook_page_id?: string | null;
  facebook_page_access_token?: string | null;
  instagram_account_id?: string | null;
  instagram_access_token?: string | null;
} | null | undefined): StudioChannelConnections {
  return {
    facebook: Boolean(
      input?.facebook_page_id && input?.facebook_page_access_token
    ),
    instagram: Boolean(
      input?.instagram_account_id && input?.instagram_access_token
    ),
  };
}

export async function getStudioChannelConnections(
  restaurantId: string
): Promise<StudioChannelConnections> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("restaurants")
    .select(
      "facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token"
    )
    .eq("id", restaurantId)
    .maybeSingle();

  return resolveStudioChannelConnections(data || null);
}
