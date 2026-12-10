import { OAUTH_SERVICE } from "@hoggium/core/oauth/identifiers";
import type { OAuthService } from "@hoggium/core/oauth/oauth";
import { cancelFlowOutput } from "@hoggium/core/oauth/schemas";
import { publicProcedure, router } from "@hoggium/host-trpc/trpc";

export const oauthRouter = router({
  cancelFlow: publicProcedure
    .output(cancelFlowOutput)
    .mutation(({ ctx }) =>
      ctx.container.get<OAuthService>(OAUTH_SERVICE).cancelFlow(),
    ),
});
