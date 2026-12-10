import type { ReportImplementationState } from "@hoggium/core/inbox/reportImplementation";
import type { SignalReport } from "@posthog/shared/types";
import { InboxReportContextMenu } from "@hoggium/ui/features/inbox/components/InboxReportContextMenu";
import { InboxReportRowView } from "@hoggium/ui/features/inbox/components/InboxReportRowView";
import { ReportRestoreButton } from "@hoggium/ui/features/inbox/components/ReportRestoreButton";
import { SuggestedReviewerAvatarStack } from "@hoggium/ui/features/inbox/components/SuggestedReviewerAvatarStack";
import { useInboxReportDetailPrefetch } from "@hoggium/ui/features/inbox/hooks/useInboxReportDetailPrefetch";
import { navigateToInboxReportDetail } from "@hoggium/ui/router/navigationBridge";
import { openExternalUrl } from "@hoggium/ui/shell/openExternal";

export function InboxReportRow({
  report,
  implementationState,
}: {
  report: SignalReport;
  implementationState?: ReportImplementationState | null;
}): React.JSX.Element {
  const { pointerHandlers } = useInboxReportDetailPrefetch({
    to: "/reports/$reportId",
    params: { reportId: report.id },
  });

  return (
    <InboxReportContextMenu report={report}>
      <InboxReportRowView
        report={report}
        implementationState={implementationState}
        prefetchHandlers={pointerHandlers}
        reviewers={<SuggestedReviewerAvatarStack report={report} />}
        restoreAction={<ReportRestoreButton report={report} />}
        onOpen={() => navigateToInboxReportDetail(report.id)}
        onOpenPr={openExternalUrl}
      />
    </InboxReportContextMenu>
  );
}
