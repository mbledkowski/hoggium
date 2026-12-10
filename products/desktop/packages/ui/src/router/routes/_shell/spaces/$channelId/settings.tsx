import { SpaceSettings } from "@hoggium/ui/features/canvas/components/SpaceSettings";
import { SpaceTabbedPage } from "@hoggium/ui/features/canvas/components/work/SpaceTabbedPage";
import { useWorkLayout } from "@hoggium/ui/features/canvas/hooks/useWorkLayout";
import {
  SpaceSettingsSkeleton,
  spaceRouteSkeleton,
  withRouteSkeleton,
} from "@hoggium/ui/router/routeSkeletons";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_shell/spaces/$channelId/settings")({
  component: SettingsRoute,
  ...withRouteSkeleton(spaceRouteSkeleton(SpaceSettingsSkeleton)),
});

function SettingsRoute() {
  const { channelId } = Route.useParams();
  if (useWorkLayout()) {
    return (
      <SpaceTabbedPage channelId={channelId} tab="settings">
        <SpaceSettings channelId={channelId} />
      </SpaceTabbedPage>
    );
  }
  return <SpaceSettings channelId={channelId} />;
}
