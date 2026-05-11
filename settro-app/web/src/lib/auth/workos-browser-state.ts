"use client";

import type { AppAuthUser } from "@/lib/auth/workos-user";

interface BrowserAuthState {
  initialized: boolean;
  user: AppAuthUser | null;
  getAccessToken: () => Promise<string | undefined>;
}

const defaultState: BrowserAuthState = {
  initialized: false,
  user: null,
  getAccessToken: async () => undefined,
};

let state = defaultState;
let pendingResolvers: Array<(value: BrowserAuthState) => void> = [];

function resolvePending(nextState: BrowserAuthState) {
  pendingResolvers.forEach((resolver) => resolver(nextState));
  pendingResolvers = [];
}

export function setBrowserAuthState(nextState: Partial<BrowserAuthState>) {
  state = {
    ...state,
    ...nextState,
    initialized: true,
  };
  resolvePending(state);
}

export function clearBrowserAuthState() {
  state = {
    ...defaultState,
    initialized: true,
  };
  resolvePending(state);
}

export async function waitForBrowserAuthState() {
  if (state.initialized) {
    return state;
  }

  return new Promise<BrowserAuthState>((resolve) => {
    pendingResolvers.push(resolve);
  });
}

export function getBrowserAuthSnapshot() {
  return state;
}
