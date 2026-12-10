import type { EvidencePreview } from "@hoggium/api-client/evidence-previews";
import type { ContextObject } from "@hoggium/core/canvas/contextDocument";
import { parsePostHogObjectUrl } from "@hoggium/core/canvas/contextDocument";
import {
  EVIDENCE_PREVIEW_STALE_TIME,
  evidencePreviewQueryKey,
} from "@hoggium/ui/features/editor/evidencePreview";
import { useAuthenticatedQuery } from "@hoggium/ui/hooks/useAuthenticatedQuery";
import { usePostHogHost } from "./usePostHogHost";

export function useWatchedObjectPreview(object: ContextObject) {
  const host = usePostHogHost();
  const parsed = parsePostHogObjectUrl(object.url, host);
  const target = parsed ? { kind: parsed.kind, id: parsed.id } : null;
  return useAuthenticatedQuery<EvidencePreview | null>(
    target
      ? evidencePreviewQueryKey(target)
      : (["evidence-preview", "none", object.url] as const),
    (client) =>
      target
        ? client.getEvidencePreview(target.kind, target.id)
        : Promise.resolve(null),
    {
      enabled: target !== null && target.kind !== "link",
      staleTime: EVIDENCE_PREVIEW_STALE_TIME,
      retry: false,
    },
  );
}
