import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

const MOCK_MODULE_SOURCES = {
  "@/lib/supabase/admin": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/supabase/admin"];
    export function createAdminClient(...args) {
      const impl = getImpl();
      if (!impl || typeof impl.createAdminClient !== "function") {
        throw new Error("Missing mock for createAdminClient");
      }
      return impl.createAdminClient(...args);
    }
  `,
  "@/lib/supabase/server": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/supabase/server"];
    export async function createClient(...args) {
      const impl = getImpl();
      if (!impl || typeof impl.createClient !== "function") {
        throw new Error("Missing mock for createClient");
      }
      return impl.createClient(...args);
    }
  `,
  "@/lib/dashboard/query-loaders": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/dashboard/query-loaders"];
    export async function getDashboardData(...args) {
      return getImpl().getDashboardData(...args);
    }
    export async function getSocialConnectionData(...args) {
      return getImpl().getSocialConnectionData(...args);
    }
    export async function getPopularItemsData(...args) {
      return getImpl().getPopularItemsData(...args);
    }
    export async function getCustomerFeedbackData(...args) {
      return getImpl().getCustomerFeedbackData(...args);
    }
    export async function getBusyHourPredictionsData(...args) {
      return getImpl().getBusyHourPredictionsData(...args);
    }
    export async function getMissedCallRecoveryMetrics(...args) {
      return getImpl().getMissedCallRecoveryMetrics(...args);
    }
    export async function getOrderSourcesData(...args) {
      return getImpl().getOrderSourcesData(...args);
    }
  `,
  "@/lib/ai-employee/config": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/ai-employee/config"];
    export function getAiEmployeeModelConfig(...args) {
      return getImpl().getAiEmployeeModelConfig(...args);
    }
    export function isAiEmployeeEnabled(...args) {
      return getImpl().isAiEmployeeEnabled(...args);
    }
  `,
  "@/lib/ai-employee/openrouter": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/ai-employee/openrouter"];
    export async function completeOpenRouterJson(...args) {
      return getImpl().completeOpenRouterJson(...args);
    }
    export async function completeOpenRouterText(...args) {
      return getImpl().completeOpenRouterText(...args);
    }
  `,
  "@/lib/ai-employee/service": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/ai-employee/service"];
    export async function runAiEmployeeOverviewSignalSummary(...args) {
      return getImpl().runAiEmployeeOverviewSignalSummary(...args);
    }
    export async function dismissAiEmployeeRecommendation(...args) {
      return getImpl().dismissAiEmployeeRecommendation(...args);
    }
    export async function decideAiEmployeeApproval(...args) {
      return getImpl().decideAiEmployeeApproval(...args);
    }
    export async function answerAiEmployeeChat(...args) {
      return getImpl().answerAiEmployeeChat(...args);
    }
  `,
  "@/lib/ai-employee/context": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/ai-employee/context"];
    export async function getAiEmployeeApiContext(...args) {
      return getImpl().getAiEmployeeApiContext(...args);
    }
    export async function getAiEmployeePageContext(...args) {
      return getImpl().getAiEmployeePageContext(...args);
    }
  `,
  "@/lib/studio-agent": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/studio-agent"];
    export async function analyzeStudioImage(...args) {
      return getImpl().analyzeStudioImage(...args);
    }
    export function buildCreativePackage(...args) {
      return getImpl().buildCreativePackage(...args);
    }
    export function buildRestaurantContextSnapshot(...args) {
      return getImpl().buildRestaurantContextSnapshot(...args);
    }
    export function buildStudioAgentMessage(...args) {
      return getImpl().buildStudioAgentMessage(...args);
    }
    export function createStudioTrendCacheAdapter(...args) {
      return getImpl().createStudioTrendCacheAdapter(...args);
    }
    export async function fetchTrendSignals(...args) {
      return getImpl().fetchTrendSignals(...args);
    }
    export async function planConversation(...args) {
      return getImpl().planConversation(...args);
    }
    export function rankCreativePlaybookStrategies(...args) {
      return getImpl().rankCreativePlaybookStrategies(...args);
    }
  `,
  "@/lib/studio-agent-server": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/studio-agent-server"];
    export async function appendStudioAgentMessages(...args) {
      return getImpl().appendStudioAgentMessages(...args);
    }
    export async function enrichStudioAgentProjectResponse(...args) {
      return getImpl().enrichStudioAgentProjectResponse(...args);
    }
    export async function loadStudioAgentProjectBundle(...args) {
      return getImpl().loadStudioAgentProjectBundle(...args);
    }
    export async function loadStudioAgentResponseBundle(...args) {
      return getImpl().loadStudioAgentResponseBundle(...args);
    }
    export function logStudioDirectorLifecycle(...args) {
      return getImpl().logStudioDirectorLifecycle(...args);
    }
    export async function replaceStudioAgentMessages(...args) {
      return getImpl().replaceStudioAgentMessages(...args);
    }
    export async function updateStudioAgentProject(...args) {
      return getImpl().updateStudioAgentProject(...args);
    }
  `,
  "@/lib/runtime-urls": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/runtime-urls"] || {};
    export function getAppBaseUrl(...args) {
      const impl = getImpl();
      if (typeof impl.getAppBaseUrl === "function") {
        return impl.getAppBaseUrl(...args);
      }
      return "https://app.settro.test";
    }
    export function getBackendApiBaseUrl(...args) {
      const impl = getImpl();
      if (typeof impl.getBackendApiBaseUrl === "function") {
        return impl.getBackendApiBaseUrl(...args);
      }
      return "https://app.settro.test";
    }
  `,
  "@/lib/project-image-import": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/project-image-import"];
    export async function importProjectReferenceImage(...args) {
      return getImpl().importProjectReferenceImage(...args);
    }
  `,
  "@/lib/mobile-flow-logging": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/mobile-flow-logging"];
    export function buildMobileFlowLogContext(...args) {
      return getImpl().buildMobileFlowLogContext(...args);
    }
    export function logMobileFlowEvent(...args) {
      return getImpl().logMobileFlowEvent(...args);
    }
    export function summarizeCallbackTarget(...args) {
      return getImpl().summarizeCallbackTarget(...args);
    }
    export function summarizeErrorForLogs(...args) {
      return getImpl().summarizeErrorForLogs(...args);
    }
  `,
  "next/headers": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/next/headers"] || {};
    export async function cookies(...args) {
      const impl = getImpl();
      if (typeof impl.cookies === "function") {
        return impl.cookies(...args);
      }
      return {
        get() {
          return undefined;
        },
        set() {},
        delete() {},
      };
    }
    export async function headers(...args) {
      const impl = getImpl();
      if (typeof impl.headers === "function") {
        return impl.headers(...args);
      }
      return new Headers();
    }
  `,
  "../../../../_shared": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/studio-shared"];
    export function buildStudioAgentOwnerFacingError(...args) {
      return getImpl().buildStudioAgentOwnerFacingError(...args);
    }
    export async function getStudioContext(...args) {
      return getImpl().getStudioContext(...args);
    }
    export function isStudioEnabled(...args) {
      return getImpl().isStudioEnabled(...args);
    }
    export async function signStoragePath(...args) {
      return getImpl().signStoragePath(...args);
    }
  `,
  "../../../studio/_shared": `
    const getImpl = () => globalThis.__settroWebTestMocks?.["/studio-shared"];
    export function buildStudioAgentOwnerFacingError(...args) {
      return getImpl().buildStudioAgentOwnerFacingError(...args);
    }
    export async function getStudioContext(...args) {
      return getImpl().getStudioContext(...args);
    }
    export function isStudioEnabled(...args) {
      return getImpl().isStudioEnabled(...args);
    }
    export async function signStoragePath(...args) {
      return getImpl().signStoragePath(...args);
    }
  `,
  "@sentry/nextjs": `
    export function captureException() {}
    export function captureMessage() {}
  `,
};

let hooksInstalled = false;

function resolveAliasPath(specifier) {
  const basePath = path.join(REPO_ROOT, "web", "src", specifier.slice(2));
  const candidates = [
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
    path.join(basePath, "index.js"),
    path.join(basePath, "index.mjs"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }

  return pathToFileURL(basePath).href;
}

export function installWebModuleHooks() {
  if (hooksInstalled) {
    return;
  }

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/server") {
        return nextResolve("next/server.js", context);
      }

      if (specifier === "next/navigation") {
        return nextResolve("next/navigation.js", context);
      }

      if (specifier === "next/headers") {
        return {
          shortCircuit: true,
          url: "settro-mock:next%2Fheaders",
        };
      }

      if (Object.hasOwn(MOCK_MODULE_SOURCES, specifier)) {
        return {
          shortCircuit: true,
          url: `settro-mock:${encodeURIComponent(specifier)}`,
        };
      }

      if (specifier.startsWith("@/")) {
        return nextResolve(resolveAliasPath(specifier), context);
      }

      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith("settro-mock:")) {
        const specifier = decodeURIComponent(url.slice("settro-mock:".length));
        return {
          shortCircuit: true,
          format: "module",
          source: MOCK_MODULE_SOURCES[specifier],
        };
      }

      return nextLoad(url, context);
    },
  });

  hooksInstalled = true;
}

export function setWebModuleMocks(mocks) {
  globalThis.__settroWebTestMocks = mocks;
}
