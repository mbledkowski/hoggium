import { publicProcedure, router } from "@hoggium/host-trpc/trpc";
import { RELEASE_FEED_SERVICE } from "@hoggium/workspace-server/services/release-feed/identifiers";
import type { ReleaseFeedService } from "@hoggium/workspace-server/services/release-feed/release-feed";
import {
  listReleasesInput,
  listReleasesOutput,
} from "@hoggium/workspace-server/services/release-feed/schemas";

export const releaseFeedRouter = router({
  list: publicProcedure
    .input(listReleasesInput)
    .output(listReleasesOutput)
    .query(({ ctx, input }) =>
      ctx.container
        .get<ReleaseFeedService>(RELEASE_FEED_SERVICE)
        .listReleases(input?.expectVersion),
    ),
});
