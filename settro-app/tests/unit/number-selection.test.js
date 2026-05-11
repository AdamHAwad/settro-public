import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  normalizeUsForwardNumber,
  parseAreaCode,
  rankPhoneNumberCandidates,
} from "../../agency/src/phone-number-selection.js";

describe("Agency Number Selection", () => {
  it("normalizes and validates US forwarding numbers", () => {
    assert.equal(normalizeUsForwardNumber("(555) 111-2222"), "+15551112222");
    assert.equal(normalizeUsForwardNumber("+1 555 111 2222"), "+15551112222");
    assert.equal(normalizeUsForwardNumber("555111222"), null);
    assert.equal(normalizeUsForwardNumber("+44 20 7946 0958"), null);
    assert.equal(parseAreaCode("+1 (646) 555-0100"), "646");
  });

  it("ranks candidates deterministically by meaningful similarity", () => {
    const target = "+16465550100";
    const ranked = rankPhoneNumberCandidates(target, [
      { phone_number: "+16465550100" },
      { phone_number: "+16465550199" },
      { phone_number: "+13125550100" },
      { phone_number: "+16465550188" },
    ]);

    assert.equal(ranked[0]?.number?.phone_number, "+16465550100");
    assert.ok((ranked[0]?.score || 0) > (ranked[1]?.score || 0));
    assert.ok(ranked[0]?.score_breakdown?.area_code_match > 0);
    assert.ok(ranked[0]?.score_breakdown?.prefix_match > 0);
  });

  it("breaks ties deterministically with lexical phone order", () => {
    const target = "+13125550123";
    const ranked = rankPhoneNumberCandidates(target, [
      { phone_number: "+13125550999" },
      { phone_number: "+13125550888" },
    ]);

    assert.equal(ranked[0]?.score, ranked[1]?.score);
    assert.equal(ranked[0]?.number?.phone_number, "+13125550888");
    assert.equal(ranked[1]?.number?.phone_number, "+13125550999");
  });

  it("queries near-number first with area/state fallbacks in workflow", async () => {
    const [workflowContent, twilioClientContent] = await Promise.all([
      readFile("agency/src/workflow.js", "utf-8"),
      readFile("agency/src/twilio-client.js", "utf-8"),
    ]);
    assert.ok(workflowContent.includes("phone_number_search_near_number"));
    assert.ok(workflowContent.includes("nearNumber: normalizedForwardNumber"));
    assert.ok(workflowContent.includes("phone_number_search_area_code"));
    assert.ok(workflowContent.includes("phone_number_search_state_fallback"));
    assert.ok(
      workflowContent.includes(
        "rankPhoneNumberCandidates(normalizedForwardNumber"
      )
    );
    assert.ok(twilioClientContent.includes("NearNumber: nearNumber"));
    assert.ok(twilioClientContent.includes("Distance: distance"));
  });
});
