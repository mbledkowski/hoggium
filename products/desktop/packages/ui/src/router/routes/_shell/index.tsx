import { HomeView } from "@hoggium/ui/features/canvas/grid/HomeView";
import { useChannelsLayout } from "@hoggium/ui/features/canvas/hooks/useChannelsLayout";
import { useWorkLayout } from "@hoggium/ui/features/canvas/hooks/useWorkLayout";
import { NewTaskScreen } from "@hoggium/ui/features/task-detail/components/NewTaskScreen";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_shell/")({
  component: RootRoute,
});

function RootRoute() {
  // Home is the spaces layout's landing screen. Without that layout there is no
  const channelsLayout = useChannelsLayout();
  const workLayout = useWorkLayout();
  return channelsLayout && !workLayout ? <HomeView /> : <NewTaskScreen />;
}
