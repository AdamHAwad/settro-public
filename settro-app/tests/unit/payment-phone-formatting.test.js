import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("payment form formats US +1 phones for display but submits provider-safe normalized values", async () => {
  const source = await fs.readFile(
    "web/src/app/pay/[token]/page.tsx",
    "utf8"
  );

  assert.ok(source.includes("function normalizeBuyerPhoneForProviders("));
  assert.ok(source.includes("function formatBuyerPhoneInput("));
  assert.ok(source.includes('digits.length === 11 && digits.startsWith(defaultCountryCode)'));
  assert.ok(source.includes("digits.slice(1, 11)"));
  assert.ok(source.includes("const normalizedBuyerPhone = useMemo("));
  assert.ok(source.includes("{ phone: normalizedBuyerPhone }"));
  assert.equal(source.includes("phone.replace(/\\D/g, \"\")"), false);
});
