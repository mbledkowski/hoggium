import { WebsiteDashboard } from "@hoggium/ui/features/canvas/components/WebsiteDashboard";
import {
  CanvasSkeleton,
  withRouteSkeleton,
} from "@hoggium/ui/router/routeSkeletons";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_shell/spaces/$channelId/dashboards/$dashboardId",
)({
  component: DashboardRoute,
  ...withRouteSkeleton(CanvasSkeleton),
});

function DashboardRoute() {
  const { dashboardId } = Route.useParams();
  return <WebsiteDashboard dashboardId={dashboardId} />;
}
