import test from "node:test";
import assert from "node:assert/strict";

import {
  MobileOnboardingValidationError,
  sanitizeActivationPatch,
} from "../../web/src/lib/mobile-onboarding-validation.mjs";

test("mobile onboarding activation validation still surfaces the current camelCase contract error explicitly", () => {
  assert.throws(
    () =>
      sanitizeActivationPatch({
        selectedImageUrl: "https://example.com/food.jpg",
      }),
    (error) => {
      assert.ok(error instanceof MobileOnboardingValidationError);
      assert.equal(error.code, "invalid_activation_field");
      assert.equal(
        error.message,
        "Unsupported activation field: selectedImageUrl."
      );
      return true;
    }
  );
});

test("mobile onboarding activation validation accepts video preview acknowledgement as a boolean", () => {
  assert.deepEqual(
    sanitizeActivationPatch({
      video_preview_acknowledged: true,
    }),
    {
      video_preview_acknowledged: true,
    }
  );
});
