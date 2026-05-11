import { createWorkOS } from "@workos-inc/node";

let workosClient: ReturnType<typeof createWorkOS> | null = null;
type PublicWorkOSClient = {
  userManagement: {
    getAuthorizationUrl: ReturnType<typeof createWorkOS>["userManagement"]["getAuthorizationUrl"];
    authenticateWithCodeAndVerifier: ReturnType<typeof createWorkOS>["userManagement"]["authenticateWithCodeAndVerifier"];
    authenticateWithRefreshToken: ReturnType<typeof createWorkOS>["userManagement"]["authenticateWithRefreshToken"];
  };
};

let workosPublicClient: PublicWorkOSClient | null = null;

function requireWorkOSClientId() {
  const clientId = process.env.WORKOS_CLIENT_ID;

  if (!clientId) {
    throw new Error("Missing WORKOS_CLIENT_ID");
  }

  return clientId;
}

export function getWorkOSClient() {
  if (workosClient) {
    return workosClient;
  }

  const apiKey = process.env.WORKOS_API_KEY;
  const clientId = requireWorkOSClientId();

  if (!apiKey) {
    throw new Error("Missing WorkOS credentials");
  }

  workosClient = createWorkOS({
    apiKey,
    clientId,
  });

  return workosClient;
}

export function getWorkOSPublicClient() {
  if (workosPublicClient) {
    return workosPublicClient;
  }

  workosPublicClient = createWorkOS({
    clientId: requireWorkOSClientId(),
  });

  return workosPublicClient;
}
