import { CANVAS_TEMPLATES_SERVICE } from "@hoggium/core/canvas/identifiers";
import type { ICanvasTemplatesService } from "@hoggium/core/canvas/services";
import { canvasTemplateSummarySchema } from "@hoggium/core/canvas/templateSchemas";
import { publicProcedure, router } from "@hoggium/host-trpc/trpc";
import { z } from "zod";

export const canvasTemplatesRouter = router({
  list: publicProcedure
    .output(z.array(canvasTemplateSummarySchema))
    .query(({ ctx }) =>
      ctx.container
        .get<ICanvasTemplatesService>(CANVAS_TEMPLATES_SERVICE)
        .list(),
    ),
});
