import { LINEAR_INTEGRATION_SERVICE } from "@hoggium/core/integrations/identifiers";
import type { LinearIntegrationService } from "@hoggium/core/integrations/linear";
import {
  startIntegrationFlowInput,
  startIntegrationFlowOutput,
} from "@hoggium/core/integrations/schemas";
import { publicProcedure, router } from "@hoggium/host-trpc/trpc";

export const linearIntegrationRouter = router({
  startFlow: publicProcedure
    .input(startIntegrationFlowInput)
    .output(startIntegrationFlowOutput)
    .mutation(({ ctx, input }) => {
      return ctx.container
        .get<LinearIntegrationService>(LINEAR_INTEGRATION_SERVICE)
        .startFlow(input.region, input.projectId);
    }),
});
