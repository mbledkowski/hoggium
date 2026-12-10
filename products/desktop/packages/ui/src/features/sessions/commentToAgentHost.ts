import type { CommentToAgentHost } from "@hoggium/core/sessions/commentToAgent";
import { ANALYTICS_EVENTS } from "@posthog/shared/analytics-events";
import { useDraftStore } from "@hoggium/ui/features/message-editor/draftStore";
import { persistImageFile } from "@hoggium/ui/features/message-editor/utils/persistFile";
import { track } from "@hoggium/ui/shell/analytics";
import { showTaskChat } from "./showTaskChat";

export const commentToAgentHost: CommentToAgentHost = {
  persistScreenshot: async (dataUrl) => {
    const response = await fetch(dataUrl);
    if (!response.ok) throw new Error("Screenshot data did not load");
    const blob = await response.blob();
    const file = new File([blob], "comment-screenshot.png", {
      type: blob.type || "image/png",
    });
    return (await persistImageFile(file)).path;
  },
  getDraft: (taskId) => useDraftStore.getState().actions.getDraft(taskId),
  hasPendingInsert: (taskId) =>
    !!useDraftStore.getState().pendingInsert[taskId],
  insertIntoDraft: (taskId, content) =>
    useDraftStore.getState().actions.insertPendingContent(taskId, content),
  showTaskChat,
  trackCommentSent: (properties) =>
    track(ANALYTICS_EVENTS.COMMENT_SENT_TO_AGENT, properties),
};
