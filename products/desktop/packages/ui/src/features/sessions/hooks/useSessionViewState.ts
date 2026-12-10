import { deriveSessionViewState } from "@hoggium/core/sessions/sessionViewState";
import type { Task } from "@posthog/shared/domain-types";
import {
  useSessionForTask,
  useSessionStore,
} from "@hoggium/ui/features/sessions/sessionStore";
import { useCwd } from "@hoggium/ui/features/sidebar/useCwd";
import { useIsCloudTask } from "@hoggium/ui/features/workspace/useIsCloudTask";
import { useWorkspace } from "@hoggium/ui/features/workspace/useWorkspace";

export function useSessionViewState(taskId: string, task: Task) {
  const session = useSessionForTask(taskId);
  const repoPath = useCwd(taskId) ?? null;
  const workspace = useWorkspace(taskId);
  const taskIsCloud = useIsCloudTask(taskId, task);
  const isTaskStarting = useSessionStore(
    (state) => state.startingTaskIds[taskId] !== undefined,
  );

  const derived = deriveSessionViewState(
    session,
    task,
    workspace,
    taskIsCloud,
    isTaskStarting,
  );

  return {
    session,
    repoPath,
    ...derived,
  };
}
