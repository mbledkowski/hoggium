import { InboxView } from "@hoggium/ui/features/inbox/components/InboxView";
import {
  AppPageSkeleton,
  withRouteSkeleton,
} from "@hoggium/ui/router/routeSkeletons";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/inbox")({
  component: InboxView,
  ...withRouteSkeleton(AppPageSkeleton),
});
