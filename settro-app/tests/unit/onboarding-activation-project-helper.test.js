import test from "node:test";
import assert from "node:assert/strict";

import { installWebModuleHooks } from "../helpers/web-module-hooks.mjs";

installWebModuleHooks();

const { deriveActivationVideoStatusFromProject } = await import(
  "../../web/src/lib/onboarding-activation-project.js"
);

test("deriveActivationVideoStatusFromProject keeps queued status after bootstrap before a publishable video exists", () => {
  assert.equal(
    deriveActivationVideoStatusFromProject({
      project: {
        id: "project-1",
        status: "draft",
      },
      lastGeneration: null,
    }),
    "queued"
  );
});

test("deriveActivationVideoStatusFromProject marks succeeded only when the linked Studio project has a publishable video", () => {
  assert.equal(
    deriveActivationVideoStatusFromProject({
      project: {
        id: "project-1",
        status: "ready",
      },
      lastGeneration: {
        status: "succeeded",
        source_video_path: "restaurant-1/project-1/output.mp4",
      },
    }),
    "succeeded"
  );
});

test("deriveActivationVideoStatusFromProject marks failed on terminal generation failure", () => {
  assert.equal(
    deriveActivationVideoStatusFromProject({
      project: {
        id: "project-1",
        status: "failed",
      },
      lastGeneration: {
        status: "timed_out",
        source_video_path: null,
      },
    }),
    "failed"
  );
});
