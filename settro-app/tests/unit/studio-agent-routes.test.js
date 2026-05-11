import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Studio project routes expose the agent-first payload additions", async () => {
  const listRoute = await fs.readFile(
    "web/src/app/api/studio/projects/route.ts",
    "utf8"
  );
  const projectRoute = await fs.readFile(
    "web/src/app/api/studio/projects/[id]/route.ts",
    "utf8"
  );
  const sharedRoute = await fs.readFile(
    "web/src/app/api/studio/_shared.ts",
    "utf8"
  );

  assert.ok(listRoute.includes("agent_status"));
  assert.ok(listRoute.includes("creative_package"));
  assert.ok(listRoute.includes("entry_image_source"));
  assert.ok(projectRoute.includes("loadProjectAgentMessages"));
  assert.ok(sharedRoute.includes("loadProjectAgentMessages"));
  assert.ok(sharedRoute.includes("buildStudioProjectResponse"));
  assert.ok(sharedRoute.includes("normalizeStudioAgentStatus"));
  assert.ok(sharedRoute.includes("agent_messages"));
  assert.ok(sharedRoute.includes("creative_package: normalizeStudioCreativePackage"));
});

test("Studio agent routes exist and wire the core start, message, and generate flow", async () => {
  const startRoute = await fs.readFile(
    "web/src/app/api/studio/projects/[id]/agent/start/route.ts",
    "utf8"
  );
  const startupHelper = await fs.readFile(
    "web/src/lib/studio-agent-start.js",
    "utf8"
  );
  const studioLibPackage = await fs.readFile(
    "web/src/lib/package.json",
    "utf8"
  );
  const startupWorker = await fs.readFile(
    "src/services/studio-agent-start-service.js",
    "utf8"
  );
  const messageRoute = await fs.readFile(
    "web/src/app/api/studio/projects/[id]/agent/message/route.ts",
    "utf8"
  );
  const generateRoute = await fs.readFile(
    "web/src/app/api/studio/projects/[id]/agent/generate/route.ts",
    "utf8"
  );
  const captionSuggestionsRoute = await fs.readFile(
    "web/src/app/api/studio/projects/[id]/caption-suggestions/route.ts",
    "utf8"
  );

  assert.ok(startRoute.includes("loadStudioAgentResponseBundle"));
  assert.ok(startRoute.includes("enqueueStudioAgentStartup"));
  assert.ok(startRoute.includes("hasStudioAgentSuccessfulStartupSnapshot"));
  assert.ok(startRoute.includes("buildStudioAgentStartupTranscript"));
  assert.ok(startRoute.includes("logStudioAgentStartLifecycle"));
  assert.ok(startRoute.includes("Studio agent start lifecycle"));
  assert.ok(startRoute.includes("startup_already_in_progress"));
  assert.ok(startRoute.includes("returned_existing_transcript"));
  assert.ok(startRoute.includes('agent_status: "analyzing"'));
  assert.ok(startRoute.includes("agent_error_code: null"));
  assert.ok(startRoute.includes('from "../../../../_shared"'));
  assert.ok(startupHelper.includes('content: "Analyzing image"'));
  assert.ok(startupHelper.includes('content: "Planning concept"'));
  assert.ok(studioLibPackage.includes('"type": "module"'));
  assert.ok(startupWorker.includes("Ready to generate"));
  assert.ok(startupWorker.includes("handleStudioAgentStartJob"));
  assert.ok(startupWorker.includes("persist_terminal_failure"));
  assert.ok(startupWorker.includes("import * as studioAgentModule"));
  assert.ok(startupWorker.includes("import * as studioAgentStartModule"));
  assert.ok(startupWorker.includes("resolveInteropModuleExports"));
  assert.ok(startupWorker.includes("getRequiredModuleFunction"));

  assert.ok(messageRoute.includes("question_answers"));
  assert.ok(messageRoute.includes("await planConversation"));
  assert.ok(messageRoute.includes("capabilityNotes: bundle.capabilityNotes"));
  assert.ok(messageRoute.includes("metaInsightsAvailable: bundle.metaInsightsAvailable"));
  assert.ok(messageRoute.includes("logStudioDirectorLifecycle"));
  assert.ok(messageRoute.includes("metadata: conversation.assistant_message.metadata"));
  assert.ok(messageRoute.includes("nextAnswers[questionId] = reply"));
  assert.ok(messageRoute.includes('from "../../../../_shared"'));
  assert.ok(messageRoute.includes("studio_agent_not_started"));
  assert.ok(messageRoute.includes("studio_agent_start_in_progress"));
  assert.ok(messageRoute.includes('content: "Ready to generate"'));

  assert.ok(generateRoute.includes('from "../../../../_shared"'));
  assert.ok(generateRoute.includes("studio_agent_not_ready"));
  assert.ok(generateRoute.includes("studio_agent_start_in_progress"));
  assert.ok(generateRoute.includes("creative_package"));
  assert.ok(generateRoute.includes("logStudioDirectorLifecycle"));
  assert.ok(generateRoute.includes("seedance_planning_canon"));
  assert.ok(generateRoute.includes("planningCanon?.compiler_version"));
  assert.equal(
    generateRoute.includes("creativePackage.caption_draft"),
    false,
    "generate route should not auto-fill the publish caption from the draft concept copy"
  );
  assert.ok(generateRoute.includes("generationPackage?.main_prompt"));
  assert.equal(
    generateRoute.includes("creativePackage?.seedance_prompt"),
    false,
    "generate route should require the structured generation package prompt and stop consulting the legacy derived prompt"
  );
  assert.ok(generateRoute.includes("overlay_headline_draft"));
  assert.ok(generateRoute.includes('content: "Generating"'));
  assert.ok(generateRoute.includes('content: "Finalizing"'));

  assert.ok(captionSuggestionsRoute.includes("generateStudioCaptionSuggestions"));
  assert.ok(captionSuggestionsRoute.includes("loadStudioAgentProjectBundle"));
  assert.ok(captionSuggestionsRoute.includes("updateStudioAgentProject"));
  assert.ok(captionSuggestionsRoute.includes("readCachedStudioCaptionSuggestions"));
  assert.ok(captionSuggestionsRoute.includes("caption_suggestions"));
  assert.ok(captionSuggestionsRoute.includes("studio_caption_suggestions_not_ready"));
  assert.ok(captionSuggestionsRoute.includes('from "../../../_shared"'));
});

test("Studio input upload resets the agent transcript and frozen package when the source image changes", async () => {
  const uploadRoute = await fs.readFile(
    "web/src/app/api/studio/projects/[id]/input-upload-url/route.ts",
    "utf8"
  );

  assert.ok(uploadRoute.includes('from("social_video_project_messages")'));
  assert.ok(uploadRoute.includes("agent_status: \"idle\""));
  assert.ok(uploadRoute.includes("creative_package: null"));
  assert.ok(uploadRoute.includes("source_context_snapshot: null"));
  assert.ok(uploadRoute.includes("entry_image_source: \"studio_upload\""));
  assert.ok(uploadRoute.includes("Studio input upload lifecycle"));
  assert.ok(uploadRoute.includes("signed_upload_prepared"));
  assert.ok(uploadRoute.includes("completed"));
});
