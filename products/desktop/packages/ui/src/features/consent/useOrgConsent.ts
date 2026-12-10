import { useOptionalAuthenticatedClient } from "@hoggium/ui/features/auth/authClient";
import { useCurrentUser } from "@hoggium/ui/features/auth/useCurrentUser";
import { isNotAuthenticatedError } from "@posthog/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

export type OrgConsent =
  | { status: "loading"; organizationId?: string }
  | {
      status: "error";
      organizationId?: string;
      retry: () => Promise<void>;
    }
  | {
      status: "resolved";
      organizationId: string;
      needsAiConsent: boolean;
      satisfied: boolean;
      retry: () => Promise<void>;
    };

export function useOrgConsent(enabled = true): OrgConsent {
  const client = useOptionalAuthenticatedClient();
  const currentUserQuery = useCurrentUser({
    client,
    enabled,
    refetchOnWindowFocus: "always",
  });
  const organization = currentUserQuery.data?.organization;
  const queryClient = useQueryClient();
  const retry = useCallback(async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ["auth"] });
  }, [queryClient]);

  const reportableError =
    currentUserQuery.error != null &&
    !isNotAuthenticatedError(currentUserQuery.error);
  if (reportableError) {
    return { status: "error", organizationId: organization?.id, retry };
  }
  if (!organization) {
    return { status: "loading" };
  }

  const needsAiConsent = organization.is_ai_data_processing_approved !== true;
  return {
    status: "resolved",
    organizationId: organization.id,
    needsAiConsent,
    satisfied: !needsAiConsent,
    retry,
  };
}
