import { ActivityFeedList } from "@hoggium/ui/features/canvas/components/ActivityFeedList";
import { openActivityItem } from "@hoggium/ui/features/canvas/components/openActivityItem";
import { closeWorkActivity } from "@hoggium/ui/features/canvas/stores/workActivityStore";

export function WorkActivityColumn({ className }: { className?: string }) {
  return (
    <ActivityFeedList
      className={className}
      onActivate={(item) => {
        openActivityItem(item);
        closeWorkActivity();
      }}
      onOpened={closeWorkActivity}
    />
  );
}
