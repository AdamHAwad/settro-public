import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  appendMobileAuthCallbackParams,
  buildMobileAuthBootstrapReturnTo,
  normalizeMobileAuthCallbackTarget,
} from "../../web/src/lib/auth/mobile-callback-target.mjs";

describe("mobile auth callback target helpers", () => {
  it("accepts the settrostudio callback scheme and builds a bootstrap return path", () => {
    const callbackTarget = normalizeMobileAuthCallbackTarget(
      "settrostudio://auth"
    );

    assert.equal(callbackTarget, "settrostudio://auth");
    assert.equal(
      buildMobileAuthBootstrapReturnTo(callbackTarget),
      "/auth/mobile/bootstrap?callbackTarget=settrostudio%3A%2F%2Fauth"
    );
  });

  it("rejects unsupported callback targets", () => {
    assert.equal(
      normalizeMobileAuthCallbackTarget("javascript:alert('xss')"),
      null
    );
    assert.equal(normalizeMobileAuthCallbackTarget("/relative/path"), null);
  });

  it("appends access-token query params onto the custom callback target", () => {
    const redirected = appendMobileAuthCallbackParams("settrostudio://auth", {
      access_token: "token_123",
      restaurant_id: "restaurant_abc",
      error: null,
    });

    assert.equal(
      redirected,
      "settrostudio://auth?access_token=token_123&restaurant_id=restaurant_abc"
    );
  });
});
