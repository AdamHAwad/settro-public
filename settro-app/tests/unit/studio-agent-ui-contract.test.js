import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("Studio rewrite keeps the agent workflow centered inside the new progressive shell", async () => {
  const studioRoot = await fs.readFile(
    "web/src/app/(dashboard)/studio/ReelStudio.tsx",
    "utf8"
  );
  const editorShell = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/EditorShell.tsx",
    "utf8"
  );
  const sourcePhase = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/SourcePhase.tsx",
    "utf8"
  );
  const projectIndex = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/ProjectIndex.tsx",
    "utf8"
  );
  const agentWorkspace = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/AgentWorkspace.tsx",
    "utf8"
  );
  const canvas = await fs.readFile(
    "web/src/app/(dashboard)/studio/components/Canvas.tsx",
    "utf8"
  );

  assert.ok(studioRoot.includes("autoStartedProjectIdsRef"));
  assert.ok(studioRoot.includes("/agent/start"));
  assert.ok(studioRoot.includes("/agent/message"));
  assert.ok(studioRoot.includes("/agent/generate"));
  assert.ok(studioRoot.includes("isAgentStartupInProgress"));
  assert.ok(studioRoot.includes("Agent startup polling failed"));
  assert.ok(studioRoot.includes("agent_error_message"));
  assert.ok(studioRoot.includes("runWebsiteCrawlJob"));
  assert.ok(studioRoot.includes('purpose: "studio_refresh"'));
  assert.ok(studioRoot.includes("ProjectIndex"));
  assert.ok(studioRoot.includes("EditorShell"));
  assert.ok(studioRoot.includes("phaseFromGuidedState"));
  assert.ok(studioRoot.includes("websiteAutoScanProjectIdsRef"));
  assert.equal(studioRoot.includes("StudioStepCustomize"), false);
  assert.equal(studioRoot.includes("StudioMusicSelectorModal"), false);
  assert.equal(studioRoot.includes("showAdvancedEditor"), false);
  assert.equal(studioRoot.includes("currentStepIndex"), false);
  assert.equal(studioRoot.includes("/api/studio/brand-logo/"), false);
  assert.equal(studioRoot.includes("music_config"), false);

  assert.ok(editorShell.includes("StatusRail"));
  assert.ok(editorShell.includes("Canvas"));
  assert.ok(editorShell.includes("SourcePhase"));
  assert.ok(editorShell.includes("AgentWorkspace"));
  assert.ok(editorShell.includes("PublishPhase"));
  assert.ok(editorShell.includes("min-h-[calc(100dvh-10rem)]"));
  assert.ok(editorShell.includes("lg:grid-cols-[minmax(280px,0.42fr)_minmax(0,1fr)]"));

  assert.ok(projectIndex.includes("buildStudioProjectTitle"));
  assert.ok(projectIndex.includes("buildStudioProjectSubtitle"));
  assert.ok(projectIndex.includes("DropdownMenu"));
  assert.ok(projectIndex.includes("MoreHorizontal"));
  assert.ok(projectIndex.includes("Rename"));
  assert.ok(projectIndex.includes("Delete"));
  assert.ok(projectIndex.includes("Dialog"));
  assert.ok(projectIndex.includes("onRenameProject"));
  assert.ok(projectIndex.includes("onDeleteProject"));
  assert.ok(projectIndex.includes("statusClass(project.status)"));
  assert.ok(projectIndex.includes("bg-white"));
  assert.ok(projectIndex.includes("DropdownMenuContent"));
  assert.ok(projectIndex.includes("hover:scale-[1.06]"));
  assert.ok(projectIndex.includes("hover:bg-white"));
  assert.equal(projectIndex.includes("bg-white/88"), false);
  assert.ok(projectIndex.includes("bg-[#f7f2eb]"));
  assert.equal(projectIndex.includes("absolute right-12 top-2"), false);
  assert.equal(projectIndex.includes('<p className="mt-0.5 text-xs text-text-muted">'), false);
  assert.equal(projectIndex.includes("normalizeDraftText(project.caption)"), false);
  assert.equal(projectIndex.includes("Untitled project"), false);

  assert.ok(sourcePhase.includes("Import from website"));
  assert.ok(sourcePhase.includes("Upload image"));
  assert.ok(sourcePhase.includes("Source image"));
  assert.ok(sourcePhase.includes("Website candidates"));
  assert.ok(sourcePhase.includes("Use as main"));
  assert.ok(sourcePhase.includes("Refresh photos"));
  assert.equal(sourcePhase.includes("Use as interior"), false);
  assert.equal(sourcePhase.includes("Interior reference"), false);
  assert.equal(sourcePhase.includes("second Nano Banana image"), false);
  assert.equal(sourcePhase.includes('type="url"'), false);
  assert.equal(sourcePhase.includes("Paste your site URL"), false);
  assert.ok(!sourcePhase.includes("AppSelect"));
  assert.ok(!sourcePhase.includes("STUDIO_TEMPLATE_OPTIONS"));

  assert.ok(agentWorkspace.includes("Studio Agent"));
  assert.ok(agentWorkspace.includes("Generate"));
  assert.ok(agentWorkspace.includes("Beat map"));
  assert.ok(agentWorkspace.includes("Status"));
  assert.ok(agentWorkspace.includes("Tell me what to push, avoid, or change"));
  assert.equal(agentWorkspace.includes("Concept locked"), false);
  assert.ok(!agentWorkspace.includes("WandSparkles"));
  assert.ok(!agentWorkspace.includes("musicConfig"));

  assert.ok(canvas.includes("sticky top-4"));
  assert.ok(canvas.includes("inputImageUrl"));
  assert.ok(canvas.includes("previewVideoUrl"));
  assert.ok(canvas.includes("Photo Before"));
  assert.ok(canvas.includes("Reel After"));
  assert.ok(canvas.includes("ReactCompareSlider"));
  assert.ok(canvas.includes("studio-magic-reveal"));
  assert.equal(canvas.includes('aspectRatio: "4 / 5"'), false);
  assert.equal(canvas.includes("Generated reel preview"), false);
  assert.equal(canvas.includes("OverlayTemplatePreview"), false);
  assert.equal(canvas.includes("brandLogoDataUrl"), false);
  assert.equal(canvas.includes("overlayAssetDataUrl"), false);
});
