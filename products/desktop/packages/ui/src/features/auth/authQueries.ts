import type { AuthState } from "@hoggium/core/auth/schemas";
import { resolveService } from "@hoggium/di/container";
import {
  HOST_TRPC_CLIENT,
  type HostTrpcClient,
} from "@hoggium/host-router/client";
import { useIntegrationStore } from "@hoggium/ui/features/integrations/store";
import { clearQuerySnapshots } from "@hoggium/ui/hooks/useQuerySnapshot";
import {
  IMPERATIVE_QUERY_CLIENT,
  type ImperativeQueryClient,
} from "@hoggium/ui/shell/queryClient";
import { getAuthIdentity, useAuthStore } from "./store";

export type { AuthState };
export { getAuthIdentity };

export { useAuthStateValue } from "./store";
export { useCurrentUser } from "./useCurrentUser";

function hostClient(): HostTrpcClient {
  return resolveService<HostTrpcClient>(HOST_TRPC_CLIENT);
}

function queryClient(): ImperativeQueryClient {
  return resolveService<ImperativeQueryClient>(IMPERATIVE_QUERY_CLIENT);
}

export async function fetchAuthState(): Promise<AuthState> {
  return await hostClient().auth.getState.query();
}

export async function refreshAuthStateQuery(): Promise<void> {
  const state = await fetchAuthState();
  useAuthStore.getState().setAuthState(state);
}

export function clearAuthScopedQueries(): void {
  useIntegrationStore.getState().setIntegrations([], null);
  queryClient().removeQueries({
    predicate: (query) => query.meta?.authScoped === true,
  });
  clearQuerySnapshots();
}
