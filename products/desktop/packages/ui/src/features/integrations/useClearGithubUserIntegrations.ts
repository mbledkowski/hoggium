import type { PostHogAPIClient } from "@hoggium/api-client/posthog-client";
import { userGithubIntegrationKeys } from "@hoggium/core/integrations/repositoryKeys";
import { useOptionalAuthenticatedClient } from "@hoggium/ui/features/auth/authClient";
import { useAuthStateValue } from "@hoggium/ui/features/auth/store";
import { invalidateGithubQueries } from "@hoggium/ui/features/integrations/useGithubUserConnect";
import { toast } from "@hoggium/ui/primitives/toast";
import {
  type UseMutationResult,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

type GithubIntegrationClient = Pick<
  PostHogAPIClient,
  "getGithubUserIntegrations" | "disconnectGithubUserIntegration"
>;

export async function clearGithubUserIntegrations(
  client: GithubIntegrationClient,
): Promise<number> {
  const integrations = await client.getGithubUserIntegrations();
  await Promise.all(
    integrations.map((integration) =>
      client.disconnectGithubUserIntegration(integration.installation_id),
    ),
  );
  return integrations.length;
}

export function useClearGithubUserIntegrations(): UseMutationResult<
  number,
  Error,
  void
> {
  const client = useOptionalAuthenticatedClient();
  const projectId = useAuthStateValue((state) => state.currentProjectId);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!client) throw new Error("Not authenticated");
      return clearGithubUserIntegrations(client);
    },
    onSuccess: (removedCount) => {
      queryClient.setQueryData(userGithubIntegrationKeys.list(), []);
      if (removedCount === 0) {
        toast.info("No GitHub integration found.");
      } else {
        toast.success("Removed GitHub integration");
      }
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to remove GitHub integration.",
      );
    },
    onSettled: () => {
      invalidateGithubQueries(queryClient, projectId);
    },
  });
}
