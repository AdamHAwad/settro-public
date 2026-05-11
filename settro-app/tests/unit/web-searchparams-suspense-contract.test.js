import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("client surfaces using useSearchParams stay behind Suspense boundaries", async () => {
  const layout = await fs.readFile("web/src/app/layout.tsx", "utf8");
  const onboardingPage = await fs.readFile("web/src/app/(auth)/onboarding/page.tsx", "utf8");
  const auditLogFilters = await fs.readFile("web/src/app/admin/audit-log/AuditLogFilters.tsx", "utf8");
  const timeFrameSelector = await fs.readFile("web/src/components/TimeFrameSelector.tsx", "utf8");

  assert.match(layout, /<Suspense fallback=\{null\}>\s*<AcquisitionBridge \/>/s);
  assert.match(onboardingPage, /<Suspense[\s\S]*<OnboardingPageContent \/>[\s\S]*<\/Suspense>/);
  assert.match(auditLogFilters, /<Suspense fallback=\{null\}>\s*<AuditLogFiltersContent \{\.\.\.props\} \/>/s);
  assert.match(timeFrameSelector, /<Suspense fallback=\{null\}>\s*<TimeFrameSelectorContent \{\.\.\.props\} \/>/s);
});
